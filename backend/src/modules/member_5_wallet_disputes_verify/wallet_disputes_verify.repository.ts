import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { HttpStatus, Injectable } from '@nestjs/common';
import { DEFAULT_FINANCIAL_CONFIG } from '../../common/constants/platform.constants';
import { AppDomainException } from '../../common/exceptions/app-domain.exception';
import { AuditLog, BookingInquiry, BookingStatus, DepositClaim, DepositClaimStatus, DepositHoldStatus, Dispute, DisputeResolutionType, DisputeStatus, LedgerDirection, LedgerEntry, LedgerEntryType, PayoutMethod, PayoutRequest, PayoutStatus, PlatformFinancialConfig, Prisma, PromoCoupon, Property, PropertyAvailabilityStatus, RentEscrowStatus, User, UserRole, WalletDepositRequest } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.module';
import { BookingForPoliceReport, CreateOrUpdateDisputeParams, CreatePayoutRequestParams, DepositWalletParams, DepositWalletResult, DisputeWithRelations, IDisputeRepository, IPaymentRepository, IVerificationRepository, UpdatePoliceReportParams, UserLedgerAndPayoutsResult, VerificationEvidenceFileHashItem, VerificationMatchType, VerificationRawMatch } from './wallet_disputes_verify.service';
import { EncryptionService, EvidenceFileFingerprint, buildVerificationQrUrl, computeCanonicalEvidenceBundleHash, computeDisputeCaseRef, getIncidentCategoryLabelAr, normalizeIncidentCategory } from '../../common/crypto/crypto.module';
import { TRUST_SCORE_DELTAS, calculateUpdatedTrustScore } from '../../common/utils/common.utils';

// --- Merged from payments.repository.ts ---

// --- Merged from prisma-payment.repository.ts ---
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * تطبيق مستودع المدفوعات والعمليات المالية المعتمد على Prisma
 */
@Injectable()
export class PrismaPaymentRepository implements IPaymentRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * استرجاع بيانات المستخدم مع أحدث القيود المحاسبية وطلبات السحب
   * @param userId معرف المستخدم
   */
  async findUserWithLedgerAndPayouts(
    userId: string,
  ): Promise<UserLedgerAndPayoutsResult> {
    if (!userId || !UUID_REGEX.test(userId)) {
      return {
        user: null,
        ledgerEntries: [],
        payoutRequests: [],
        depositRequests: [],
      };
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
        if (!user) {
          return {
            user: null,
            ledgerEntries: [],
            payoutRequests: [],
            depositRequests: [],
          };
        }

        const [ledgerEntries, payoutRequests, depositRequests] = await Promise.all([
          this.prisma.ledgerEntry.findMany({
            where: { userId },
            orderBy: { createdAt: 'desc' },
            take: 100,
          }),
          this.prisma.payoutRequest.findMany({
            where: { hostId: userId },
            orderBy: { createdAt: 'desc' },
            take: 100,
          }),
          this.prisma.walletDepositRequest.findMany({
            where: { userId },
            orderBy: { createdAt: 'desc' },
            take: 100,
          }),
        ]);

        return { user, ledgerEntries, payoutRequests, depositRequests };
  }

  /**
   * تسجيل طلب سحب أرباح للمضيف واقتطاع المبلغ من الرصيد المتاح وقيد حركة خصم في الدفتر
   * @param params بيانات طلب السحب
   */
  async createPayoutRequest(
    params: CreatePayoutRequestParams,
  ): Promise<PayoutRequest> {
    return this.prisma.$transaction(
          async (tx) => {
            // [خطوة 1] فحص الرصيد المتاح مبدئياً بتعقيد O(1) عبر المفتاح الأساسي قبل تنفيذ الخصم.
            const currentHost = await tx.user.findUnique({
              where: { id: params.hostId },
              select: { availableWalletBalance: true, fullName: true },
            });
            if (
              !currentHost ||
              Number(currentHost.availableWalletBalance) < params.amountEgp
            ) {
              throw AppDomainException.badRequest({
                errorCode: 'INSUFFICIENT_WALLET_BALANCE',
                messageAr: 'رصيد المحفظة المتاح غير كافٍ لإتمام طلب السحب',
                messageEn: 'Insufficient available wallet balance for payout request',
                moduleName: 'payments',
                useCaseName: 'createPayoutRequest',
              });
            }

            // [خطوة 2] خصم ذري مشروط (gte: amountEgp) تحت مستوى عزل Serializable لمنع Lost Update وـ Write Skew.
            // DDIA Atomic Conditional Guard against Lost Updates / Write Skew
            if (typeof tx.user.updateMany === 'function') {
              const guardedDecrement = await tx.user.updateMany({
                where: {
                  id: params.hostId,
                  availableWalletBalance: { gte: params.amountEgp },
                },
                data: {
                  availableWalletBalance: {
                    decrement: params.amountEgp,
                  },
                },
              });
              if (guardedDecrement.count === 0) {
                throw AppDomainException.badRequest({
                  errorCode: 'INSUFFICIENT_WALLET_BALANCE',
                  messageAr: 'رصيد المحفظة المتاح غير كافٍ لإتمام طلب السحب',
                  messageEn: 'Insufficient available wallet balance for payout request',
                  moduleName: 'payments',
                  useCaseName: 'createPayoutRequest',
                });
              }
              const refreshedHost = await tx.user.findUnique({
                where: { id: params.hostId },
                select: { availableWalletBalance: true },
              });
              const balanceAfter = Number(
                refreshedHost?.availableWalletBalance ??
                  Number(currentHost.availableWalletBalance) - params.amountEgp,
              );

              // [خطوة 3] إنشاء سجل طلب السحب بحالة PENDING داخل نفس المعاملة الذرية.
              const payout = await tx.payoutRequest.create({
                data: {
                  hostId: params.hostId,
                  amountEgp: params.amountEgp,
                  method: params.method,
                  accountIdentifier: params.accountIdentifier,
                  status: PayoutStatus.PENDING,
                },
              });

              // [خطوة 4] إثبات قيد مدين (DEBIT) في دفتر الأستاذ المالي غير القابل للتعديل (LedgerEntry).
              await tx.ledgerEntry.create({
                data: {
                  userId: params.hostId,
                  type: LedgerEntryType.PAYOUT_DISBURSEMENT,
                  direction: LedgerDirection.DEBIT,
                  amountEgp: params.amountEgp,
                  balanceAfterEgp: balanceAfter,
                  descriptionAr: `تم عمل طلب سحب رصيد (${Number(params.amountEgp).toFixed(2)} ج.م) عبر ${params.method} إلى (${params.accountIdentifier}) — قيد التنفيذ`,
                },
              });

              await tx.auditLog.create({
                data: {
                  actorId: params.hostId,
                  action: 'PAYOUT_REQUEST_CREATED',
                  targetId: payout.id,
                  moduleName: 'finances',
                  metadataJson: {
                    userId: params.hostId,
                    userName: currentHost.fullName,
                    amountEgp: Number(params.amountEgp),
                    method: params.method,
                    accountIdentifier: params.accountIdentifier,
                    balanceAfterEgp: balanceAfter,
                  },
                },
              });

              return payout;
            }

            const updatedHost = await tx.user.update({
              where: { id: params.hostId },
              data: {
                availableWalletBalance: {
                  decrement: params.amountEgp,
                },
              },
            });

            const payout = await tx.payoutRequest.create({
              data: {
                hostId: params.hostId,
                amountEgp: params.amountEgp,
                method: params.method,
                accountIdentifier: params.accountIdentifier,
                status: PayoutStatus.PENDING,
              },
            });

            await tx.ledgerEntry.create({
              data: {
                userId: params.hostId,
                type: LedgerEntryType.PAYOUT_DISBURSEMENT,
                direction: LedgerDirection.DEBIT,
                amountEgp: params.amountEgp,
                balanceAfterEgp: Number(updatedHost.availableWalletBalance),
                descriptionAr: `تم عمل طلب سحب رصيد (${Number(params.amountEgp).toFixed(2)} ج.م) عبر ${params.method} إلى (${params.accountIdentifier}) — قيد التنفيذ`,
              },
            });

            await tx.auditLog.create({
              data: {
                actorId: params.hostId,
                action: 'PAYOUT_REQUEST_CREATED',
                targetId: payout.id,
                moduleName: 'finances',
                metadataJson: {
                  userId: params.hostId,
                  userName: updatedHost.fullName,
                  amountEgp: Number(params.amountEgp),
                  method: params.method,
                  accountIdentifier: params.accountIdentifier,
                  balanceAfterEgp: Number(updatedHost.availableWalletBalance),
                },
              },
            });

            return payout;
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          },
        );
  }

  private normalizePaymentMethod(rawMethod?: string): PayoutMethod {
    const raw = String(rawMethod ?? '').toUpperCase().trim();
    switch (raw) {
      case 'VODAFONE_CASH':
        return PayoutMethod.VODAFONE_CASH;
      case 'ORANGE_CASH':
        return PayoutMethod.ORANGE_CASH;
      case 'ETISALAT_CASH':
        return PayoutMethod.ETISALAT_CASH;
      case 'WE_PAY':
        return PayoutMethod.WE_PAY;
      case 'BANK_TRANSFER':
        return PayoutMethod.BANK_TRANSFER;
      case 'INSTAPAY':
        return PayoutMethod.INSTAPAY;
      default:
        if (raw.includes('ORANGE')) return PayoutMethod.ORANGE_CASH;
        if (raw.includes('ETISALAT')) return PayoutMethod.ETISALAT_CASH;
        if (raw.includes('WE')) return PayoutMethod.WE_PAY;
        if (raw.includes('BANK')) return PayoutMethod.BANK_TRANSFER;
        if (raw.includes('VODAFONE') || raw.includes('WALLET') || raw.includes('CASH')) {
          return PayoutMethod.VODAFONE_CASH;
        }
        return PayoutMethod.INSTAPAY;
    }
  }

  /**
   * تسجيل طلب إيداع رصيد جديد بحالة PENDING بدون إضافة فورية للرصيد حتى يتم التحقق والاعتماد
   * @param params بيانات طلب الإيداع
   */
  async depositToWallet(
    params: DepositWalletParams,
  ): Promise<DepositWalletResult> {
    const method = this.normalizePaymentMethod(params.paymentMethod);
    const senderIdentifier = String(params.referenceIdentifier ?? '').trim();
    const rounded = Number(Number(params.amountEgp).toFixed(2));

    return this.prisma.$transaction(async (tx) => {
          const user = await tx.user.findUnique({
            where: { id: params.userId },
          });
          if (!user || !user.isActive) {
            throw AppDomainException.notFound({
              errorCode: 'WALLET_USER_NOT_FOUND',
              messageAr: 'تعذر العثور على حساب المحفظة النشط',
              messageEn: 'Active wallet user not found',
              moduleName: 'payments',
              useCaseName: 'depositToWallet',
            });
          }

          // إنشاء طلب إيداع معلق (PENDING) — لا يتم تعديل الرصيد المتاح إلا عند الاعتماد الفعلي
          const depositRequest = await tx.walletDepositRequest.create({
            data: {
              userId: params.userId,
              amountEgp: rounded,
              method,
              senderIdentifier,
              receiptUrl: params.receiptUrl || null,
              status: PayoutStatus.PENDING,
            },
          });

          await tx.auditLog.create({
            data: {
              actorId: params.userId,
              action: 'DEPOSIT_REQUEST_CREATED',
              targetId: depositRequest.id,
              moduleName: 'finances',
              metadataJson: {
                userId: params.userId,
                userName: user.fullName,
                amountEgp: rounded,
                method,
                senderIdentifier,
              },
            },
          });

          return {
            user,
            depositRequest,
          };
        });
  }

  /**
   * استرجاع سجل القيود المحاسبية الخاصة بحجز معين
   * @param bookingId معرف الحجز
   */
  async findBookingLedger(bookingId: string): Promise<LedgerEntry[]> {
    if (!bookingId || !UUID_REGEX.test(bookingId)) {
      return [];
    }

    return this.prisma.ledgerEntry.findMany({
          where: { bookingId },
          orderBy: { createdAt: 'desc' },
          take: 100,
        });
  }

  /**
   * استرجاع السياسات المالية والعمولات العامة للمنصة.
   */
  async getFinancialConfig() {
    let config = await this.prisma.platformFinancialConfig.findUnique({
          where: { id: 'default' },
        });
        if (!config) {
          config = await this.prisma.platformFinancialConfig.create({
            data: {
              id: 'default',
              commissionType: 'PERCENTAGE',
              commissionValue: 8.0,
              securityDepositMode: 'HOST_DEFINED',
              defaultSecurityDepositValue: 500.0,
              minSecurityDepositEgp: 0.0,
              maxSecurityDepositEgp: 50000.0,
              csrDiscountEnabled: true,
              csrCommissionDiscountType: 'PERCENTAGE',
              csrCommissionDiscountValue: 35.0,
              minPayoutAmountEgp: 100.0,
              maxPayoutAmountEgp: 250000.0,
              hostDefaultPenaltyPercent: 15.0,
              hostDefaultMinPenaltyEgp: 100.0,
            },
          });
        }
        return {
          ...DEFAULT_FINANCIAL_CONFIG,
          ...config,
          contractTitleAr:
            config.contractTitleAr ?? DEFAULT_FINANCIAL_CONFIG.contractTitleAr,
          contractLawReferenceAr:
            config.contractLawReferenceAr ??
            DEFAULT_FINANCIAL_CONFIG.contractLawReferenceAr,
          contractPreambleAr:
            config.contractPreambleAr ?? DEFAULT_FINANCIAL_CONFIG.contractPreambleAr,
          contractClauses:
            config.contractClauses ?? DEFAULT_FINANCIAL_CONFIG.contractClauses,
          defaultInstapayHandle:
            config.defaultInstapayHandle ??
            DEFAULT_FINANCIAL_CONFIG.defaultInstapayHandle,
          defaultVodafoneCashPhone:
            config.defaultVodafoneCashPhone ??
            DEFAULT_FINANCIAL_CONFIG.defaultVodafoneCashPhone,
          defaultOrangeCashPhone:
            config.defaultOrangeCashPhone ??
            DEFAULT_FINANCIAL_CONFIG.defaultOrangeCashPhone,
          defaultEtisalatCashPhone:
            config.defaultEtisalatCashPhone ??
            DEFAULT_FINANCIAL_CONFIG.defaultEtisalatCashPhone,
          defaultWePayPhone:
            config.defaultWePayPhone ?? DEFAULT_FINANCIAL_CONFIG.defaultWePayPhone,
          inspectionWindowMinutes:
            config.inspectionWindowMinutes ??
            DEFAULT_FINANCIAL_CONFIG.inspectionWindowMinutes,
          hostApprovalTimeoutMinutes:
            config.hostApprovalTimeoutMinutes ??
            DEFAULT_FINANCIAL_CONFIG.hostApprovalTimeoutMinutes,
        };
  }

  async releaseEligibleEscrows(): Promise<{
    releasedCount: number;
    totalReleasedEgp: number;
  }> {
    // [خطوة 1] تحرير الضمان فقط للحجوزات المكتملة أو التي انتهت نافذة فحصها (120 دقيقة بعد المغادرة) دون نزاعات أو مطالبات تأمين معلقة.
        const now = new Date();
        const eligibleBookings = await this.prisma.booking.findMany({
          where: {
            OR: [
              { rentEscrowStatus: RentEscrowStatus.CAPTURED_IN_ESCROW },
              {
                // حالة الإنهاء المبكر MID_STAY_GUEST_PERSONAL حيث حُرّر الإيجار وبقي التأمين محجوزاً
                rentEscrowStatus: RentEscrowStatus.RELEASED_TO_HOST,
                depositHoldStatus: DepositHoldStatus.AUTHORIZED_HOLD,
              },
            ],
            depositHoldStatus: { not: DepositHoldStatus.FROZEN_FOR_DISPUTE },
            AND: [
              {
                OR: [
                  { dispute: null },
                  {
                    dispute: {
                      status: {
                        in: [
                          DisputeStatus.RESOLVED_HOST_RELEASE,
                          DisputeStatus.REJECTED,
                        ],
                      },
                    },
                  },
                ],
              },
              {
                OR: [
                  { depositClaim: null },
                  {
                    depositClaim: {
                      status: { not: DepositClaimStatus.PENDING_REVIEW },
                    },
                  },
                ],
              },
              {
                OR: [
                  { status: BookingStatus.COMPLETED },
                  {
                    status: BookingStatus.CHECKOUT_PENDING_INSPECTION,
                    inspectionExpiresAt: { lte: now },
                  },
                ],
              },
            ],
          },
          orderBy: { createdAt: 'asc' },
          take: 100,
          select: { id: true },
        });

        // [خطوة 2] تمريرة خطية O(K) لتحرير كل حجز مؤهل بمعاملة مستقلة مقفولة بـ FOR UPDATE.
        let releasedCount = 0;
        let totalReleasedEgp = 0;
        for (const booking of eligibleBookings) {
          const res = await this.releaseSingleBookingEscrow(booking.id, false);
          if (res.success) {
            releasedCount += 1;
            totalReleasedEgp = Number((totalReleasedEgp + res.releasedAmount).toFixed(2));
          }
        }
        // [خطوة 3] إرجاع ملخص الدفعة المحررة للمراقبة والتدقيق.
        return { releasedCount, totalReleasedEgp };
  }

  async releaseSingleBookingEscrow(
    bookingId: string,
    force = false,
  ): Promise<{ success: boolean; releasedAmount: number }> {
    if (!bookingId || !UUID_REGEX.test(bookingId)) {
      return { success: false, releasedAmount: 0 };
    }
    return this.prisma.$transaction(async (tx) => {
          // [خطوة 1] قفل صف الحجز تشاؤمياً (FOR UPDATE) لمنع تحرير الضمان مرتين بالتوازي.
          await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId}::uuid FOR UPDATE`;
          const booking = await tx.booking.findUnique({
            where: { id: bookingId },
            include: {
              guest: true,
              property: { include: { host: true } },
              dispute: true,
              depositClaim: true,
            },
          });
          if (!booking) {
            return { success: false, releasedAmount: 0 };
          }

          // قفل حسابي المستأجر والمالك بترتيب ثابت منعاً لحدوث Deadlock أو رصيد سالب.
          const userIds = Array.from(
            new Set([booking.guestId, booking.property.hostId].filter(Boolean)),
          ).sort();
          for (const uid of userIds) {
            await tx.$queryRaw`SELECT id FROM users WHERE id = ${uid}::uuid FOR UPDATE`;
          }

          // [خطوة 2] حواجز السلامة الصارمة: السماح بتحرير الحجوزات بعد المغادرة أو بعد انتهاء المدة مع force=true
          const isOverdueForced =
            force &&
            booking.status === BookingStatus.CHECKED_IN &&
            new Date(booking.checkOutDate).getTime() <= Date.now();
          const isPostStayClearanceState =
            booking.status === BookingStatus.COMPLETED ||
            booking.status === BookingStatus.CHECKOUT_PENDING_INSPECTION ||
            isOverdueForced;
          if (!isPostStayClearanceState) {
            return { success: false, releasedAmount: 0 };
          }

          // حواجز السلامة قبل أي تحرير (تحمي مسار الإنهاء المبكر والمسار القياسي معاً)
          if (booking.depositHoldStatus === DepositHoldStatus.FROZEN_FOR_DISPUTE) {
            return { success: false, releasedAmount: 0 };
          }

          if (
            booking.dispute &&
            (booking.dispute.status === DisputeStatus.OPEN ||
              booking.dispute.status === DisputeStatus.UNDER_REVIEW ||
              booking.dispute.status === DisputeStatus.RESOLVED_GUEST_REFUND ||
              booking.dispute.status === DisputeStatus.RESOLVED_SPLIT_50_50)
          ) {
            return { success: false, releasedAmount: 0 };
          }

          if (
            booking.depositClaim &&
            booking.depositClaim.status === DepositClaimStatus.PENDING_REVIEW
          ) {
            return { success: false, releasedAmount: 0 };
          }

          const now = new Date();
          if (
            booking.status === BookingStatus.CHECKOUT_PENDING_INSPECTION &&
            !force &&
            (!booking.inspectionExpiresAt || booking.inspectionExpiresAt > now)
          ) {
            return { success: false, releasedAmount: 0 };
          }

          // معالجة حالة الإنهاء المبكر (MID_STAY_GUEST_PERSONAL): الإيجار حُرّر بالفعل وبقي التأمين فقط للاسترداد
          if (
            booking.rentEscrowStatus === RentEscrowStatus.RELEASED_TO_HOST &&
            booking.depositHoldStatus === DepositHoldStatus.AUTHORIZED_HOLD
          ) {
            const claimedDeposit = await tx.booking.updateMany({
              where: {
                id: booking.id,
                rentEscrowStatus: RentEscrowStatus.RELEASED_TO_HOST,
                depositHoldStatus: DepositHoldStatus.AUTHORIZED_HOLD,
              },
              data: {
                status: BookingStatus.COMPLETED,
                depositHoldStatus: DepositHoldStatus.AUTO_RELEASED,
                actualCheckOutAt: booking.actualCheckOutAt ?? now,
                inspectionExpiresAt: null,
              },
            });
            if (claimedDeposit.count === 0) {
              return { success: false, releasedAmount: 0 };
            }
            const depositToRefund = Number(booking.securityDeposit || 0);
            if (depositToRefund > 0) {
              const guestCurrentEscrow = Number(booking.guest.escrowHeldBalance || 0);
              const safeEscrowDec = Math.min(guestCurrentEscrow, depositToRefund);
              const updatedGuest = await tx.user.update({
                where: { id: booking.guestId },
                data: {
                  availableWalletBalance: { increment: depositToRefund },
                  ...(safeEscrowDec > 0
                    ? { escrowHeldBalance: { decrement: safeEscrowDec } }
                    : {}),
                },
              });
              await tx.ledgerEntry.create({
                data: {
                  bookingId: booking.id,
                  userId: booking.guestId,
                  type: LedgerEntryType.DEPOSIT_REFUND,
                  direction: LedgerDirection.CREDIT,
                  amountEgp: depositToRefund,
                  balanceAfterEgp: Number(updatedGuest.availableWalletBalance),
                  descriptionAr: `استرداد مبلغ التأمين (${depositToRefund} ج.م) بعد انتهاء مهلة الفحص وإتمام الإخلاء`,
                },
              });
            }
            return { success: true, releasedAmount: depositToRefund };
          }

          if (booking.rentEscrowStatus !== RentEscrowStatus.CAPTURED_IN_ESCROW) {
            return { success: false, releasedAmount: 0 };
          }

          const isCompletingInspection =
            booking.status === BookingStatus.CHECKOUT_PENDING_INSPECTION ||
            isOverdueForced;
          const shouldAutoReleaseDeposit =
            isCompletingInspection &&
            booking.depositHoldStatus === DepositHoldStatus.AUTHORIZED_HOLD;

          // [خطوة 3] نقل حالة الضمان (وإغلاق فحص المغادرة إذا انتهت المهلة أو في التحرير القسري المتأخر) ذرياً.
          const claimedBooking = await tx.booking.updateMany({
            where: {
              id: booking.id,
              rentEscrowStatus: RentEscrowStatus.CAPTURED_IN_ESCROW,
              depositHoldStatus: { not: DepositHoldStatus.FROZEN_FOR_DISPUTE },
              status: {
                in: isOverdueForced
                  ? [
                      BookingStatus.COMPLETED,
                      BookingStatus.CHECKOUT_PENDING_INSPECTION,
                      BookingStatus.CHECKED_IN,
                    ]
                  : [
                      BookingStatus.COMPLETED,
                      BookingStatus.CHECKOUT_PENDING_INSPECTION,
                    ],
              },
            },
            data: {
              rentEscrowStatus: RentEscrowStatus.RELEASED_TO_HOST,
              ...(isCompletingInspection
                ? {
                    status: BookingStatus.COMPLETED,
                    actualCheckOutAt: booking.actualCheckOutAt ?? now,
                    inspectionExpiresAt: null,
                  }
                : {}),
              ...(shouldAutoReleaseDeposit
                ? { depositHoldStatus: DepositHoldStatus.AUTO_RELEASED }
                : {}),
            },
          });
          if (claimedBooking.count === 0) {
            return { success: false, releasedAmount: 0 };
          }

          const freshGuest = await tx.user.findUnique({
            where: { id: booking.guestId },
          });
          const freshHost = await tx.user.findUnique({
            where: { id: booking.property.hostId },
          });

          const grossRent = Number(booking.grossRent || 0);
          const securityDeposit = Number(booking.securityDeposit || 0);
          const netHostRent = Number(booking.netHostRent || 0);
          const platformFee = Number(booking.platformFee || 0);

          const guestEscrowTarget = shouldAutoReleaseDeposit
            ? Number((grossRent + securityDeposit).toFixed(2))
            : grossRent;
          const currentGuestEscrow = Math.max(
            0,
            Number(freshGuest?.escrowHeldBalance || 0),
          );
          const safeGuestEscrowDec = Math.min(guestEscrowTarget, currentGuestEscrow);

          let updatedGuest = freshGuest;
          if (
            (shouldAutoReleaseDeposit && securityDeposit > 0) ||
            safeGuestEscrowDec > 0
          ) {
            updatedGuest = await tx.user.update({
              where: { id: booking.guestId },
              data: {
                ...(shouldAutoReleaseDeposit && securityDeposit > 0
                  ? { availableWalletBalance: { increment: securityDeposit } }
                  : {}),
                ...(safeGuestEscrowDec > 0
                  ? { escrowHeldBalance: { decrement: safeGuestEscrowDec } }
                  : {}),
              },
            });
          }

          if (shouldAutoReleaseDeposit && securityDeposit > 0 && updatedGuest) {
            await tx.ledgerEntry.create({
              data: {
                bookingId: booking.id,
                userId: booking.guestId,
                type: LedgerEntryType.DEPOSIT_REFUND,
                direction: LedgerDirection.CREDIT,
                amountEgp: securityDeposit,
                balanceAfterEgp: Number(updatedGuest.availableWalletBalance),
                descriptionAr: `تحرير تلقائي 100% لمبلغ التأمين (${securityDeposit} ج.م) بعد انتهاء مهلة الفحص (120 دقيقة) دون بلاغات`,
              },
            });
          }

          const currentHostEscrow = Math.max(
            0,
            Number(freshHost?.escrowHeldBalance || 0),
          );
          const safeHostEscrowDec = Math.min(netHostRent, currentHostEscrow);

          const updatedHost = await tx.user.update({
            where: { id: booking.property.hostId },
            data: {
              ...(netHostRent > 0
                ? { availableWalletBalance: { increment: netHostRent } }
                : {}),
              ...(safeHostEscrowDec > 0
                ? { escrowHeldBalance: { decrement: safeHostEscrowDec } }
                : {}),
            },
          });

          if (netHostRent > 0) {
            await tx.ledgerEntry.create({
              data: {
                bookingId: booking.id,
                userId: booking.property.hostId,
                type: LedgerEntryType.RENT_RELEASE_TO_HOST,
                direction: LedgerDirection.CREDIT,
                amountEgp: netHostRent,
                balanceAfterEgp: Number(updatedHost.availableWalletBalance),
                descriptionAr: `تحرير صافي إيجار الوحدة (${netHostRent} ج.م) بالكامل إلى رصيد السحب المتاح بالمحفظة بعد اكتمال الإقامة`,
              },
            });
          }

          if (platformFee > 0 && updatedGuest) {
            await tx.ledgerEntry.create({
              data: {
                bookingId: booking.id,
                userId: booking.guestId,
                type: LedgerEntryType.PLATFORM_COMMISSION,
                direction: LedgerDirection.DEBIT,
                amountEgp: platformFee,
                balanceAfterEgp: Number(updatedGuest.availableWalletBalance),
                metadataJson: {
                  settledFromEscrow: true,
                  hostId: booking.property.hostId,
                } as Prisma.InputJsonValue,
                descriptionAr: `استقطاع عمولة حماية المنصة (${platformFee} ج.م) من مبلغ الحجز المحتجز بالضمان`,
              },
            });
          }

          if (isCompletingInspection) {
            await tx.propertyAvailability.updateMany({
              where: { bookingId: booking.id },
              data: {
                status: PropertyAvailabilityStatus.AVAILABLE,
                lockedUntil: null,
                bookingId: null,
              },
            });
          }

          return { success: true, releasedAmount: netHostRent };
        });
  }
}

// --- Merged from disputes.repository.ts ---

// --- Merged from prisma-dispute.repository.ts ---
/**
 * تنفيذ مستودع النزاعات والتحكيم بالاعتماد على Prisma ومعاملات قواعد البيانات التفاعلية.
 */
@Injectable()
export class PrismaDisputeRepository implements IDisputeRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * إنشاء أو تحديث سجل النزاع وتجميد مبلغ التأمين في معاملة قاعدة بيانات متسقة.
   */
  async createOrUpdateDispute(
    params: CreateOrUpdateDisputeParams,
  ): Promise<DisputeWithRelations> {
    return this.prisma.$transaction(async (tx) => {
      // قفل صف الحجز تشاؤمياً لمنع تعارض إغلاق/تحرير الإسكرو بالتوازي مع فتح النزاع.
      await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${params.bookingId}::uuid FOR UPDATE`;
      const booking = await tx.booking.findUnique({
        where: { id: params.bookingId },
        include: { dispute: true, depositClaim: true, property: true },
      });
      if (!booking) {
        throw new AppDomainException({
          statusCode: HttpStatus.NOT_FOUND,
          errorCode: 'DISPUTE_BOOKING_NOT_FOUND',
          messageAr: 'الحجز المراد فتح نزاع عليه غير موجود في قاعدة البيانات',
          messageEn: 'Target booking for dispute was not found',
          moduleName: 'disputes',
          useCaseName: 'FileDisputeUseCase',
        });
      }

      if (
        booking.guestId !== params.initiatorId &&
        booking.property?.hostId !== params.initiatorId
      ) {
        throw new AppDomainException({
          statusCode: HttpStatus.FORBIDDEN,
          errorCode: 'DISPUTE_INITIATOR_FORBIDDEN',
          messageAr: 'يُسمح فقط لطرفي الحجز (الضيف أو المالك) بفتح نزاع على هذا الحجز',
          messageEn: 'Only booking participants (guest or host) can initiate a dispute',
          moduleName: 'disputes',
          useCaseName: 'FileDisputeUseCase',
        });
      }

      const isInspectionWindowExpired =
        booking.inspectionExpiresAt &&
        new Date(booking.inspectionExpiresAt).getTime() <= Date.now();
      const isEarlyCheckoutInspectionActive =
        booking.status === BookingStatus.CHECKOUT_PENDING_INSPECTION &&
        booking.rentEscrowStatus === RentEscrowStatus.RELEASED_TO_HOST &&
        booking.depositHoldStatus === DepositHoldStatus.AUTHORIZED_HOLD &&
        !isInspectionWindowExpired;

      const isFinanciallySettled =
        booking.status === BookingStatus.COMPLETED ||
        (booking.rentEscrowStatus === RentEscrowStatus.RELEASED_TO_HOST &&
          !isEarlyCheckoutInspectionActive) ||
        booking.rentEscrowStatus === RentEscrowStatus.REFUNDED_TO_GUEST ||
        booking.depositHoldStatus === DepositHoldStatus.AUTO_RELEASED ||
        booking.depositHoldStatus === DepositHoldStatus.PARTIALLY_DEDUCTED ||
        booking.depositHoldStatus === DepositHoldStatus.CAPTURED_FOR_DAMAGES ||
        Boolean(isInspectionWindowExpired && !booking.dispute);

      const hasCheckedInOrPostStay =
        Boolean(booking.actualCheckInAt) ||
        booking.status === BookingStatus.CHECKED_IN ||
        booking.status === BookingStatus.CHECKOUT_PENDING_INSPECTION ||
        booking.status === BookingStatus.DISPUTED;

      if (!hasCheckedInOrPostStay && booking.status === BookingStatus.CONFIRMED) {
        throw new AppDomainException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: 'DISPUTE_REQUIRES_CHECKIN',
          messageAr:
            'لا يمكن تحرير محضر واقعة أو فتح نزاع قبل استلام الشقة فعلياً وإتمام مصافحة الدخول (Check-In)',
          messageEn:
            'Cannot file a police report or dispute before completing unit check-in',
          moduleName: 'disputes',
          useCaseName: 'FileDisputeUseCase',
        });
      }

      if (
        booking.status === BookingStatus.AWAITING_HOST_APPROVAL ||
        booking.status === BookingStatus.CANCELLED ||
        booking.status === BookingStatus.EXPIRED ||
        isFinanciallySettled
      ) {
        throw new AppDomainException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: 'DISPUTE_WINDOW_CLOSED_OR_SETTLED',
          messageAr:
            'لا يمكن تحرير محضر أو فتح نزاع بعد انتهاء الإقامة أو انقضاء مهلة الفحص (ساعتين من المغادرة) وتحويل المستحقات ورد التأمين',
          messageEn:
            'Cannot file a dispute or police report after checkout clearance, inspection window expiry, or financial settlement',
          moduleName: 'disputes',
          useCaseName: 'FileDisputeUseCase',
        });
      }

      if (
        booking.dispute &&
        booking.dispute.status !== DisputeStatus.OPEN &&
        booking.dispute.status !== DisputeStatus.UNDER_REVIEW
      ) {
        throw new AppDomainException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: 'DISPUTE_ALREADY_RESOLVED',
          messageAr:
            'تم الفصل النهائي في نزاع هذا الحجز مسبقاً ولا يمكن إعادة فتحه',
          messageEn: 'Dispute for this booking has already been resolved',
          moduleName: 'disputes',
          useCaseName: 'FileDisputeUseCase',
        });
      }

      if (
        booking.dispute &&
        (booking.dispute.status === DisputeStatus.OPEN ||
          booking.dispute.status === DisputeStatus.UNDER_REVIEW) &&
        booking.dispute.initiatorId !== params.initiatorId
      ) {
        throw AppDomainException.forbidden({
          errorCode: 'DISPUTE_COMPLAINANT_OVERWRITE_FORBIDDEN',
          messageAr:
            'يوجد نزاع مفتوح بالفعل من الطرف الآخر؛ يرجى تقديم مذكرة الدفاع عبر مسار الرد الرسمي بدلاً من استبدال ملف الشكوى',
          messageEn:
            'An open dispute already exists by the other party; submit your defense via police-report/defense endpoint',
          moduleName: 'disputes',
          useCaseName: 'FileDisputeUseCase',
        });
      }

      const maxDeposit = Number(booking.securityDeposit || 0);
      const maxTotalEscrow = Number(booking.grossRent || 0) + maxDeposit;
      const requestedClaim = Number(params.claimedAmount || 0);
      const boundedClaim =
        requestedClaim > 0
          ? Number(
              Math.min(
                requestedClaim,
                maxTotalEscrow > 0 ? maxTotalEscrow : requestedClaim,
              ).toFixed(2),
            )
          : maxDeposit;

      const freezeClaimed = await tx.booking.updateMany({
        where: {
          id: params.bookingId,
          status: {
            in: [
              BookingStatus.CONFIRMED,
              BookingStatus.CHECKED_IN,
              BookingStatus.CHECKOUT_PENDING_INSPECTION,
              BookingStatus.DISPUTED,
            ],
          },
          rentEscrowStatus: {
            in: isEarlyCheckoutInspectionActive
              ? [RentEscrowStatus.RELEASED_TO_HOST]
              : [
                  RentEscrowStatus.CAPTURED_IN_ESCROW,
                  RentEscrowStatus.FROZEN_FOR_DISPUTE,
                ],
          },
          depositHoldStatus: {
            notIn: [
              DepositHoldStatus.AUTO_RELEASED,
              DepositHoldStatus.CAPTURED_FOR_DAMAGES,
              DepositHoldStatus.PARTIALLY_DEDUCTED,
            ],
          },
        },
        data: {
          status: BookingStatus.DISPUTED,
          ...(isEarlyCheckoutInspectionActive
            ? {}
            : { rentEscrowStatus: RentEscrowStatus.FROZEN_FOR_DISPUTE }),
          depositHoldStatus: DepositHoldStatus.FROZEN_FOR_DISPUTE,
        },
      });
      if (freezeClaimed.count === 0) {
        throw new AppDomainException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: 'DISPUTE_WINDOW_CLOSED_OR_SETTLED',
          messageAr:
            'تمت تسوية الضمان أو إغلاق هذا الحجز مسبقاً ولا يمكن تجميده الآن',
          messageEn: 'Booking was already settled or cannot be frozen for dispute',
          moduleName: 'disputes',
          useCaseName: 'FileDisputeUseCase',
        });
      }

      const nowIso = new Date().toISOString();
      const caseRef =
        (booking.dispute as any)?.caseRef ||
        computeDisputeCaseRef(params.bookingId, booking.dispute?.createdAt || nowIso);
      const policeReportNumber =
        params.officialPoliceReportNumber?.trim() ||
        (booking.dispute as any)?.officialPoliceReportNumber ||
        caseRef;
      const incidentCategory = normalizeIncidentCategory(
        params.incidentCategory || params.reasonCode,
      );
      const uploaderRole =
        booking.property?.hostId === params.initiatorId
          ? 'مالك العقار (الشاكي)'
          : 'المستأجر (الشاكي)';
      const evidenceUrls = [...params.evidenceImageUrls];
      const evidenceFileHashes: EvidenceFileFingerprint[] = evidenceUrls
        .map((url) => {
          const clean = String(url || '').trim();
          const uploadsIdx = clean.indexOf('/uploads/');
          if (uploadsIdx >= 0) {
            const rel = clean
              .slice(uploadsIdx + '/uploads/'.length)
              .split('?')[0]
              .replace(/^[/\\]+/, '');
            const uploadsRoot = path.resolve(
              process.env.UPLOADS_DIR || path.resolve(process.cwd(), 'uploads'),
            );
            const abs =
              rel && !rel.includes('..') ? path.resolve(uploadsRoot, rel) : null;
            if (
              abs &&
              abs.startsWith(uploadsRoot + path.sep) &&
              fs.existsSync(abs) &&
              fs.statSync(abs).isFile()
            ) {
              const stat = fs.statSync(abs);
              const sha256 = crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex');
              return {
                url: clean,
                sha256,
                fileName: path.basename(abs),
                sizeBytes: stat.size,
                uploadedAtIso: nowIso,
                uploaderRole,
              };
            }
          }
          const evidencePrefix = '/api/v1/disputes/evidence/';
          if (clean.startsWith(evidencePrefix)) {
            const safeName = path.basename(clean.slice(evidencePrefix.length).split('?')[0]);
            const privRoot = path.resolve(
              process.env.PRIVATE_STORAGE_DIR || path.resolve(process.cwd(), 'private_storage'),
              'evidence',
            );
            const abs =
              /^[a-zA-Z0-9._-]+$/.test(safeName) ? path.resolve(privRoot, safeName) : null;
            if (
              abs &&
              abs.startsWith(privRoot + path.sep) &&
              fs.existsSync(abs) &&
              fs.statSync(abs).isFile()
            ) {
              const stat = fs.statSync(abs);
              const sha256 = crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex');
              return {
                url: clean,
                sha256,
                fileName: safeName,
                sizeBytes: stat.size,
                uploadedAtIso: nowIso,
                uploaderRole,
              };
            }
          }
          if (clean.startsWith('data:') && clean.includes(',')) {
            const [meta, b64] = clean.split(',');
            if (b64) {
              const buf = Buffer.from(b64, 'base64');
              const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
              const mimeMatch = meta.match(/^data:([^;]+)/i);
              return {
                url: clean,
                sha256,
                fileName: 'live-evidence-capture.jpg',
                mimeType: mimeMatch?.[1] || 'image/jpeg',
                sizeBytes: buf.length,
                uploadedAtIso: nowIso,
                uploaderRole,
              };
            }
          }
          return null;
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      const existingDispute = await tx.dispute.findUnique({
        where: { bookingId: params.bookingId },
        select: { status: true },
      });
      if (
        existingDispute &&
        existingDispute.status !== DisputeStatus.OPEN &&
        existingDispute.status !== DisputeStatus.UNDER_REVIEW
      ) {
        throw AppDomainException.conflict({
          errorCode: 'DISPUTE_ALREADY_RESOLVED',
          messageAr: 'تم الفصل في هذا النزاع مسبقاً ولا يمكن إعادة فتحه',
          messageEn: 'Cannot reopen a resolved dispute',
          moduleName: 'disputes',
          useCaseName: 'PrismaDisputeRepository.createOrUpdateDispute',
        });
      }

      const upserted = await tx.dispute.upsert({
        where: { bookingId: params.bookingId },
        update: {
          caseRef,
          incidentCategory,
          incidentOccurredAt: params.incidentOccurredAt ?? undefined,
          reasonCode: params.reasonCode,
          description: params.description,
          itemizedClaimsJson: (params.itemizedClaims || []) as unknown as Prisma.InputJsonValue,
          violatedHouseRulesJson: (params.violatedHouseRules || []) as unknown as Prisma.InputJsonValue,
          claimedAmount: boundedClaim,
          evidenceImageUrls: evidenceUrls as Prisma.InputJsonValue,
          policeReportNumber,
          officialPoliceReportNumber: params.officialPoliceReportNumber ?? undefined,
          officialPoliceStationAr: params.officialPoliceStationAr ?? undefined,
          officialPoliceReportDate: params.officialPoliceReportDate ?? undefined,
          evidenceFileHashes: evidenceFileHashes as unknown as Prisma.InputJsonValue,
          status: existingDispute?.status ?? DisputeStatus.OPEN,
        },
        create: {
          bookingId: params.bookingId,
          initiatorId: params.initiatorId,
          caseRef,
          incidentCategory,
          incidentOccurredAt: params.incidentOccurredAt ?? new Date(),
          reasonCode: params.reasonCode,
          description: params.description,
          itemizedClaimsJson: (params.itemizedClaims || []) as unknown as Prisma.InputJsonValue,
          violatedHouseRulesJson: (params.violatedHouseRules || []) as unknown as Prisma.InputJsonValue,
          respondentDefenseAr: params.respondentDefenseAr ?? null,
          claimedAmount: boundedClaim,
          evidenceImageUrls: evidenceUrls as Prisma.InputJsonValue,
          policeReportNumber,
          officialPoliceReportNumber: params.officialPoliceReportNumber ?? null,
          officialPoliceStationAr: params.officialPoliceStationAr ?? null,
          officialPoliceReportDate: params.officialPoliceReportDate ?? null,
          evidenceFileHashes: evidenceFileHashes as unknown as Prisma.InputJsonValue,
          status: DisputeStatus.OPEN,
        },
        include: {
          booking: {
            include: {
              property: { include: { host: true } },
              guest: true,
            },
          },
          initiator: true,
        },
      });

      const computedBundleHash = computeCanonicalEvidenceBundleHash({
        caseRef,
        bookingId: params.bookingId,
        disputeId: upserted.id,
        incidentCategory,
        description: params.description,
        evidenceFileHashes: evidenceFileHashes.map((e) => e.sha256),
        officialPoliceReportNumber:
          params.officialPoliceReportNumber ||
          (upserted as any).officialPoliceReportNumber ||
          null,
      });

      const finalDispute = await tx.dispute.update({
        where: { id: upserted.id },
        data: {
          evidenceSealHash: computedBundleHash,
          evidenceBundleHash: computedBundleHash,
        },
        include: {
          booking: {
            include: {
              property: { include: { host: true } },
              guest: true,
            },
          },
          initiator: true,
        },
      });

      const caseLabel = finalDispute.caseRef ?? finalDispute.id.slice(0, 8);
      const counterpartyIds = new Set<string>();
      if (finalDispute.booking.guestId !== finalDispute.initiatorId) {
        counterpartyIds.add(finalDispute.booking.guestId);
      }
      if (finalDispute.booking.property.hostId !== finalDispute.initiatorId) {
        counterpartyIds.add(finalDispute.booking.property.hostId);
      }

      const activeAdmins = await tx.user.findMany({
        where: {
          role: 'SUPER_ADMIN',
          isActive: true,
          id: { not: finalDispute.initiatorId },
        },
        select: { id: true },
      });

      const notificationRows: Array<{
        userId: string;
        type: string;
        titleAr: string;
        bodyAr: string;
        actionUrl: string;
        bookingId: string;
        propertyId: string;
        isPinned: boolean;
      }> = [];

      for (const counterpartyId of counterpartyIds) {
        notificationRows.push({
          userId: counterpartyId,
          type: 'DISPUTE_OPENED',
          titleAr: 'تم فتح نزاع وتجميد أموال الضمان',
          bodyAr: `تم فتح ملف نزاع (${caseLabel}) على حجز "${finalDispute.booking.property.title}". تم تجميد أموال الضمان ولن يتم صرف أي مبالغ إلا بعد فصل الإدارة.`,
          actionUrl: `/bookings/${finalDispute.bookingId}/active`,
          bookingId: finalDispute.bookingId,
          propertyId: finalDispute.booking.propertyId,
          isPinned: true,
        });
      }

      for (const adminUser of activeAdmins) {
        if (counterpartyIds.has(adminUser.id)) continue;
        notificationRows.push({
          userId: adminUser.id,
          type: 'DISPUTE_ALERT',
          titleAr: `نزاع جديد يتطلب التحكيم (${caseLabel})`,
          bodyAr: `تم فتح نزاع على "${finalDispute.booking.property.title}" بقيمة مطالبة ${Number(finalDispute.claimedAmount ?? 0).toFixed(0)} ج.م وأموال الضمان مجمدة الآن.`,
          actionUrl: '/admin/dashboard?tab=disputes',
          bookingId: finalDispute.bookingId,
          propertyId: finalDispute.booking.propertyId,
          isPinned: true,
        });
      }

      if (notificationRows.length > 0) {
        await tx.notification.createMany({ data: notificationRows });
      }

      return finalDispute;
    });
}

  async updatePoliceReportMetadata(
    params: UpdatePoliceReportParams,
  ): Promise<DisputeWithRelations> {
    const cleanId = params.disputeOrBookingId.trim();
        const isUuid =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            cleanId,
          );
        const existing = await this.prisma.dispute.findFirst({
          where: isUuid
            ? { OR: [{ id: cleanId }, { bookingId: cleanId }] }
            : { OR: [{ caseRef: cleanId }, { policeReportNumber: cleanId }] },
          include: {
            booking: {
              include: {
                property: { include: { host: true } },
                guest: true,
                digitalContract: true,
              },
            },
            initiator: true,
          },
        });

        if (!existing) {
          throw new AppDomainException({
            statusCode: HttpStatus.NOT_FOUND,
            errorCode: 'DISPUTE_NOT_FOUND',
            messageAr: 'ملف النزاع المطلوب ربط محضر الشرطة به غير موجود',
            messageEn: 'Dispute record not found',
            moduleName: 'disputes',
            useCaseName: 'UpdateDisputePoliceReportUseCase',
          });
        }

        const isParticipant =
          existing.booking.guestId === params.actorId ||
          existing.booking.property.hostId === params.actorId;
        if (!params.isAdmin && !isParticipant) {
          throw AppDomainException.forbidden({
            errorCode: 'POLICE_REPORT_UPDATE_FORBIDDEN',
            messageAr: 'غير مصرح: يقتصر ربط رقم محضر الشرطة على طرفي النزاع أو الإدارة',
            messageEn: 'Only dispute parties or admins can link an official police report number',
            moduleName: 'disputes',
            useCaseName: 'UpdateDisputePoliceReportUseCase',
          });
        }

        if (
          !params.isAdmin &&
          existing.status !== DisputeStatus.OPEN &&
          existing.status !== DisputeStatus.UNDER_REVIEW
        ) {
          throw AppDomainException.conflict({
            errorCode: 'DISPUTE_ALREADY_RESOLVED',
            messageAr: 'لا يمكن تعديل محضر الشرطة أو المذكرة بعد الفصل النهائي في النزاع',
            messageEn: 'Cannot modify police report metadata after dispute resolution',
            moduleName: 'disputes',
            useCaseName: 'UpdateDisputePoliceReportUseCase',
          });
        }

        if (!params.isAdmin) {
          const isComplainant = existing.initiatorId === params.actorId;
          const isRespondent = isParticipant && !isComplainant;
          const isUpdatingPoliceReport =
            params.officialPoliceReportNumber !== undefined ||
            params.officialPoliceStationAr !== undefined ||
            params.officialPoliceReportDate !== undefined;
          const isUpdatingDefense = params.respondentDefenseAr !== undefined;

          if (isUpdatingPoliceReport && !isComplainant) {
            throw AppDomainException.forbidden({
              errorCode: 'POLICE_REPORT_COMPLAINANT_ONLY',
              messageAr:
                'غير مصرح: يقتصر تسجيل أو تعديل بيانات محضر الشرطة الرسمي على الطرف الشاكي (المُبادر بالنزاع) أو الإدارة',
              messageEn:
                'Only the dispute complainant or admin can update official police report fields',
              moduleName: 'disputes',
              useCaseName: 'UpdateDisputePoliceReportUseCase',
            });
          }

          if (isUpdatingDefense && !isRespondent) {
            throw AppDomainException.forbidden({
              errorCode: 'DEFENSE_RESPONDENT_ONLY',
              messageAr:
                'غير مصرح: يقتصر تقديم مذكرة الدفاع والرد على الطرف المشكو في حقه (المدعى عليه) أو الإدارة',
              messageEn:
                'Only the dispute respondent or admin can update respondentDefenseAr',
              moduleName: 'disputes',
              useCaseName: 'UpdateDisputePoliceReportUseCase',
            });
          }
        }

        const caseRef =
          (existing as any).caseRef ||
          computeDisputeCaseRef(existing.bookingId, existing.createdAt);
        const fileHashes = Array.isArray(existing.evidenceFileHashes)
          ? (existing.evidenceFileHashes as any[])
              .map((x) => (typeof x === 'string' ? x : x?.sha256))
              .filter(Boolean)
          : [];
        const existingOfficialNo = (existing as any).officialPoliceReportNumber;
        if (
          existingOfficialNo &&
          params.officialPoliceReportNumber !== undefined &&
          !String(params.officialPoliceReportNumber || '').trim() &&
          !params.isAdmin
        ) {
          throw AppDomainException.badRequest({
            errorCode: 'POLICE_REPORT_NUMBER_IMMUTABLE',
            messageAr: 'لا يمكن مسح رقم محضر الشرطة الرسمي بعد تسجيله',
            messageEn: 'Cannot clear an already-recorded official police report number',
            moduleName: 'disputes',
            useCaseName: 'UpdateDisputePoliceReportUseCase',
          });
        }
        const nextOfficialNo =
          params.officialPoliceReportNumber !== undefined &&
          String(params.officialPoliceReportNumber || '').trim()
            ? String(params.officialPoliceReportNumber).trim()
            : existingOfficialNo;
        const nextBundleHash = computeCanonicalEvidenceBundleHash({
          caseRef,
          bookingId: existing.bookingId,
          disputeId: existing.id,
          incidentCategory: (existing as any).incidentCategory || existing.reasonCode,
          description: existing.description,
          evidenceFileHashes: fileHashes,
          officialPoliceReportNumber: nextOfficialNo,
        });

        return this.prisma.dispute.update({
          where: { id: existing.id },
          data: {
            caseRef,
            officialPoliceReportNumber: nextOfficialNo,
            officialPoliceStationAr:
              params.officialPoliceStationAr !== undefined
                ? params.officialPoliceStationAr
                : (existing as any).officialPoliceStationAr,
            officialPoliceReportDate:
              params.officialPoliceReportDate !== undefined
                ? params.officialPoliceReportDate
                : (existing as any).officialPoliceReportDate,
            respondentDefenseAr:
              params.respondentDefenseAr !== undefined
                ? params.respondentDefenseAr
                : (existing as any).respondentDefenseAr,
            evidenceBundleHash: nextBundleHash,
            evidenceSealHash: nextBundleHash,
          },
          include: {
            booking: {
              include: {
                property: { include: { host: true } },
                guest: true,
                digitalContract: true,
              },
            },
            initiator: true,
          },
        });
  }

  /**
   * البحث عن النزاع القائم المرتبط بالحجز وتحميل العلاقات (العقد الرقمي، الأطراف، العقار).
   */
  async findByBookingId(
    bookingId: string,
  ): Promise<DisputeWithRelations | null> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        bookingId,
      );
    if (!isUuid) return null;

    return this.prisma.dispute.findUnique({
          where: { bookingId },
          include: {
            booking: {
              include: {
                property: { include: { host: true } },
                guest: true,
                digitalContract: true,
              },
            },
            initiator: true,
          },
        });
  }

  /**
   * استرجاع سجل الحجز والعقد الرقمي وبيانات النزاع المكتملة لإعداد التقرير الجنائي ومحضر الشرطة.
   */
  async findBookingForPoliceReport(
    bookingId: string,
  ): Promise<BookingForPoliceReport | null> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        bookingId,
      );
    if (!isUuid) return null;

    return this.prisma.booking.findUnique({
          where: { id: bookingId },
          include: {
            property: { include: { host: { include: { kycVerification: true } } } },
            guest: { include: { kycVerification: true } },
            digitalContract: true,
            dispute: true,
          },
        });
  }

  /**
   * البحث عن سجل الحجز/النزاع بواسطة الرقم المرجعي للمحضر أو رقم النزاع أو رقم العقد.
   */
  async findBookingByReferenceOrDispute(
    refOrId: string,
  ): Promise<BookingForPoliceReport | null> {
    const clean = String(refOrId || '')
      .trim()
      .replace(/\.pdf$/i, '')
      .replace(/^#/, '');
    if (!clean) return null;

    const stripped = clean
      .replace(/^EG-FORENSIC-/i, '')
      .replace(/^RAHAL-FORENSIC-/i, '')
      .replace(/^EG-POLICE-/i, '')
      .replace(/^POLICE-KIT-/i, '')
      .replace(/^RAHAL-EG-/i, '')
      .replace(/^RHL-DSP-/i, '')
      .trim();

    const isFullUuid =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            stripped,
          );
        if (isFullUuid) {
          const byExact = await this.prisma.booking.findFirst({
            where: {
              OR: [
                { id: stripped },
                { dispute: { id: stripped } },
                { digitalContract: { id: stripped } },
              ],
            },
            include: {
              property: { include: { host: { include: { kycVerification: true } } } },
              guest: { include: { kycVerification: true } },
              digitalContract: true,
              dispute: true,
            },
          });
          if (byExact) return byExact;
        }
        if (clean.length >= 6) {
          const byRef = await this.prisma.booking.findFirst({
            where: {
              dispute: {
                OR: [
                  { caseRef: { equals: clean, mode: 'insensitive' } },
                  { policeReportNumber: { equals: clean, mode: 'insensitive' } },
                  {
                    officialPoliceReportNumber: {
                      equals: clean,
                      mode: 'insensitive',
                    },
                  },
                ],
              },
            },
            include: {
              property: { include: { host: { include: { kycVerification: true } } } },
              guest: { include: { kycVerification: true } },
              digitalContract: true,
              dispute: true,
            },
          });
          if (byRef) return byRef;
        }
        return null;
  }

  /**
   * التحقق من البصمة التشفيرية (SHA-256 Hash) أو الرقم المرجعي للمستند.
   */
  async verifyDocumentOrEvidenceHash(hashOrRef: string) {
    const clean = String(hashOrRef || '').trim();
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean);
        const contract = await this.prisma.digitalContract.findFirst({
          where: {
            OR: [
              { contractHashSha256: { startsWith: clean, mode: 'insensitive' } },
              { guestSignatureHash: { startsWith: clean, mode: 'insensitive' } },
              { hostSignatureHash: { startsWith: clean, mode: 'insensitive' } },
              ...(isUuid ? [{ id: { equals: clean } }] : []),
            ],
          },
          include: {
            booking: {
              include: {
                property: { include: { host: true } },
                guest: true,
                dispute: true,
              },
            },
          },
        });

        if (contract && contract.booking) {
          const b = contract.booking;
          const evidenceList = Array.isArray(b.dispute?.evidenceImageUrls)
            ? (b.dispute.evidenceImageUrls as string[])
            : [];
          return {
            verified: true,
            documentType: 'DIGITAL_CONTRACT' as const,
            documentTypeLabelAr: 'عقد إيجار إلكتروني موحد (Digital Tenancy Contract)',
            referenceNumber: contract.id,
            bookingId: b.id,
            disputeId: b.dispute?.id || null,
            contractId: contract.id,
            sha256Hash: contract.contractHashSha256,
            propertyTitleAr: b.property.title,
            hostFullNameAr: b.property.host.fullName,
            guestFullNameAr: b.guest.fullName,
            depositStatus: b.depositHoldStatus,
            issuedAtIso: contract.signedAt.toISOString(),
            evidencePhotosCount: evidenceList.length,
          };
        }

        const byRef = await this.findBookingByReferenceOrDispute(clean);
        if (byRef) {
          const evidenceList = Array.isArray(byRef.dispute?.evidenceImageUrls)
            ? (byRef.dispute.evidenceImageUrls as string[])
            : [];
          return {
            verified: true,
            documentType: byRef.dispute ? ('FORENSIC_POLICE_REPORT' as const) : ('DIGITAL_CONTRACT' as const),
            documentTypeLabelAr: byRef.dispute
              ? 'محضر إثبات حالة وتقرير جنائي موثق (Forensic Police Report)'
              : 'عقد إيجار إلكتروني موحد (Digital Tenancy Contract)',
            referenceNumber: `EG-FORENSIC-${byRef.id.slice(0, 8).toUpperCase()}`,
            bookingId: byRef.id,
            disputeId: byRef.dispute?.id || null,
            contractId: byRef.digitalContract?.id || null,
            sha256Hash: byRef.digitalContract?.contractHashSha256 || clean,
            propertyTitleAr: byRef.property.title,
            hostFullNameAr: byRef.property.host.fullName,
            guestFullNameAr: byRef.guest.fullName,
            depositStatus: byRef.depositHoldStatus,
            issuedAtIso: byRef.createdAt.toISOString(),
            evidencePhotosCount: evidenceList.length,
          };
        }

        return {
          verified: false,
          documentType: 'UNKNOWN' as const,
          documentTypeLabelAr: 'لم يتم العثور على مستند مطابق',
          referenceNumber: clean,
          bookingId: null,
          disputeId: null,
          contractId: null,
          sha256Hash: clean,
          propertyTitleAr: null,
          hostFullNameAr: null,
          guestFullNameAr: null,
          depositStatus: null,
          issuedAtIso: new Date().toISOString(),
          evidencePhotosCount: 0,
        };
  }

  async findDisputeParticipantsByEvidenceFilename(
    filename: string,
  ): Promise<{ guestId: string; hostId: string } | null> {
    const clean = path.basename(String(filename || '').trim());
    if (!clean) return null;
    const disputes = await this.prisma.dispute.findMany({
          take: 200,
          orderBy: { createdAt: 'desc' },
          select: {
            evidenceImageUrls: true,
            booking: {
              select: {
                guestId: true,
                property: { select: { hostId: true } },
              },
            },
          },
        });
        for (const d of disputes) {
          const urls = Array.isArray(d.evidenceImageUrls)
            ? (d.evidenceImageUrls as unknown[]).map((u) => String(u || ''))
            : [];
          if (urls.some((u) => u.includes(clean)) && d.booking?.property) {
            return {
              guestId: d.booking.guestId,
              hostId: d.booking.property.hostId,
            };
          }
        }
        return null;
  }
}

// --- Merged from verification.repository.ts ---

// --- Merged from prisma-verification.repository.ts ---
function computeEvidenceSeal(
  bookingId: string,
  disputeId: string | null | undefined,
  evidenceUrls: readonly string[],
): string {
  const raw = `${bookingId}:${disputeId || ''}:${evidenceUrls.join(',')}`;
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function buildPoliceReportRef(bookingId: string, stored?: string | null): string {
  if (stored && stored.trim().length >= 4) return stored.trim();
  return `EG-FORENSIC-${String(bookingId).slice(0, 8).toUpperCase()}`;
}

function resolveUploadsAbsolutePath(urlOrPath: string): string | null {
  const clean = String(urlOrPath || '').trim();
  if (!clean) return null;
  const uploadsIdx = clean.indexOf('/uploads/');
  if (uploadsIdx >= 0) {
    const rel = clean
      .slice(uploadsIdx + '/uploads/'.length)
      .split('?')[0]
      .replace(/^[/\\]+/, '');
    if (!rel || rel.includes('..')) return null;
    const uploadsRoot = path.resolve(
      process.env.UPLOADS_DIR || path.resolve(process.cwd(), 'uploads'),
    );
    const resolved = path.resolve(uploadsRoot, rel);
    if (!resolved.startsWith(uploadsRoot + path.sep)) return null;
    return resolved;
  }
  return null;
}

function computeFileHashIfAvailable(urlOrData: string): string | null {
  const clean = String(urlOrData || '').trim();
  if (!clean) return null;
  if (clean.startsWith('data:') && clean.includes(',')) {
    const [, b64] = clean.split(',');
    if (b64) {
      try {
        return crypto
          .createHash('sha256')
          .update(Buffer.from(b64, 'base64'))
          .digest('hex');
      } catch {
        return null;
      }
    }
  }
  const absPath = resolveUploadsAbsolutePath(clean);
  if (absPath && fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
    try {
      const buf = fs.readFileSync(absPath);
      return crypto.createHash('sha256').update(buf).digest('hex');
    } catch {
      return null;
    }
  }
  return null;
}

function extractEvidenceHashes(
  booking: any,
): VerificationEvidenceFileHashItem[] {
  const dispute = booking?.dispute;
  const urls: string[] = Array.isArray(dispute?.evidenceImageUrls)
    ? dispute.evidenceImageUrls.map((u: any) => String(u || '')).filter(Boolean)
    : [];

  const storedMap = new Map<string, string>();
  const storedRaw = dispute?.evidenceFileHashes;
  if (Array.isArray(storedRaw)) {
    for (const entry of storedRaw) {
      if (entry && typeof entry === 'object' && entry.url && entry.sha256) {
        storedMap.set(String(entry.url), String(entry.sha256).toLowerCase());
      } else if (typeof entry === 'string' && entry.length >= 16) {
        storedMap.set(entry, entry.toLowerCase());
      }
    }
  }

  const results: VerificationEvidenceFileHashItem[] = [];
  for (const url of urls) {
    const sha256 = storedMap.get(url) || computeFileHashIfAvailable(url);
    if (sha256) {
      results.push({
        url,
        sha256,
        fileName: path.basename(url.split('?')[0]) || 'evidence',
      });
    }
  }
  return results;
}

function toIsoSafe(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string' && val.trim()) return val;
  return new Date().toISOString();
}

function buildRawMatch(
  booking: any,
  matchType: VerificationMatchType,
  matchedHash: string,
): VerificationRawMatch {
  const dispute = booking.dispute || null;
  const contract = booking.digitalContract || booking.contract || null;
  const evidenceUrls: string[] = Array.isArray(dispute?.evidenceImageUrls)
    ? dispute.evidenceImageUrls.map((u: any) => String(u || '')).filter(Boolean)
    : [];
  const evidenceFileHashes = extractEvidenceHashes(booking);
  const caseRef =
    (dispute?.caseRef && String(dispute.caseRef).trim()) ||
    computeDisputeCaseRef(booking.id, dispute?.createdAt ?? booking.createdAt);
  const incidentCategory = dispute
    ? normalizeIncidentCategory(dispute.incidentCategory || dispute.reasonCode)
    : null;
  const officialPoliceReportNumber = dispute?.officialPoliceReportNumber
    ? String(dispute.officialPoliceReportNumber).trim()
    : null;
  const evidenceBundleHash =
    (dispute?.evidenceBundleHash && String(dispute.evidenceBundleHash).trim()) ||
    (dispute?.evidenceSealHash && String(dispute.evidenceSealHash).trim()) ||
    computeCanonicalEvidenceBundleHash({
      caseRef,
      bookingId: booking.id,
      disputeId: dispute?.id || booking.id,
      incidentCategory: incidentCategory || 'PROPERTY_DAMAGE',
      description: String(dispute?.description || booking.abortNotes || ''),
      evidenceFileHashes: evidenceFileHashes.map((e) => e.sha256),
      officialPoliceReportNumber,
    });
  const policeReportNumber =
    officialPoliceReportNumber ||
    buildPoliceReportRef(booking.id, dispute?.policeReportNumber || caseRef);

  return {
    matchType,
    matchedHash,
    caseRef,
    contractId: contract?.id ?? null,
    bookingId: booking.id,
    disputeId: dispute?.id ?? null,
    policeReportNumber,
    officialPoliceReportNumber,
    officialPoliceStationAr: dispute?.officialPoliceStationAr ?? null,
    officialPoliceReportDateIso: dispute?.officialPoliceReportDate
      ? toIsoSafe(dispute.officialPoliceReportDate)
      : null,
    incidentCategory,
    incidentCategoryLabelAr: incidentCategory
      ? getIncidentCategoryLabelAr(incidentCategory)
      : null,
    propertyTitleAr: booking.property?.title || 'وحدة سكنية موثقة',
    governorateAr: booking.property?.governorate || null,
    hostId: booking.property?.hostId || booking.property?.host?.id || '',
    hostFullNameAr: booking.property?.host?.fullName || 'المالك الموثق',
    guestId: booking.guestId || booking.guest?.id || '',
    guestFullNameAr: booking.guest?.fullName || 'المستأجر الموثق',
    contractHashSha256: contract?.contractHashSha256 ?? null,
    renterSignatureHash: contract?.guestSignatureHash ?? null,
    ownerSignatureHash: contract?.hostSignatureHash ?? null,
    evidenceSealHash: evidenceBundleHash,
    evidenceBundleHash,
    evidenceFileHashes,
    verificationUrl: buildVerificationQrUrl({
      caseRef,
      bundleHash: evidenceBundleHash,
    }),
    depositStatus: booking.depositHoldStatus ?? null,
    disputeStatus: dispute?.status ?? null,
    bookingStatus: booking.status ?? null,
    issuedAtIso: toIsoSafe(
      dispute?.createdAt ?? contract?.signedAt ?? booking.createdAt,
    ),
    evidencePhotosCount: evidenceUrls.length,
  };
}

function matchBookingAgainstQuery(
  booking: any,
  cleanQuery: string,
): VerificationRawMatch | null {
  const qLower = cleanQuery.toLowerCase();
  const qUpper = cleanQuery.toUpperCase();
  const contract = booking.digitalContract || booking.contract || null;
  const dispute = booking.dispute || null;

  const contractHash = String(contract?.contractHashSha256 || '');
  const guestSig = String(contract?.guestSignatureHash || '');
  const hostSig = String(contract?.hostSignatureHash || '');
  const evidenceUrls: string[] = Array.isArray(dispute?.evidenceImageUrls)
    ? dispute.evidenceImageUrls.map((u: any) => String(u || '')).filter(Boolean)
    : [];
  const fileHashes = extractEvidenceHashes(booking);
  const caseRef =
    (dispute?.caseRef && String(dispute.caseRef).trim()) ||
    computeDisputeCaseRef(booking.id, dispute?.createdAt ?? booking.createdAt);
  const computedSeal = computeEvidenceSeal(booking.id, dispute?.id, evidenceUrls);
  const canonicalBundleHash = computeCanonicalEvidenceBundleHash({
    caseRef,
    bookingId: booking.id,
    disputeId: dispute?.id || booking.id,
    incidentCategory: dispute?.incidentCategory || dispute?.reasonCode || 'PROPERTY_DAMAGE',
    description: String(dispute?.description || booking.abortNotes || ''),
    evidenceFileHashes: fileHashes.map((f) => f.sha256),
    officialPoliceReportNumber: dispute?.officialPoliceReportNumber || null,
  });
  const storedBundle = String(
    dispute?.evidenceBundleHash || dispute?.evidenceSealHash || '',
  );
  const officialPoliceNo = String(dispute?.officialPoliceReportNumber || '').trim();
  const policeRef = buildPoliceReportRef(
    booking.id,
    dispute?.policeReportNumber,
  );
  const legacyForensicRef = `EG-FORENSIC-${String(booking.id).slice(0, 8).toUpperCase()}`;

  const exactMatch = (candidate: string) => {
    const c = candidate.trim().toLowerCase();
    return Boolean(c && c === qLower);
  };
  const hashMatch = (candidate: string) => {
    const c = candidate.trim().toLowerCase();
    // Allow exact 64-char SHA-256 or at least 16-char hex prefix (never static text prefixes)
    return Boolean(
      c &&
        (c === qLower ||
          (/^[0-9a-f]{16,64}$/i.test(qLower) && c.startsWith(qLower))),
    );
  };

  if (hashMatch(contractHash)) {
    return buildRawMatch(booking, 'CONTRACT', contractHash);
  }
  if (hashMatch(guestSig)) {
    return buildRawMatch(booking, 'RENTER_SIGNATURE', guestSig);
  }
  if (hashMatch(hostSig)) {
    return buildRawMatch(booking, 'OWNER_SIGNATURE', hostSig);
  }
  if (
    hashMatch(storedBundle) ||
    hashMatch(canonicalBundleHash) ||
    hashMatch(computedSeal)
  ) {
    return buildRawMatch(
      booking,
      'EVIDENCE_SEAL',
      storedBundle || canonicalBundleHash,
    );
  }
  if (
    exactMatch(caseRef) ||
    (officialPoliceNo && exactMatch(officialPoliceNo)) ||
    policeRef.toUpperCase() === qUpper ||
    legacyForensicRef === qUpper
  ) {
    return buildRawMatch(
      booking,
      'POLICE_REPORT',
      officialPoliceNo || caseRef,
    );
  }
  if (contract?.id && exactMatch(String(contract.id))) {
    return buildRawMatch(booking, 'CONTRACT', contractHash || String(contract.id));
  }
  if (dispute?.id && exactMatch(String(dispute.id))) {
    return buildRawMatch(booking, 'DISPUTE', storedBundle || canonicalBundleHash);
  }
  if (exactMatch(String(booking.id))) {
    return buildRawMatch(
      booking,
      dispute ? 'POLICE_REPORT' : 'CONTRACT',
      dispute ? caseRef : contractHash || String(booking.id),
    );
  }

  // Check individual evidence file SHA-256 digests
  const matchedFile = fileHashes.find((f) => hashMatch(f.sha256));
  if (matchedFile) {
    return buildRawMatch(booking, 'EVIDENCE_FILE', matchedFile.sha256);
  }

  return null;
}

@Injectable()
export class PrismaVerificationRepository implements IVerificationRepository {
  constructor(private readonly prisma: PrismaService) {}

  private async loadAllBookingsWithRelations(): Promise<any[]> {
    return this.prisma.booking.findMany({
          orderBy: { createdAt: 'desc' },
          include: {
            property: { include: { host: true } },
            guest: true,
            digitalContract: true,
            dispute: true,
          },
        });
  }

  async findByHashOrReference(
    query: string,
  ): Promise<VerificationRawMatch | null> {
    const clean = String(query || '').trim();
    if (!clean) return null;

    // Fast indexed PostgreSQL lookup first when DB is healthy
    const directDbMatch = await (async () => {
        const contract = await this.prisma.digitalContract.findFirst({
          where: {
            OR: [
              { contractHashSha256: { startsWith: clean, mode: 'insensitive' } },
              { guestSignatureHash: { startsWith: clean, mode: 'insensitive' } },
              { hostSignatureHash: { startsWith: clean, mode: 'insensitive' } },
            ],
          },
          include: {
            booking: {
              include: {
                property: { include: { host: true } },
                guest: true,
                digitalContract: true,
                dispute: true,
              },
            },
          },
        });
        if (contract?.booking) {
          return matchBookingAgainstQuery(contract.booking, clean);
        }

        const dispute = await this.prisma.dispute.findFirst({
          where: {
            OR: [
              { caseRef: { startsWith: clean, mode: 'insensitive' } },
              { evidenceBundleHash: { startsWith: clean, mode: 'insensitive' } },
              { evidenceSealHash: { startsWith: clean, mode: 'insensitive' } },
              { policeReportNumber: { startsWith: clean, mode: 'insensitive' } },
              { officialPoliceReportNumber: { startsWith: clean, mode: 'insensitive' } },
            ],
          },
          include: {
            booking: {
              include: {
                property: { include: { host: true } },
                guest: true,
                digitalContract: true,
                dispute: true,
              },
            },
          },
        });
        if (dispute?.booking) {
          return matchBookingAgainstQuery(dispute.booking, clean);
        }

        return null;
      })();

    if (directDbMatch) return directDbMatch;

    // Full scan fallback (covers computed evidence seals, file hashes, booking/dispute ID prefixes & standby)
    const bookings = await this.loadAllBookingsWithRelations();
    for (const b of bookings) {
      const m = matchBookingAgainstQuery(b, clean);
      if (m) return m;
    }
    return null;
  }

  async findByFileSha256(
    fileSha256Hex: string,
    fileBuffer?: Buffer,
  ): Promise<{
    match: VerificationRawMatch | null;
    matchSourceAr: string;
  }> {
    const target = fileSha256Hex.trim().toLowerCase();
    const bookings = await this.loadAllBookingsWithRelations();

    // 1. Direct match against stored Contract Hash, Evidence Seal, or individual Evidence File SHA-256 digests
    for (const b of bookings) {
      const contract = b.digitalContract || b.contract || null;
      const dispute = b.dispute || null;

      if (
        contract?.contractHashSha256 &&
        String(contract.contractHashSha256).trim().toLowerCase() === target
      ) {
        return {
          match: buildRawMatch(b, 'CONTRACT', target),
          matchSourceAr:
            'تطابق مباشر بنسبة 100% مع بصمة العقد الرقمي المحفوظة في قاعدة البيانات (Contract SHA-256)',
        };
      }

      const evidenceUrls: string[] = Array.isArray(dispute?.evidenceImageUrls)
        ? dispute.evidenceImageUrls.map((u: any) => String(u || '')).filter(Boolean)
        : [];
      const seal =
        (dispute?.evidenceSealHash && String(dispute.evidenceSealHash).trim().toLowerCase()) ||
        computeEvidenceSeal(b.id, dispute?.id, evidenceUrls).toLowerCase();

      if (seal === target) {
        return {
          match: buildRawMatch(b, 'EVIDENCE_SEAL', target),
          matchSourceAr:
            'تطابق مباشر بنسبة 100% مع الختم التشفيري لحزمة الأدلة الجنائية (Evidence Seal SHA-256)',
        };
      }

      const fileHashes = extractEvidenceHashes(b);
      const matchedFile = fileHashes.find(
        (item) => item.sha256.toLowerCase() === target,
      );
      if (matchedFile) {
        return {
          match: buildRawMatch(b, 'EVIDENCE_FILE', matchedFile.sha256),
          matchSourceAr: `ملف الدليل أصلي وسليم 100% — متطابق بايت-لبايت مع الدليل الموثّق (${matchedFile.fileName || 'صورة معاينة حية'})`,
        };
      }
    }

    // Strict cryptographic verification: only exact full-file SHA-256 matches are certified authentic.
    void fileBuffer;

    return {
      match: null,
      matchSourceAr:
        'لم يتم العثور على تطابق تشفيري لهذا الملف في سجلات العقود أو الأدلة المجمدة',
    };
  }
}
