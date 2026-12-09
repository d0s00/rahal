import * as crypto from 'crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AllowedGender, BookingStatus, ContractTemplateStatus, CsrContribution, DepositClaimStatus, DepositHoldStatus, DigitalContract, DisputeStatus, Gender, LedgerDirection, LedgerEntryType, Prisma, PropertyAvailabilityStatus, RentEscrowStatus, UserType } from '@prisma/client';
import { DEFAULT_FINANCIAL_CONFIG, DEFAULT_LEGAL_CONTRACT_CLAUSES } from '../../common/constants/platform.constants';
import { AppDomainException } from '../../common/exceptions/app-domain.exception';
import { EncryptionService, computeAcceptanceSignatureHash, computeCanonicalContractHash } from '../../common/crypto/crypto.module';
import { PrismaService } from '../../infrastructure/prisma/prisma.module';
import { AbortReasonScenario, ApproveBookingParams, BookingDatesLockedException, BookingMoneyVO, BookingWithRelations, CouponValidationContext, CreateSoftLockedBookingParams, ExecuteFaultBasedAbortParams, ExtendBookingStayParams, FileCheckoutDamageClaimParams, IBookingRepository, RejectBookingParams } from './bookings_engine.service';
import { TRUST_SCORE_DELTAS, calculateUpdatedTrustScore, getStartOfTodayUtc } from '../../common/utils/common.utils';
import { evaluateAudienceLiabilityRequirement, normalizeTargetAudience } from '../member_2_properties_discovery/properties_discovery.service';

// --- Merged from bookings.repository.ts ---

// --- Merged from prisma-booking.repository.ts ---
/**
 * كائن تحديد العلاقات المتكاملة المطلوب تضمينها في استعلامات الحجز (العقار، المضيف، الصور، الضيف، العقد، النزاع، ومطالبات التأمين).
 */
const BOOKING_INCLUDE = {
  property: {
    include: {
      host: { include: { kycVerification: true } },
      images: { orderBy: { sortOrder: 'asc' as const } },
    },
  },
  guest: { include: { kycVerification: true } },
  digitalContract: true,
  dispute: true,
  depositClaim: true,
  ledgerEntries: { orderBy: { createdAt: 'desc' as const } },
};

/**
 * تنفيذ مستودع الحجوزات بالاعتماد على معاملات Prisma التفاعلية والمخزن الاحتياطي.
 */
@Injectable()
export class PrismaBookingRepository implements IBookingRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * قفل صفوف المستخدمين بترتيب UUID تصاعدي ثابت لمنع Deadlock والـ Read-Modify-Write السالبة.
   */
  private async lockUsersInOrder(
    tx: Prisma.TransactionClient,
    userIds: Array<string | null | undefined>,
  ): Promise<void> {
    const uniqueSorted = Array.from(
      new Set(userIds.filter((id): id is string => Boolean(id && id.trim()))),
    ).sort();
    for (const uid of uniqueSorted) {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${uid}::uuid FOR UPDATE`;
    }
  }

  /**
   * البحث عن حجز بواسطة معرف الـ UUID مع جلب كافة العلاقات المرتبطة.
   * @param bookingId معرف الحجز.
   * @returns سجل الحجز المتكامل أو null في حال عدم وجوده.
   */
  async findById(bookingId: string): Promise<BookingWithRelations | null> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        bookingId,
      );
    if (!isUuid) return null;

    return this.prisma.booking.findUnique({
          where: { id: bookingId },
          include: BOOKING_INCLUDE,
        });
  }

  /**
   * جلب كافة سجلات الحجوزات مرتبة تنازلياً حسب تاريخ الإنشاء.
   * @returns قائمة الحجوزات الكاملة.
   */
  async listAll(): Promise<BookingWithRelations[]> {
    return this.prisma.booking.findMany({
          orderBy: { createdAt: 'desc' },
          take: 100,
          include: BOOKING_INCLUDE,
        });
  }

  /**
   * جلب كافة الحجوزات الخاصة بمستخدم ضيف معين.
   * @param guestId معرف المستخدم الضيف.
   * @returns قائمة حجوزات الضيف.
   */
  async listByGuestId(guestId: string): Promise<BookingWithRelations[]> {
    return this.prisma.booking.findMany({
          where: { guestId },
          orderBy: { createdAt: 'desc' },
          take: 100,
          include: BOOKING_INCLUDE,
        });
  }

  /**
   * جلب كافة الحجوزات الواردة على عقارات مضيف معين.
   * @param hostId معرف المستخدم المضيف.
   * @returns قائمة حجوزات المضيف.
   */
  async listByHostId(hostId: string): Promise<BookingWithRelations[]> {
    return this.prisma.booking.findMany({
          where: { property: { hostId } },
          orderBy: { createdAt: 'desc' },
          take: 100,
          include: BOOKING_INCLUDE,
        });
  }

  /**
   * إنشاء معاملة حجز ذرية مع قفل مؤقت (Soft-Lock) للتواريخ، والتحقق من التوفر وخصومات الكوبون والمسؤولية المجتمعية.
   * @param params معلمات طلب الحجز وتواريخ الإقامة.
   * @returns سجل الحجز المنشأ في حالة انتظار الموافقة.
   */
  async createSoftLockedBookingTransaction(
    params: CreateSoftLockedBookingParams,
  ): Promise<BookingWithRelations> {
    const now = new Date();

    return this.prisma.$transaction(
          async (tx) => {
        // [خطوة 1] قفل تشاؤمي على صف العقار (FOR UPDATE) بتعقيد O(1) عبر المفتاح الأساسي لمنع تسابق الحجوزات المتزامنة (Race Condition / Double Booking).
        await tx.$queryRaw`SELECT id FROM properties WHERE id = ${params.propertyId}::uuid FOR UPDATE`;

        const property = await tx.property.findUnique({
          where: { id: params.propertyId },
          include: { host: true },
        });

        // [خطوة 2] التحقق من جاهزية العقار ومنع المالك من حجز وحدته الخاصة (BOLA / Self-Booking Guard).
        if (
          !property ||
          !property.isActive ||
          !property.isApproved ||
          property.moderationStatus === 'SUSPENDED' ||
          property.moderationStatus === 'REJECTED'
        ) {
          throw new AppDomainException({
            statusCode: HttpStatus.BAD_REQUEST,
            errorCode: 'PROPERTY_NOT_AVAILABLE_FOR_RENT',
            messageAr: 'هذا العقار متوقف مؤقتاً أو غير معروض للإيجار حالياً',
            messageEn: 'Property is paused or unavailable for rent',
            moduleName: 'bookings',
            useCaseName: 'RequestBookingUseCase',
          });
        }

        if (property.hostId === params.guestId) {
          throw AppDomainException.forbidden({
            errorCode: 'CANNOT_BOOK_OWN_PROPERTY',
            messageAr: 'لا يمكنك استئجار عقارك الخاص (أنت مالك الوحدة السكنية)',
            messageEn: 'Host cannot book their own property',
            moduleName: 'bookings',
            useCaseName: 'RequestBookingUseCase',
          });
        }

        const roomsBooked = Math.max(1, Math.floor(Number(params.roomsBooked) || 1));
        const totalRooms = Math.max(1, Number((property as any).totalRooms ?? 1));
        const todayUtc = getStartOfTodayUtc(now);

        // [خطوة 3] فحص الأيام المحجوبة من المالك في تقويم التوافر بتعقيد O(D) لعدد الليالي D.
        // Check PropertyAvailability for host-blocked dates in [checkInDate, checkOutDate)
        const existingSlots = await tx.propertyAvailability.findMany({
          where: {
            propertyId: params.propertyId,
            date: { in: [...params.dates] },
          },
        });

        for (const slot of existingSlots) {
          if (slot.status === PropertyAvailabilityStatus.BLOCKED_BY_HOST) {
            throw new BookingDatesLockedException('RequestBookingUseCase');
          }
        }

        // [خطوة 4] حساب السعة المتبقية للغرف في نمط MULTI_ROOM عبر جمع الحجوزات النشطة المتداخلة وضمان عدم تجاوز totalRooms.
        // Check accepted active bookings overlapping [checkInDate, checkOutDate) for remaining room capacity
        const overlappingAccepted = await tx.booking.findMany({
          where: {
            propertyId: params.propertyId,
            status: {
              in: [
                BookingStatus.CONFIRMED,
                BookingStatus.CHECKED_IN,
                BookingStatus.CHECKOUT_PENDING_INSPECTION,
              ],
            },
            checkOutDate: { gt: todayUtc },
            AND: [
              { checkInDate: { lt: params.checkOutDate } },
              { checkOutDate: { gt: params.checkInDate } },
            ],
          },
          select: { roomsBooked: true },
        });
        const occupiedRooms = overlappingAccepted.reduce(
          (sum, b) => sum + Math.max(1, Number((b as any).roomsBooked ?? 1)),
          0,
        );
        if (occupiedRooms + roomsBooked > totalRooms) {
          throw new BookingDatesLockedException('RequestBookingUseCase');
        }

        // [خطوة 5] منع تكرار طلب حجز معلق من نفس المستأجر لنفس التواريخ داخل المعاملة.
        // Prevent duplicate overlapping pending request by the same guest
        const duplicatePending = await tx.booking.findFirst({
          where: {
            propertyId: params.propertyId,
            guestId: params.guestId,
            status: BookingStatus.AWAITING_HOST_APPROVAL,
            AND: [
              { checkInDate: { lt: params.checkOutDate } },
              { checkOutDate: { gt: params.checkInDate } },
            ],
          },
          select: { id: true },
        });
        if (duplicatePending) {
          throw new BookingDatesLockedException('RequestBookingUseCase');
        }

        const guest = await tx.user.findUniqueOrThrow({
          where: { id: params.guestId },
        });
        if (!guest.isActive || !guest.isKycVerified) {
          throw AppDomainException.forbidden({
            errorCode: 'GUEST_KYC_OR_ACTIVE_REQUIRED',
            messageAr: 'يجب أن يكون الحساب نشطاً وموثقاً بالهوية القومية لإتمام الحجز',
            messageEn: 'Guest account must be active and KYC verified inside transaction',
            moduleName: 'bookings',
            useCaseName: 'RequestBookingUseCase',
          });
        }

        const targetAudience = normalizeTargetAudience(
          (property as any).targetAudience,
          property.allowedGender,
        );
        const liabilityEval = evaluateAudienceLiabilityRequirement({
          targetAudience,
          guestGender: guest.gender,
          guestUserType: guest.userType,
          occupantRelation: params.occupantRelation,
          acceptedLegalLiability: params.acceptedLegalLiability,
          useCaseName: 'RequestBookingUseCase',
        });

        // CSR 35% discount: CSR-supported property + KYC-verified patient/student guest
        const isCsrEligible =
          params.applyCsrSubsidy === true &&
          property.isCsrSupported &&
          guest.isKycVerified &&
          (guest.userType === 'patient' || guest.userType === 'student');

        // Dynamic platform financial config snapshot
        const configRecord = await tx.platformFinancialConfig.findUnique({
          where: { id: 'default' },
        });
        const financialConfig = configRecord
          ? {
              commissionType: configRecord.commissionType,
              commissionValue: Number(configRecord.commissionValue),
              securityDepositMode: configRecord.securityDepositMode,
              defaultSecurityDepositValue: Number(configRecord.defaultSecurityDepositValue),
              minSecurityDepositEgp: Number(configRecord.minSecurityDepositEgp),
              maxSecurityDepositEgp: Number(configRecord.maxSecurityDepositEgp),
              csrDiscountEnabled: configRecord.csrDiscountEnabled,
              csrCommissionDiscountType: configRecord.csrCommissionDiscountType,
              csrCommissionDiscountValue: Number(configRecord.csrCommissionDiscountValue),
              minPayoutAmountEgp: Number(configRecord.minPayoutAmountEgp),
              maxPayoutAmountEgp: Number(configRecord.maxPayoutAmountEgp),
              hostDefaultPenaltyPercent: Number(configRecord.hostDefaultPenaltyPercent),
              hostDefaultMinPenaltyEgp: Number(configRecord.hostDefaultMinPenaltyEgp),
            }
          : undefined;

        // Dynamic promo coupon snapshot & atomic usage increment
        let couponSnapshot: any = null;
        if (params.promoCouponCode) {
          const cleanCode = params.promoCouponCode.trim().toUpperCase();
          const couponRecord = await tx.promoCoupon.findUnique({
            where: { code: cleanCode },
          });

          if (couponRecord) {
            const isCouponActive = couponRecord.isActive;
            const validFromOk = !couponRecord.validFrom || couponRecord.validFrom <= now;
            const validUntilOk = !couponRecord.validUntil || couponRecord.validUntil >= now;
            const usageOk =
              couponRecord.maxUses === null ||
              couponRecord.maxUses === undefined ||
              couponRecord.maxUses === 0 ||
              couponRecord.usedCount < couponRecord.maxUses;

            if (isCouponActive && validFromOk && validUntilOk && usageOk) {
              const couponUpdate = await tx.promoCoupon.updateMany({
                where: {
                  id: couponRecord.id,
                  isActive: true,
                  ...(couponRecord.maxUses && couponRecord.maxUses > 0
                    ? { usedCount: { lt: couponRecord.maxUses } }
                    : {}),
                },
                data: { usedCount: { increment: 1 } },
              });
              if (couponUpdate.count > 0) {
                couponSnapshot = {
                  code: couponRecord.code,
                  discountType: couponRecord.discountType,
                  discountValue: Number(couponRecord.discountValue),
                  isActive: couponRecord.isActive,
                  validFrom: couponRecord.validFrom,
                  validUntil: couponRecord.validUntil,
                  maxUses: couponRecord.maxUses,
                  usedCount: couponRecord.usedCount,
                };
              }
            }
          }
        }

        const money = new BookingMoneyVO(
          Number((Number(property.nightlyPrice) * roomsBooked).toFixed(2)),
          params.nightsCount,
          Number(property.securityDeposit),
          isCsrEligible,
          couponSnapshot,
          financialConfig,
        );

        // [خطوة 6] التحقق الذري من كفاية الرصيد وخصم إجمالي الضمان من المتاح إلى المحجوز (updateMany الشرطي لمنع Double-Spend).
        const debitedGuest = await tx.user.updateMany({
          where: {
            id: guest.id,
            availableWalletBalance: { gte: money.totalGuestHold },
          },
          data: {
            availableWalletBalance: { decrement: money.totalGuestHold },
            escrowHeldBalance: { increment: money.totalGuestHold },
          },
        });
        if (debitedGuest.count === 0) {
          throw new AppDomainException({
            statusCode: HttpStatus.PAYMENT_REQUIRED,
            errorCode: 'INSUFFICIENT_WALLET_BALANCE',
            messageAr: `رصيد محفظتك الحالي (${Number(guest.availableWalletBalance || 0)} ج.م) غير كافٍ لإتمام حجز الوحدة واحتجاز الضمان (${money.totalGuestHold} ج.م). يرجى شحن محفظتك للمتابعة.`,
            messageEn: 'Insufficient wallet balance for booking escrow hold (402 Payment Required)',
            moduleName: 'bookings',
            useCaseName: 'RequestBookingUseCase',
          });
        }
        const updatedGuestOnHold = await tx.user.findUniqueOrThrow({
          where: { id: guest.id },
        });

        // [خطوة 7] تجميد الإصدار القانوني النشط للعقد غير الرجعي (Non-Retroactive Contract Snapshot) وقت إنشاء الحجز.
        // Resolve active ContractTemplate (Non-Retroactive Versioning Engine)
        const dueScheduled = await tx.contractTemplate.findFirst({
          where: {
            status: ContractTemplateStatus.SCHEDULED,
            effectiveFrom: { lte: now },
          },
          orderBy: { effectiveFrom: 'desc' },
        });
        if (dueScheduled) {
          await tx.contractTemplate.updateMany({
            where: {
              status: ContractTemplateStatus.ACTIVE,
              id: { not: dueScheduled.id },
            },
            data: { status: ContractTemplateStatus.ARCHIVED, effectiveTo: now },
          });
          await tx.contractTemplate.update({
            where: { id: dueScheduled.id },
            data: {
              status: ContractTemplateStatus.ACTIVE,
              publishedAt: dueScheduled.publishedAt ?? now,
            },
          });
        }
        const activeTemplate = await tx.contractTemplate.findFirst({
          where: {
            status: ContractTemplateStatus.ACTIVE,
            effectiveFrom: { lte: now },
            OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
          },
          orderBy: { versionNumber: 'desc' },
        });
        const ownerRulesList = Array.isArray((property as any).customOwnerRules)
          ? ((property as any).customOwnerRules as unknown[])
              .map((r) => String(r ?? '').trim())
              .filter(Boolean)
          : Array.isArray(property.houseRules)
            ? (property.houseRules as unknown[])
                .map((r) => String(r ?? '').trim())
                .filter(Boolean)
            : [];
        const legalTermsSnapshot = activeTemplate
          ? {
              versionId: activeTemplate.id,
              versionNumber: activeTemplate.versionNumber,
              title: activeTemplate.title,
              lawReferenceAr: activeTemplate.lawReferenceAr,
              preambleAr: activeTemplate.preambleAr,
              effectiveFrom: activeTemplate.effectiveFrom.toISOString(),
              clauses: activeTemplate.content,
            }
          : {
              versionId: null,
              versionNumber: 1,
              title: 'عقد إيجار إلكتروني محدد المدة (قانون ٤ لسنة ١٩٩٦)',
              lawReferenceAr: 'قانون رقم ٤ لسنة ١٩٩٦ وقانون التوقيع الإلكتروني رقم ١٥ لسنة ٢٠٠٤',
              effectiveFrom: '2025-01-01T00:00:00.000Z',
              clauses: DEFAULT_LEGAL_CONTRACT_CLAUSES,
            };

        const booking = await tx.booking.create({
          data: {
            propertyId: params.propertyId,
            guestId: params.guestId,
            checkInDate: params.checkInDate,
            checkOutDate: params.checkOutDate,
            nightsCount: params.nightsCount,
            companionsCount: params.companionsCount,
            guestPurpose: params.guestPurpose || 'إقامة طبية أو دراسية موثقة',
            roomsBooked,
            acceptedLegalLiability: params.acceptedLegalLiability === true,
            liabilityAcceptedAt: params.acceptedLegalLiability === true ? now : null,
            occupantRelation: liabilityEval.occupantRelation,
            contractVersionId: activeTemplate?.id ?? null,
            legalTermsSnapshot: legalTermsSnapshot as unknown as Prisma.InputJsonValue,
            ownerRulesSnapshot: ownerRulesList as unknown as Prisma.InputJsonValue,
            nightlyPriceSnapshot: money.nightlyPrice,
            securityDepositSnapshot: money.securityDeposit,
            houseRulesSnapshot: property.houseRules as Prisma.InputJsonValue,
            grossRent: money.grossRent,
            platformFee: money.platformFee,
            netHostRent: money.netHostRent,
            securityDeposit: money.securityDeposit,
            promoCouponCode: money.promoCouponCode,
            commissionDiscountAmount: money.totalDiscount,
            commissionTypeSnapshot: financialConfig?.commissionType || 'PERCENTAGE',
            commissionRateSnapshot: financialConfig?.commissionValue ?? 8.0,
            financialSnapshotJson: {
              commissionType: financialConfig?.commissionType || 'PERCENTAGE',
              commissionValue: financialConfig?.commissionValue ?? 8.0,
              basePlatformFee: money.basePlatformFee,
              csrCommissionDiscountType: financialConfig?.csrCommissionDiscountType || 'PERCENTAGE',
              csrCommissionDiscountValue: financialConfig?.csrCommissionDiscountValue ?? 35.0,
              csrDiscount: money.csrDiscount,
              promoCouponCode: money.promoCouponCode,
              couponDiscount: money.couponDiscount,
              finalPlatformFee: money.finalPlatformFee,
              netHostRent: money.netHostRent,
              grossRent: money.grossRent,
              securityDeposit: money.securityDeposit,
              securityDepositMode: financialConfig?.securityDepositMode || 'HOST_DEFINED',
              policyActiveAtIso: now.toISOString(),
            } as Prisma.InputJsonValue,
            hostApprovalExpiresAt: params.lockedUntil,
            status: BookingStatus.AWAITING_HOST_APPROVAL,
            rentEscrowStatus: RentEscrowStatus.AUTHORIZED_HOLD,
            depositHoldStatus: DepositHoldStatus.AUTHORIZED_HOLD,
            paymentMethod: params.paymentMethod,
          },
        });

        // Pending bookings do NOT lock or hide the property in search.
        // Capacity is only consumed when the owner explicitly approves the booking.

        await tx.ledgerEntry.create({
          data: {
            bookingId: booking.id,
            userId: params.guestId,
            type: LedgerEntryType.PREAUTH_HOLD,
            direction: LedgerDirection.DEBIT,
            amountEgp: money.totalGuestHold,
            balanceAfterEgp: Number(updatedGuestOnHold.availableWalletBalance),
            descriptionAr: `تفويض مبدئي مؤقت (Soft-Lock 30m) لإجمالي الإيجار والتأمين (${money.totalGuestHold} ج.م)`,
          },
        });

        const hostHouseRules = Array.isArray(property.houseRules)
          ? (property.houseRules as unknown[])
              .map((r) => String(r ?? '').trim())
              .filter(Boolean)
          : [];
        const resolvedClauses = Array.isArray(legalTermsSnapshot.clauses)
          ? legalTermsSnapshot.clauses
          : DEFAULT_LEGAL_CONTRACT_CLAUSES;
        const numberedClausesText = resolvedClauses
          .map((cl: any, idx: number) => {
            const num = Number(cl?.clauseNumber ?? cl?.number ?? idx + 1);
            const t = String(cl?.titleAr ?? cl?.title ?? `البند ${num}`);
            const b = String(cl?.bodyAr ?? cl?.textAr ?? cl?.body ?? '');
            return `البند (${num}) — ${t}:\n${b}`;
          })
          .join('\n\n');
        const customRulesClauseAr =
          hostHouseRules.length > 0
            ? `\n\nشروط وبنود المالك الخاصة وقواعد المنزل الإلزامية (يُعد التوقيع إقراراً بالعلم والالتزام وتُوثق أي مخالفة لها في المحضر الرسمي):\n${hostHouseRules
                .map((rule, idx) => `${idx + 1}. ${rule}`)
                .join('\n')}`
            : '';
        const legalTextAr = `${legalTermsSnapshot.title}\n${legalTermsSnapshot.lawReferenceAr || ''}\n\nعقد إيجار محدد المدة خاضع لأحكام القانون المدني المصري رقم 4 لسنة 1996 بين المُضيف (${property.host.fullName}) والضيف (${guest.fullName}) للوحدة (${property.title}) من ${params.checkInDate.toISOString().slice(0, 10)} إلى ${params.checkOutDate.toISOString().slice(0, 10)}.\n\n${numberedClausesText}${customRulesClauseAr}`;
        const contractHash = computeCanonicalContractHash({
          bookingId: booking.id,
          propertyId: params.propertyId,
          guestId: params.guestId,
          hostId: property.hostId,
          checkInDate: params.checkInDate.toISOString().slice(0, 10),
          checkOutDate: params.checkOutDate.toISOString().slice(0, 10),
          grossRentEgp: money.grossRent,
          securityDepositEgp: money.securityDeposit,
        });
        const guestSignatureHash = computeAcceptanceSignatureHash({
          role: 'RENTER',
          userId: params.guestId,
          contractId: booking.id,
          bookingId: booking.id,
          signedAtIso: now.toISOString(),
        });

        await tx.digitalContract.create({
          data: {
            bookingId: booking.id,
            contractVersionId: activeTemplate?.id ?? null,
            contractHashSha256: contractHash,
            legalTextAr,
            contractPdfUrl: `/api/v1/contracts/${booking.id}/download`,
            guestSignatureHash,
            hostSignatureHash: 'PENDING_HOST_APPROVAL',
            legalTermsSnapshot: legalTermsSnapshot as unknown as Prisma.InputJsonValue,
            ownerRulesSnapshot: ownerRulesList as unknown as Prisma.InputJsonValue,
            bookingStartDate: params.checkInDate,
            bookingEndDate: params.checkOutDate,
            termsJsonSnapshot: {
              law: 'Egyptian Law No. 4/1996',
              contractVersionId: activeTemplate?.id ?? null,
              contractVersionNumber: legalTermsSnapshot.versionNumber,
              acceptedLegalLiability: params.acceptedLegalLiability === true,
              occupantRelation: liabilityEval.occupantRelation,
              nightlyPriceSnapshot: money.nightlyPrice,
              grossRent: money.grossRent,
              netHostRent: money.netHostRent,
              securityDeposit: money.securityDeposit,
              platformFee: money.platformFee,
              commissionTypeSnapshot: financialConfig?.commissionType || 'PERCENTAGE',
              commissionValueSnapshot: financialConfig?.commissionValue ?? 8,
              csrDiscountSnapshot: money.csrDiscount,
              couponDiscountSnapshot: money.couponDiscount,
              promoCouponCode: money.promoCouponCode,
              hostHouseRules: ownerRulesList,
              financialConfigSnapshot: financialConfig,
            },
          },
        });

        const created = await tx.booking.findUniqueOrThrow({
          where: { id: booking.id },
          include: BOOKING_INCLUDE,
        });

        await tx.notification.createMany({
          data: [
            {
              userId: created.property.hostId,
              type: 'BOOKING_REQUESTED',
              titleAr: 'طلب حجز جديد بانتظار موافقتك',
              bodyAr: `تم استلام طلب حجز جديد على "${created.property.title}" وتم حجز قيمة الضمان داخل منصة رحال. يرجى المراجعة والموافقة أو الرفض.`,
              actionUrl: '/host/bookings',
              bookingId: created.id,
              propertyId: created.propertyId,
              isPinned: true,
            },
            {
              userId: created.guestId,
              type: 'BOOKING_CREATED',
              titleAr: 'تم إرسال طلب الحجز وحجز الضمان',
              bodyAr: `تم إرسال طلب حجزك على "${created.property.title}" وحفظ المبلغ داخل ضمان رحال لحين موافقة المضيف.`,
              actionUrl: `/bookings/${created.id}/active`,
              bookingId: created.id,
              propertyId: created.propertyId,
              isPinned: false,
            },
          ],
        });

        return created;
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );
}

  /**
   * Recomputes `property.availableRooms` from non-expired accepted bookings
   * (`CONFIRMED`, `CHECKED_IN`, `CHECKOUT_PENDING_INSPECTION`) inside a transaction.
   */
  private async recomputePropertyCapacityInTx(
    tx: Prisma.TransactionClient,
    propertyId: string,
    now: Date = new Date(),
  ): Promise<number> {
    const todayUtc = getStartOfTodayUtc(now);
    const prop = await tx.property.findUnique({
      where: { id: propertyId },
      select: { id: true, totalRooms: true },
    });
    if (!prop) return 0;

    const totalRooms = Math.max(1, Number((prop as any).totalRooms ?? 1));
    const activeAccepted = await tx.booking.findMany({
      where: {
        propertyId,
        status: {
          in: [
            BookingStatus.CONFIRMED,
            BookingStatus.CHECKED_IN,
            BookingStatus.CHECKOUT_PENDING_INSPECTION,
          ],
        },
        checkOutDate: { gt: todayUtc },
      },
      select: { roomsBooked: true },
    });
    const occupied = activeAccepted.reduce(
      (sum, b) => sum + Math.max(1, Number((b as any).roomsBooked ?? 1)),
      0,
    );
    const nextAvailable = Math.max(0, totalRooms - occupied);
    await tx.property.update({
      where: { id: propertyId },
      data: { availableRooms: nextAvailable },
    });
    return nextAvailable;
  }

  /**
   * معاملة قبول الحجز من المضيف: تحويل حالة التواريخ إلى BOOKED وتوليد وتخزين رموز QR/OTP وتحديث نقاط الثقة.
   * @param params معلمات الموافقة والرموز المولدة.
   * @returns سجل الحجز المحدث بحالة CONFIRMED.
   */
  async approveBookingTransaction(
    params: ApproveBookingParams,
  ): Promise<BookingWithRelations> {
    return this.prisma.$transaction(
          async (tx) => {
            const now = new Date();
            const todayUtc = getStartOfTodayUtc(now);
            const booking = await tx.booking.findUniqueOrThrow({
              where: { id: params.bookingId },
              include: { property: true, guest: true },
            });

            if (booking.status === BookingStatus.CONFIRMED) {
              return tx.booking.findUniqueOrThrow({
                where: { id: booking.id },
                include: BOOKING_INCLUDE,
              });
            }

            if (booking.status !== BookingStatus.AWAITING_HOST_APPROVAL) {
              throw AppDomainException.conflict({
                errorCode: 'BOOKING_DECISION_ALREADY_FINALIZED',
                messageAr: 'تم البت في طلب الحجز هذا مسبقاً ولا يمكن إعادة قبوله',
                messageEn: `Booking is already in ${booking.status} state`,
                moduleName: 'bookings',
                useCaseName: 'ApproveBookingUseCase',
              });
            }

            const nowApprove = new Date();
            if (
              (booking.hostApprovalExpiresAt &&
                booking.hostApprovalExpiresAt <= nowApprove) ||
              booking.checkOutDate <= todayUtc
            ) {
              throw AppDomainException.conflict({
                errorCode: 'BOOKING_APPROVAL_EXPIRED',
                messageAr:
                  'انتهت مهلة موافقة المضيف أو انقضى تاريخ الإقامة ولا يمكن قبول هذا الحجز',
                messageEn:
                  'Booking host approval window or stay checkout date has expired',
                moduleName: 'bookings',
                useCaseName: 'ApproveBookingUseCase',
              });
            }

            // [خطوة 1] قفل تشاؤمي على صف العقار (FOR UPDATE) لمنع قبول حجزين متنافسين يتجاوزان السعة المتاحة.
            await tx.$queryRaw`SELECT id FROM properties WHERE id = ${booking.propertyId}::uuid FOR UPDATE`;

            const blockedSlot = await tx.propertyAvailability.findFirst({
              where: {
                propertyId: booking.propertyId,
                status: PropertyAvailabilityStatus.BLOCKED_BY_HOST,
                date: { gte: booking.checkInDate, lt: booking.checkOutDate },
              },
              select: { date: true },
            });
            if (blockedSlot) {
              throw AppDomainException.conflict({
                errorCode: 'PROPERTY_DATES_BLOCKED_BY_HOST',
                messageAr:
                  'أحد تواريخ هذا الحجز محجوب حالياً من قِبل المضيف في التقويم',
                messageEn:
                  'One or more dates in this booking are currently blocked by host',
                moduleName: 'bookings',
                useCaseName: 'ApproveBookingUseCase',
              });
            }

            // [خطوة 2] إعادة حساب الإشغال اليومي بدقة O(N) على الحجوزات المتداخلة لتفادي التضارب الجزئي أو الإشباع الكاذب.
            const totalRooms = Math.max(
              1,
              Number((booking.property as any).totalRooms ?? 1),
            );
            const requestedRooms = Math.max(
              1,
              Number((booking as any).roomsBooked ?? 1),
            );
            const overlappingAccepted = await tx.booking.findMany({
              where: {
                propertyId: booking.propertyId,
                id: { not: booking.id },
                status: {
                  in: [
                    BookingStatus.CONFIRMED,
                    BookingStatus.CHECKED_IN,
                    BookingStatus.CHECKOUT_PENDING_INSPECTION,
                  ],
                },
                checkOutDate: { gt: todayUtc },
                AND: [
                  { checkInDate: { lt: booking.checkOutDate } },
                  { checkOutDate: { gt: booking.checkInDate } },
                ],
              },
              select: { roomsBooked: true, checkInDate: true, checkOutDate: true },
            });

            // Per-day occupancy check so non-overlapping days are never falsely saturated
            const saturatedDates: Date[] = [];
            let maxDayOccupied = 0;
            const cursor = new Date(booking.checkInDate);
            while (cursor < booking.checkOutDate) {
              const dayMs = cursor.getTime();
              let dayOccupied = 0;
              for (const b of overlappingAccepted) {
                const ci = new Date(b.checkInDate).getTime();
                const co = new Date(b.checkOutDate).getTime();
                if (dayMs >= ci && dayMs < co) {
                  dayOccupied += Math.max(1, Number((b as any).roomsBooked ?? 1));
                }
              }
              if (dayOccupied > maxDayOccupied) maxDayOccupied = dayOccupied;
              if (dayOccupied + requestedRooms > totalRooms) {
                throw AppDomainException.conflict({
                  errorCode: 'PROPERTY_CAPACITY_EXHAUSTED',
                  messageAr:
                    'عذراً، تم حجز الغرف المتاحة في هذه الوحدة بالكامل خلال نفس الفترة الزمنية',
                  messageEn:
                    'No remaining room capacity for this property in the requested date range',
                  moduleName: 'bookings',
                  useCaseName: 'ApproveBookingUseCase',
                });
              }
              if (dayOccupied + requestedRooms >= totalRooms) {
                saturatedDates.push(new Date(cursor));
              }
              cursor.setUTCDate(cursor.getUTCDate() + 1);
            }

            // [خطوة 3] ترقية حالة الحجز ذرياً إلى CONFIRMED بشرط بقائه في حالة AWAITING_HOST_APPROVAL وتثبيت رموز OTP/QR.
            const claimedBooking = await tx.booking.updateMany({
              where: {
                id: booking.id,
                status: BookingStatus.AWAITING_HOST_APPROVAL,
                OR: [
                  { hostApprovalExpiresAt: null },
                  { hostApprovalExpiresAt: { gt: nowApprove } },
                ],
              },
              data: {
                status: BookingStatus.CONFIRMED,
                rentEscrowStatus: RentEscrowStatus.CAPTURED_IN_ESCROW,
                checkInOtp: params.checkInOtp,
                checkInQrToken: params.checkInQrToken,
                checkOutOtp: params.checkOutOtp,
                checkOutQrToken: params.checkOutQrToken,
                hostApprovalExpiresAt: null,
              },
            });
            if (claimedBooking.count === 0) {
              throw AppDomainException.conflict({
                errorCode: 'BOOKING_DECISION_ALREADY_FINALIZED',
                messageAr: 'تم البت في طلب الحجز هذا مسبقاً ولا يمكن إعادة قبوله',
                messageEn: 'Booking was concurrently updated by another request',
                moduleName: 'bookings',
                useCaseName: 'ApproveBookingUseCase',
              });
            }

            const hostSigIso = new Date().toISOString();
            await tx.digitalContract.updateMany({
              where: { bookingId: booking.id },
              data: {
                hostSignatureHash: computeAcceptanceSignatureHash({
                  role: 'OWNER',
                  userId: booking.property.hostId,
                  contractId: booking.id,
                  bookingId: booking.id,
                  signedAtIso: hostSigIso,
                }),
                signedAt: new Date(hostSigIso),
              },
            });

            if (saturatedDates.length > 0) {
              await tx.propertyAvailability.createMany({
                data: saturatedDates.map((dateObj) => ({
                  propertyId: booking.propertyId,
                  date: dateObj,
                  status: PropertyAvailabilityStatus.BOOKED,
                  lockedUntil: null,
                  bookingId: booking.id,
                })),
                skipDuplicates: true,
              });
              await tx.propertyAvailability.updateMany({
                where: {
                  propertyId: booking.propertyId,
                  date: { in: saturatedDates },
                },
                data: {
                  status: PropertyAvailabilityStatus.BOOKED,
                  lockedUntil: null,
                  bookingId: booking.id,
                },
              });
            }

            await this.lockUsersInOrder(tx, [booking.property.hostId]);

            const host = await tx.user.update({
              where: { id: booking.property.hostId },
              data: {
                escrowHeldBalance: {
                  increment: Number(booking.netHostRent),
                },
              },
            });

            await tx.auditLog.create({
              data: {
                actorId: booking.property.hostId,
                action: 'BOOKING_APPROVED_ESCROW_CAPTURED',
                moduleName: 'bookings',
                targetId: booking.id,
                metadataJson: {
                  bookingId: booking.id,
                  guestId: booking.guestId,
                  netHostRent: Number(booking.netHostRent),
                  hostEscrowHeldBalance: Number(host.escrowHeldBalance),
                  noteAr:
                    'تأكيد الحجز وتجميد صافي الإيجار في حساب الضمان لحين إتمام المغادرة وإخلاء الطرف بدون نزاعات',
                },
              },
            });

            await this.recomputePropertyCapacityInTx(tx, booking.propertyId, now);

            await tx.notification.create({
              data: {
                userId: booking.guestId,
                type: 'BOOKING_APPROVED',
                titleAr: 'تمت الموافقة على حجزك وتأكيد الإقامة',
                bodyAr: `وافق المضيف على طلب حجزك في "${booking.property.title}". يمكنك الآن عرض العقد الرقمي ورمز الوصول من لوحة الحجز النشط.`,
                actionUrl: `/bookings/${booking.id}/active`,
                bookingId: booking.id,
                propertyId: booking.propertyId,
                isPinned: true,
              },
            });

            return tx.booking.findUniqueOrThrow({
              where: { id: booking.id },
              include: BOOKING_INCLUDE,
            });
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
          },
        );
  }

  /**
   * معاملة رفض الحجز من المضيف: إلغاء حجز الأموال في المحفظة، إعادة فتح التواريخ في التقويم، وتحديث نقاط الثقة.
   * @param params معلمات الرفض وأسبابه.
   * @returns سجل الحجز المحدث بحالة CANCELLED.
   */
  async rejectBookingTransaction(
    params: RejectBookingParams,
  ): Promise<BookingWithRelations> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${params.bookingId}::uuid FOR UPDATE`;
      const booking = await tx.booking.findUniqueOrThrow({
        where: { id: params.bookingId },
        include: { guest: true },
      });
      await this.lockUsersInOrder(tx, [booking.guestId]);
      const freshGuest = await tx.user.findUnique({
        where: { id: booking.guestId },
        select: { escrowHeldBalance: true },
      });

      const claimed = await tx.booking.updateMany({
        where: {
          id: booking.id,
          status: BookingStatus.AWAITING_HOST_APPROVAL,
        },
        data: {
          status: BookingStatus.CANCELLED,
          rentEscrowStatus: RentEscrowStatus.REFUNDED_TO_GUEST,
          depositHoldStatus: DepositHoldStatus.AUTO_RELEASED,
          abortReasonCode: 'HOST_REJECTED_PREAPPROVAL',
          abortNotes: params.reason || 'اعتذر المُضيف عن قبول الطلب',
          hostApprovalExpiresAt: null,
        },
      });
      if (claimed.count === 0) {
        throw AppDomainException.conflict({
          errorCode: 'BOOKING_DECISION_ALREADY_FINALIZED',
          messageAr: 'تم البت في طلب الحجز هذا مسبقاً ولا يمكن رفضه مرة أخرى',
          messageEn: `Booking ${booking.id} is no longer AWAITING_HOST_APPROVAL`,
          moduleName: 'bookings',
          useCaseName: 'RejectBookingUseCase',
        });
      }

      await tx.propertyAvailability.updateMany({
        where: { bookingId: booking.id },
        data: {
          status: PropertyAvailabilityStatus.AVAILABLE,
          lockedUntil: null,
          bookingId: null,
        },
      });

      const totalHold = Number(
        (Number(booking.grossRent) + Number(booking.securityDeposit)).toFixed(2),
      );

      const guestEscrowDec = Math.min(
        Number(freshGuest?.escrowHeldBalance || 0),
        totalHold,
      );
      const updatedGuest = await tx.user.update({
        where: { id: booking.guestId },
        data: {
          availableWalletBalance: { increment: totalHold },
          ...(guestEscrowDec > 0
            ? { escrowHeldBalance: { decrement: guestEscrowDec } }
            : {}),
        },
      });

      await tx.ledgerEntry.create({
        data: {
          bookingId: booking.id,
          userId: booking.guestId,
          type: LedgerEntryType.HOLD_VOID,
          direction: LedgerDirection.CREDIT,
          amountEgp: totalHold,
          balanceAfterEgp: Number(updatedGuest.availableWalletBalance),
          descriptionAr:
            'إلغاء التفويض البنكي المؤقت بالكامل (0 ج.م غرامة) وتحرير التواريخ لاعتذار المُضيف',
        },
      });

      await tx.notification.create({
        data: {
          userId: booking.guestId,
          type: 'BOOKING_REJECTED',
          titleAr: 'تعذر قبول طلب الحجز وتم رد المبلغ',
          bodyAr: `تم رفض طلب الحجز من قبل المضيف، وتم رد كامل المبلغ المحجوز بالضمان (${totalHold.toFixed(0)} ج.م) إلى محفظتك فوراً.`,
          actionUrl: '/bookings',
          bookingId: booking.id,
          propertyId: booking.propertyId,
          isPinned: true,
        },
      });

      return tx.booking.findUniqueOrThrow({
        where: { id: booking.id },
        include: BOOKING_INCLUDE,
      });
    });
}

  /**
   * تحرير أقفال الحجوزات المؤقتة منتهية الصلاحية وإعادة فتح تواريخ التوفر وإلغاء حجز الأموال في المحفظة.
   * @param now التاريخ والوقت المرجعي للفحص.
   * @returns عدد الحجوزات التي تم تحريرها.
   */
  async releaseExpiredSoftLocks(now: Date): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
          const expiredBookings = await tx.booking.findMany({
            where: {
              status: BookingStatus.AWAITING_HOST_APPROVAL,
              hostApprovalExpiresAt: { lt: now },
            },
            take: 100,
            include: { guest: true },
          });

          let releasedCount = 0;
          for (const b of expiredBookings) {
            await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${b.id}::uuid FOR UPDATE`;
            await this.lockUsersInOrder(tx, [b.guestId]);
            const claimed = await tx.booking.updateMany({
              where: {
                id: b.id,
                status: BookingStatus.AWAITING_HOST_APPROVAL,
                hostApprovalExpiresAt: { lt: now },
              },
              data: {
                status: BookingStatus.EXPIRED,
                rentEscrowStatus: RentEscrowStatus.REFUNDED_TO_GUEST,
                depositHoldStatus: DepositHoldStatus.AUTO_RELEASED,
                abortReasonCode: 'HOST_APPROVAL_30M_TIMEOUT',
              },
            });
            if (claimed.count === 0) continue;
            releasedCount += 1;

            await tx.propertyAvailability.updateMany({
              where: { bookingId: b.id },
              data: {
                status: PropertyAvailabilityStatus.AVAILABLE,
                lockedUntil: null,
                bookingId: null,
              },
            });

            const totalHold = Number(
              (Number(b.grossRent) + Number(b.securityDeposit)).toFixed(2),
            );
            const freshGuest = await tx.user.findUnique({
              where: { id: b.guestId },
              select: { escrowHeldBalance: true },
            });
            const guestEscrowDec = Math.min(
              Number(freshGuest?.escrowHeldBalance || 0),
              totalHold,
            );
            const updatedGuest = await tx.user.update({
              where: { id: b.guestId },
              data: {
                availableWalletBalance: { increment: totalHold },
                ...(guestEscrowDec > 0
                  ? { escrowHeldBalance: { decrement: guestEscrowDec } }
                  : {}),
              },
            });

            await tx.ledgerEntry.create({
              data: {
                bookingId: b.id,
                userId: b.guestId,
                type: LedgerEntryType.HOLD_VOID,
                direction: LedgerDirection.CREDIT,
                amountEgp: totalHold,
                balanceAfterEgp: Number(updatedGuest.availableWalletBalance),
                descriptionAr:
                  'إلغاء تلقائي للتفويض البنكي المؤقت لانتهاء مهلة الـ 30 دقيقة دون رد من المُضيف',
              },
            });
          }

          return releasedCount;
        });
  }

  /**
   * معاملة التحقق من مصافحة استلام المفتاح (Check-In Handshake #1): تحويل الحجز إلى CHECKED_IN وحجز الإيجار في الإسكرو.
   * @param bookingId معرف الحجز.
   * @returns سجل الحجز المحدث.
   */
  async verifyCheckInHandshakeTransaction(
    bookingId: string,
  ): Promise<BookingWithRelations> {
    return this.prisma.$transaction(async (tx) => {
      // [خطوة 1] قراءة سجل الحجز بتعقيد O(1) للتحقق من وجوده وحالته الحالية.
      const booking = await tx.booking.findUniqueOrThrow({
        where: { id: bookingId },
        include: { property: { include: { host: true } } },
      });

      // [خطوة 2] ترقية الحالة ذرياً عبر updateMany المشروط بحالة CONFIRMED لمنع تسابق المصافحة المزدوجة.
      const claimed = await tx.booking.updateMany({
        where: { id: booking.id, status: BookingStatus.CONFIRMED },
        data: {
          status: BookingStatus.CHECKED_IN,
          rentEscrowStatus: RentEscrowStatus.CAPTURED_IN_ESCROW,
          actualCheckInAt: new Date(),
        },
      });
      if (claimed.count === 0) {
        throw AppDomainException.conflict({
          errorCode: 'INVALID_BOOKING_STATE_TRANSITION',
          messageAr: 'لا يمكن تسجيل الدخول إلا لحجز مؤكد',
          messageEn: `Cannot check-in booking from state ${booking.status}`,
          moduleName: 'bookings',
          useCaseName: 'verifyCheckInHandshakeTransaction',
        });
      }

      await tx.notification.createMany({
        data: [
          {
            userId: booking.guestId,
            type: 'CHECKIN_COMPLETED',
            titleAr: 'تم تأكيد استلام الوحدة بنجاح',
            bodyAr: `تم إتمام تسجيل الوصول في "${booking.property.title}" بنجاح وتفعيل الحماية المالية لإقامتك عبر ضمان رحال.`,
            actionUrl: `/bookings/${booking.id}/active`,
            bookingId: booking.id,
            propertyId: booking.propertyId,
            isPinned: false,
          },
          {
            userId: booking.property.hostId,
            type: 'CHECKIN_COMPLETED',
            titleAr: 'تم تسجيل وصول الضيف إلى وحدتك',
            bodyAr: `أكد الضيف استلام الوحدة "${booking.property.title}" رسمياً، وتبقى مستحقات الضمان محجوزة بأمان حتى إتمام المغادرة.`,
            actionUrl: `/bookings/${booking.id}/active`,
            bookingId: booking.id,
            propertyId: booking.propertyId,
            isPinned: false,
          },
        ],
      });

      // [خطوة 3] إرجاع سجل الحجز المحدّث بكامل العلاقات للعرض والتدقيق.
      return tx.booking.findUniqueOrThrow({
        where: { id: booking.id },
        include: BOOKING_INCLUDE,
      });
    });
}

  /**
   * معاملة التحقق من مصافحة المغادرة وإخلاء الطرف (Check-Out Handshake #2): تحرير كامل الوديعة للضيف وصرف الإيجار للمضيف وإغلاق الحجز.
   * @param bookingId معرف الحجز.
   * @returns سجل الحجز المكتمل (COMPLETED).
   */
  async verifyCheckoutClearanceTransaction(
    bookingId: string,
  ): Promise<BookingWithRelations> {
    return this.prisma.$transaction(async (tx) => {
      // [خطوة 1] قفل صف الحجز تشاؤمياً (FOR UPDATE) بتعقيد O(1) لمنع إخلاء الطرف وصرف الضمان مرتين بالتوازي.
      await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId}::uuid FOR UPDATE`;
      const booking = await tx.booking.findUniqueOrThrow({
        where: { id: bookingId },
        include: {
          guest: true,
          property: { include: { host: true } },
          dispute: true,
          depositClaim: true,
        },
      });
      await this.lockUsersInOrder(tx, [booking.guestId, booking.property.hostId]);

      if (
        booking.depositHoldStatus === DepositHoldStatus.FROZEN_FOR_DISPUTE ||
        booking.rentEscrowStatus === RentEscrowStatus.FROZEN_FOR_DISPUTE ||
        (booking.dispute &&
          (booking.dispute.status === DisputeStatus.OPEN ||
            booking.dispute.status === DisputeStatus.UNDER_REVIEW)) ||
        (booking.depositClaim &&
          booking.depositClaim.status === DepositClaimStatus.PENDING_REVIEW)
      ) {
        throw AppDomainException.conflict({
          errorCode: 'ESCROW_FROZEN_ACTIVE_DISPUTE_OR_CLAIM',
          messageAr:
            'الضمان والتأمين مجمدان حالياً بسبب وجود نزاع أو مطالبة أضرار مفتوحة لحين فصل الإدارة العليا',
          messageEn:
            'Escrow and deposit are frozen due to an open dispute or pending damage claim',
          moduleName: 'bookings',
          useCaseName: 'verifyCheckoutClearanceTransaction',
        });
      }

      // [خطوة 2] ترقية الحجز ذرياً إلى COMPLETED وتحرير الضمان والوديعة بشرط بقائه في حالة تسمح بالمغادرة وعدم وجود تجميد.
      const isRentAlreadyReleased =
        booking.rentEscrowStatus === RentEscrowStatus.RELEASED_TO_HOST;
      const claimed = await tx.booking.updateMany({
        where: {
          id: booking.id,
          status: {
            in: [
              BookingStatus.CHECKED_IN,
              BookingStatus.CHECKOUT_PENDING_INSPECTION,
            ],
          },
          depositHoldStatus: DepositHoldStatus.AUTHORIZED_HOLD,
          rentEscrowStatus: {
            in: [
              RentEscrowStatus.CAPTURED_IN_ESCROW,
              RentEscrowStatus.RELEASED_TO_HOST,
            ],
          },
        },
        data: {
          status: BookingStatus.COMPLETED,
          rentEscrowStatus: RentEscrowStatus.RELEASED_TO_HOST,
          depositHoldStatus: DepositHoldStatus.AUTO_RELEASED,
          actualCheckOutAt: booking.actualCheckOutAt ?? new Date(),
          inspectionExpiresAt: null,
        },
      });
      if (claimed.count === 0) {
        throw AppDomainException.conflict({
          errorCode: 'CHECKOUT_ALREADY_COMPLETED_OR_INVALID',
          messageAr: 'تم إنهاء هذا الحجز مسبقاً أو أنه في حالة لا تسمح بإخلاء الطرف',
          messageEn: `Cannot complete checkout from state ${booking.status}`,
          moduleName: 'bookings',
          useCaseName: 'verifyCheckoutClearanceTransaction',
        });
      }

      const freshGuestForClearance = await tx.user.findUniqueOrThrow({
        where: { id: booking.guestId },
      });
      const freshHostForClearance = await tx.user.findUniqueOrThrow({
        where: { id: booking.property.hostId },
      });

      // [خطوة 3] حساب صافي المبالغ المحجوزة وفق مبدأ حفظ الأموال (Conservation of Money) قبل ترحيل القيود.
      const securityDeposit = Number(booking.securityDeposit);
      const totalGuestHold = isRentAlreadyReleased
        ? securityDeposit
        : Number((Number(booking.grossRent) + securityDeposit).toFixed(2));
      const guestEscrowDecrement = Math.min(
        totalGuestHold,
        Math.max(0, Number(freshGuestForClearance.escrowHeldBalance || 0)),
      );

      const updatedGuest = await tx.user.update({
        where: { id: booking.guestId },
        data: {
          availableWalletBalance: { increment: securityDeposit },
          ...(guestEscrowDecrement > 0
            ? { escrowHeldBalance: { decrement: guestEscrowDecrement } }
            : {}),
          trustScore: calculateUpdatedTrustScore(
            freshGuestForClearance.trustScore,
            TRUST_SCORE_DELTAS.COMPLETED_STAY_BONUS,
          ),
        },
      });

      const netHostRent = Number(booking.netHostRent);
      const platformFee = Number(booking.platformFee);

      let updatedHost = freshHostForClearance;
      if (!isRentAlreadyReleased && netHostRent > 0) {
        const currentEscrowHeld = Math.max(
          0,
          Number(freshHostForClearance.escrowHeldBalance || 0),
        );
        const safeEscrowDecrement = Math.min(netHostRent, currentEscrowHeld);

        updatedHost = await tx.user.update({
          where: { id: booking.property.hostId },
          data: {
            availableWalletBalance: { increment: netHostRent },
            ...(safeEscrowDecrement > 0
              ? { escrowHeldBalance: { decrement: safeEscrowDecrement } }
              : {}),
            trustScore: calculateUpdatedTrustScore(
              freshHostForClearance.trustScore,
              TRUST_SCORE_DELTAS.COMPLETED_STAY_BONUS,
            ),
          },
        });

        await tx.ledgerEntry.create({
          data: {
            bookingId: booking.id,
            userId: booking.property.hostId,
            type: LedgerEntryType.RENT_RELEASE_TO_HOST,
            direction: LedgerDirection.CREDIT,
            amountEgp: netHostRent,
            balanceAfterEgp: Number(updatedHost.availableWalletBalance),
            descriptionAr: `تحرير كامل مبلغ الإيجار دفعة واحدة (${netHostRent} ج.م) للمُضيف فور انتهاء مدة الإقامة والمغادرة`,
          },
        });

        if (platformFee > 0) {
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
      } else {
        await tx.user.update({
          where: { id: booking.property.hostId },
          data: {
            trustScore: calculateUpdatedTrustScore(
              freshHostForClearance.trustScore,
              TRUST_SCORE_DELTAS.COMPLETED_STAY_BONUS,
            ),
          },
        });
      }

      await tx.ledgerEntry.create({
        data: {
          bookingId: booking.id,
          userId: booking.guestId,
          type: LedgerEntryType.DEPOSIT_REFUND,
          direction: LedgerDirection.CREDIT,
          amountEgp: securityDeposit,
          balanceAfterEgp: Number(updatedGuest.availableWalletBalance),
          descriptionAr: `رد فوري 100% لمبلغ التأمين (${securityDeposit} ج.م) للضيف على الباب فور مسح QR إخلاء الطرف (بدون انتظار)`,
        },
      });

      await tx.propertyAvailability.updateMany({
        where: { bookingId: booking.id },
        data: {
          status: PropertyAvailabilityStatus.AVAILABLE,
          lockedUntil: null,
          bookingId: null,
        },
      });
      await this.recomputePropertyCapacityInTx(tx, booking.propertyId);

      await tx.notification.createMany({
        data: [
          {
            userId: booking.guestId,
            type: 'CHECKOUT_COMPLETED',
            titleAr: 'تم إتمام المغادرة وإغلاق الإقامة',
            bodyAr: `تم توثيق مغادرة "${booking.property.title}" بنجاح وإتمام تسوية مبلغ التأمين (${securityDeposit.toFixed(0)} ج.م).`,
            actionUrl: `/bookings/${booking.id}/active`,
            bookingId: booking.id,
            propertyId: booking.propertyId,
            isPinned: true,
          },
          {
            userId: booking.property.hostId,
            type: 'CHECKOUT_COMPLETED',
            titleAr: 'تم تحرير مستحقات الإيجار إلى محفظتك',
            bodyAr: `اكتملت إقامة الضيف في "${booking.property.title}" وتم تحرير صافي مستحقاتك (${netHostRent.toFixed(0)} ج.م) إلى محفظتك.`,
            actionUrl: '/wallet',
            bookingId: booking.id,
            propertyId: booking.propertyId,
            isPinned: true,
          },
        ],
      });

      return tx.booking.findUniqueOrThrow({
        where: { id: booking.id },
        include: BOOKING_INCLUDE,
      });
    });
}

  /**
   * معاملة بدء إجراءات الخروج الأحادي: ضبط حالة الحجز كـ CHECKOUT_PENDING_INSPECTION وتحديد تاريخ انتهاء مهلة التفتيش (120 دقيقة).
   * @param bookingId معرف الحجز.
   * @param inspectionExpiresAt موعد انتهاء نافذة التفتيش.
   * @returns سجل الحجز المحدث.
   */
  async initiateUnilateralCheckoutTransaction(
    bookingId: string,
    inspectionExpiresAt: Date,
  ): Promise<BookingWithRelations> {
    return this.prisma.$transaction(async (tx) => {
          const claimed = await tx.booking.updateMany({
            where: {
              id: bookingId,
              status: BookingStatus.CHECKED_IN,
            },
            data: {
              status: BookingStatus.CHECKOUT_PENDING_INSPECTION,
              actualCheckOutAt: new Date(),
              inspectionExpiresAt,
            },
          });
          if (claimed.count === 0) {
            throw AppDomainException.conflict({
              errorCode: 'INVALID_BOOKING_STATE_FOR_UNILATERAL_CHECKOUT',
              messageAr: 'لا يمكن بدء الخروج الأحادي إلا أثناء الإقامة الفعلية (CHECKED_IN)',
              messageEn: 'Unilateral checkout requires booking status CHECKED_IN',
              moduleName: 'bookings',
              useCaseName: 'initiateUnilateralCheckoutTransaction',
            });
          }

          const updated = await tx.booking.findUniqueOrThrow({
            where: { id: bookingId },
            include: BOOKING_INCLUDE,
          });

          await tx.notification.createMany({
            data: [
              {
                userId: updated.property.hostId,
                type: 'UNILATERAL_CHECKOUT',
                titleAr: 'تم بدء إجراءات الخروج وفترة الفحص (120 دقيقة)',
                bodyAr: `سجّل الضيف مغادرة "${updated.property.title}" رسمياً. لديك 120 دقيقة لفحص الوحدة قبل التحرير التلقائي للمستحقات ورد التأمين.`,
                actionUrl: `/bookings/${updated.id}/active`,
                bookingId: updated.id,
                propertyId: updated.propertyId,
                isPinned: true,
              },
              {
                userId: updated.guestId,
                type: 'CHECKOUT_COMPLETED',
                titleAr: 'تم توثيق مغادرتك وبدء مهلة الفحص',
                bodyAr: `تم تسجيل مغادرتك من "${updated.property.title}". سيُرد مبلغ التأمين تلقائياً بعد انتهاء مهلة الفحص المحددة (120 دقيقة) ما لم يُفتح بلاغ أضرار.`,
                actionUrl: `/bookings/${updated.id}/active`,
                bookingId: updated.id,
                propertyId: updated.propertyId,
                isPinned: false,
              },
            ],
          });

          return updated;
        });
  }

  /**
   * معاملة إلغاء وفض تعاقد الحجز القائمة على تحديد الطرف المخطئ، وتوزيع القيود المحاسبية في دفتر الأستاذ، وتحديث نقاط الثقة لكلا الطرفين.
   * @param params معلمات سيناريو الإلغاء والطرف الفاعل والأدلة.
   * @returns سجل الحجز بعد التسوية المالية وحالة CANCELLED.
   */
  async executeFaultBasedAbortTransaction(
    params: ExecuteFaultBasedAbortParams,
  ): Promise<BookingWithRelations> {
    return this.prisma.$transaction(async (tx) => {
      // [خطوة 1] قفل صف الحجز والمستخدمين تشاؤمياً (FOR UPDATE) لمنع تنفيذ إلغاء مزدوج أو تضارب تسوية مالية.
      await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${params.bookingId}::uuid FOR UPDATE`;
      const rawBooking = await tx.booking.findUniqueOrThrow({
        where: { id: params.bookingId },
        include: { property: { include: { host: true } }, guest: true },
      });
      await this.lockUsersInOrder(tx, [
        rawBooking.guestId,
        rawBooking.property.hostId,
      ]);
      const booking = await tx.booking.findUniqueOrThrow({
        where: { id: params.bookingId },
        include: { property: { include: { host: true } }, guest: true },
      });

      // [خطوة 2] التحقق من آلة الحالات ومنع إلغاء الحجوزات المنتهية أو المتنازع عليها/قيد التفتيش (Idempotency & Dispute Guard).
      if (
        booking.status === BookingStatus.CANCELLED ||
        booking.status === BookingStatus.COMPLETED ||
        booking.status === BookingStatus.EXPIRED ||
        booking.status === BookingStatus.DISPUTED ||
        booking.status === BookingStatus.CHECKOUT_PENDING_INSPECTION
      ) {
        throw AppDomainException.conflict({
          errorCode: 'BOOKING_ALREADY_TERMINATED',
          messageAr:
            booking.status === BookingStatus.DISPUTED ||
            booking.status === BookingStatus.CHECKOUT_PENDING_INSPECTION
              ? 'هذا الحجز قيد التفتيش أو النزاع المالي حالياً ولا يمكن إلغاؤه مباشرة؛ يُحسم عبر التحكيم أو انتهاء الفحص'
              : 'تم إنهاء هذا الحجز أو إلغاؤه مسبقاً ولا يمكن إعادة تنفيذه',
          messageEn: `Booking is in state ${booking.status} and cannot be aborted`,
          moduleName: 'bookings',
          useCaseName: 'executeFaultBasedAbortTransaction',
        });
      }
      if (
        params.scenario === AbortReasonScenario.BEFORE_APPROVAL &&
        (booking.status !== BookingStatus.AWAITING_HOST_APPROVAL ||
          booking.rentEscrowStatus === RentEscrowStatus.RELEASED_TO_HOST)
      ) {
        throw AppDomainException.conflict({
          errorCode: 'INVALID_BOOKING_STATE_FOR_ABORT',
          messageAr: 'لا يمكن تنفيذ إلغاء ما قبل الموافقة بعد تأكيد الحجز أو تحرير الإيجار',
          messageEn: 'Cannot execute BEFORE_APPROVAL abort in current booking/escrow state',
          moduleName: 'bookings',
          useCaseName: 'executeFaultBasedAbortTransaction',
        });
      }

      // [خطوة 3] تهيئة ثوابت المبالغ ودوال تحرير التوافر وإعادة حساب سعة الغرف قبل تطبيق جزاء السيناريو.
      const grossRent = Number(booking.grossRent);
      const netHostRent = Number(booking.netHostRent);
      const platformFee = Number(booking.platformFee);
      const securityDeposit = Number(booking.securityDeposit);
      const nightlyPrice = Number(booking.nightlyPriceSnapshot);
      const hostId = booking.property.hostId;
      const guestId = booking.guestId;

      const releaseAvailabilities = async () => {
        await tx.propertyAvailability.updateMany({
          where: { bookingId: booking.id },
          data: {
            status: PropertyAvailabilityStatus.AVAILABLE,
            lockedUntil: null,
            bookingId: null,
          },
        });
      };

      const restoreCapacity = async () => {
        await this.recomputePropertyCapacityInTx(tx, booking.propertyId);
      };

      const releaseHostEscrowHoldIfConfirmed = async () => {
        if (
          (booking.status === BookingStatus.CONFIRMED ||
            booking.status === BookingStatus.CHECKED_IN ||
            booking.status === BookingStatus.DISPUTED) &&
          booking.rentEscrowStatus === RentEscrowStatus.CAPTURED_IN_ESCROW &&
          netHostRent > 0
        ) {
          const currentHost = await tx.user.findUnique({ where: { id: hostId } });
          const decrementAmount = Math.min(
            netHostRent,
            Math.max(0, Number(currentHost?.escrowHeldBalance || 0)),
          );
          if (decrementAmount > 0) {
            await tx.user.update({
              where: { id: hostId },
              data: { escrowHeldBalance: { decrement: decrementAmount } },
            });
          }
        }
      };

      switch (params.scenario) {
        case AbortReasonScenario.BEFORE_APPROVAL: {
          await releaseAvailabilities();
          await releaseHostEscrowHoldIfConfirmed();
          const totalRefund = Number(
            (grossRent + securityDeposit).toFixed(2),
          );
          const guestEscrowDec = Math.min(
            Number(booking.guest.escrowHeldBalance || 0),
            totalRefund,
          );
          const updatedGuest = await tx.user.update({
            where: { id: guestId },
            data: {
              availableWalletBalance: { increment: totalRefund },
              ...(guestEscrowDec > 0
                ? { escrowHeldBalance: { decrement: guestEscrowDec } }
                : {}),
            },
          });
          await tx.ledgerEntry.create({
            data: {
              bookingId: booking.id,
              userId: guestId,
              type: LedgerEntryType.HOLD_VOID,
              direction: LedgerDirection.CREDIT,
              amountEgp: totalRefund,
              balanceAfterEgp: Number(updatedGuest.availableWalletBalance),
              descriptionAr:
                'إلغاء قبل موافقة المُضيف: فك التفويض البنكي 100% بدون أي غرامات',
            },
          });
          await tx.booking.update({
            where: { id: booking.id },
            data: {
              status: BookingStatus.CANCELLED,
              rentEscrowStatus: RentEscrowStatus.REFUNDED_TO_GUEST,
              depositHoldStatus: DepositHoldStatus.AUTO_RELEASED,
              abortReasonCode: params.scenario,
              abortNotes: params.notes,
            },
          });
          await restoreCapacity();
          break;
        }

        case AbortReasonScenario.HOST_DEFAULT: {
          await releaseAvailabilities();
          await releaseHostEscrowHoldIfConfirmed();
          const hostPenaltyCfg = await tx.platformFinancialConfig.findUnique({
            where: { id: 'default' },
          });
          const hostPenaltyPercent = Math.max(
            0,
            Number(hostPenaltyCfg?.hostDefaultPenaltyPercent ?? 15),
          );
          const hostMinPenaltyEgp = Math.max(
            0,
            Number(hostPenaltyCfg?.hostDefaultMinPenaltyEgp ?? 100),
          );
          const penaltyAmount = Number(
            Math.max(
              (grossRent * hostPenaltyPercent) / 100,
              hostMinPenaltyEgp,
            ).toFixed(2),
          );
          const hostAvailable = Math.max(
            0,
            Number(booking.property.host.availableWalletBalance || 0),
          );
          const safePenaltyDebit = Math.min(penaltyAmount, hostAvailable);

          const updatedHost = await tx.user.update({
            where: { id: hostId },
            data: {
              ...(safePenaltyDebit > 0
                ? { availableWalletBalance: { decrement: safePenaltyDebit } }
                : {}),
              trustScore: calculateUpdatedTrustScore(
                booking.property.host.trustScore,
                -0.5,
              ),
            },
          });

          const totalHold = Number(
            (grossRent + securityDeposit).toFixed(2),
          );
          const guestEscrowDec = Math.min(
            Number(booking.guest.escrowHeldBalance || 0),
            totalHold,
          );
          const updatedGuest = await tx.user.update({
            where: { id: guestId },
            data: {
              availableWalletBalance: {
                increment: totalHold + safePenaltyDebit,
              },
              ...(guestEscrowDec > 0
                ? { escrowHeldBalance: { decrement: guestEscrowDec } }
                : {}),
            },
          });

          await tx.property.update({
            where: { id: booking.propertyId },
            data: {
              moderationStatus: 'FLAGGED_HOST_DEFAULT',
              moderationNotes:
                'تم رصد تقاعس/إلغاء من المُضيف بعد التأكيد؛ خاضع للمراجعة الرقابية',
            },
          });

          const balanceAfterRefundOnly = Number(
            (Number(updatedGuest.availableWalletBalance) - safePenaltyDebit).toFixed(2),
          );

          await tx.ledgerEntry.createMany({
            data: [
              {
                bookingId: booking.id,
                userId: guestId,
                type: LedgerEntryType.FULL_REFUND,
                direction: LedgerDirection.CREDIT,
                amountEgp: totalHold,
                balanceAfterEgp: balanceAfterRefundOnly,
                descriptionAr:
                  'استرداد كامل 100% (الإيجار + التأمين) بسبب تقاعس أو إلغاء المُضيف بعد التأكيد',
              },
              {
                bookingId: booking.id,
                userId: hostId,
                type: LedgerEntryType.HOST_PENALTY_DEBIT,
                direction: LedgerDirection.DEBIT,
                amountEgp: safePenaltyDebit,
                balanceAfterEgp: Number(updatedHost.availableWalletBalance),
                descriptionAr: `غرامة تقاعس المُضيف الإلزامية (${safePenaltyDebit} ج.م المحصلة من الرصيد المتاح) وخصم -0.50 من مؤشر الثقة`,
              },
              {
                bookingId: booking.id,
                userId: guestId,
                type: LedgerEntryType.GUEST_COMPENSATION_CREDIT,
                direction: LedgerDirection.CREDIT,
                amountEgp: safePenaltyDebit,
                balanceAfterEgp: Number(updatedGuest.availableWalletBalance),
                descriptionAr: `تعويض فوري للضيف (${safePenaltyDebit} ج.م) عن إلغاء المُضيف للحجز المؤكد`,
              },
            ],
          });

          await tx.booking.update({
            where: { id: booking.id },
            data: {
              status: BookingStatus.CANCELLED,
              rentEscrowStatus: RentEscrowStatus.REFUNDED_TO_GUEST,
              depositHoldStatus: DepositHoldStatus.AUTO_RELEASED,
              abortReasonCode: params.scenario,
              abortNotes: params.notes,
            },
          });
          await restoreCapacity();
          break;
        }

        case AbortReasonScenario.GUEST_EARLY_CANCEL: {
          await releaseAvailabilities();
          await releaseHostEscrowHoldIfConfirmed();
          const totalHold = Number(
            (grossRent + securityDeposit).toFixed(2),
          );
          const guestEscrowDec = Math.min(
            Number(booking.guest.escrowHeldBalance || 0),
            totalHold,
          );
          const updatedGuest = await tx.user.update({
            where: { id: guestId },
            data: {
              availableWalletBalance: {
                increment: totalHold,
              },
              ...(guestEscrowDec > 0
                ? { escrowHeldBalance: { decrement: guestEscrowDec } }
                : {}),
            },
          });

          await tx.ledgerEntry.create({
            data: {
              bookingId: booking.id,
              userId: guestId,
              type: LedgerEntryType.FULL_REFUND,
              direction: LedgerDirection.CREDIT,
              amountEgp: totalHold,
              balanceAfterEgp: Number(updatedGuest.availableWalletBalance),
              descriptionAr:
                'إلغاء مبكر (> 24 ساعة قبل الوصول): استرداد 100% للضيف وتحرير التواريخ',
            },
          });

          await tx.booking.update({
            where: { id: booking.id },
            data: {
              status: BookingStatus.CANCELLED,
              rentEscrowStatus: RentEscrowStatus.REFUNDED_TO_GUEST,
              depositHoldStatus: DepositHoldStatus.AUTO_RELEASED,
              abortReasonCode: params.scenario,
              abortNotes: params.notes,
            },
          });
          await restoreCapacity();
          break;
        }

        case AbortReasonScenario.GUEST_LATE_CANCEL_OR_NO_SHOW: {
          await releaseAvailabilities();
          await releaseHostEscrowHoldIfConfirmed();
          const hostCompensation = Number(nightlyPrice.toFixed(2));
          const guestPenaltyTotal = Number(
            (nightlyPrice + platformFee).toFixed(2),
          );
          const totalHold = Number(
            (grossRent + securityDeposit).toFixed(2),
          );
          const remainingRentRefund = Math.max(
            0,
            Number((grossRent - guestPenaltyTotal).toFixed(2)),
          );
          const totalGuestRefund = Number(
            (remainingRentRefund + securityDeposit).toFixed(2),
          );
          const guestEscrowDec = Math.min(
            Number(booking.guest.escrowHeldBalance || 0),
            totalHold,
          );

          const updatedHost = await tx.user.update({
            where: { id: hostId },
            data: {
              availableWalletBalance: { increment: hostCompensation },
            },
          });

          const updatedGuest = await tx.user.update({
            where: { id: guestId },
            data: {
              availableWalletBalance: { increment: totalGuestRefund },
              ...(guestEscrowDec > 0
                ? { escrowHeldBalance: { decrement: guestEscrowDec } }
                : {}),
            },
          });

          await tx.ledgerEntry.createMany({
            data: [
              {
                bookingId: booking.id,
                userId: hostId,
                type: LedgerEntryType.GUEST_CANCELLATION_PENALTY,
                direction: LedgerDirection.CREDIT,
                amountEgp: hostCompensation,
                balanceAfterEgp: Number(updatedHost.availableWalletBalance),
                descriptionAr: `تعويض قيمة الليلة الأولى (${hostCompensation} ج.م) للمُضيف بسبب إلغاء الضيف المتأخر (< 24 ساعة / على الباب)`,
              },
              {
                bookingId: booking.id,
                userId: guestId,
                type: LedgerEntryType.FULL_REFUND,
                direction: LedgerDirection.CREDIT,
                amountEgp: totalGuestRefund,
                balanceAfterEgp: Number(updatedGuest.availableWalletBalance),
                descriptionAr: `رد باقي الليالي + 100% من مبلغ التأمين (${totalGuestRefund} ج.م) للضيف بعد خصم الليلة الأولى`,
              },
            ],
          });

          await tx.booking.update({
            where: { id: booking.id },
            data: {
              status: BookingStatus.CANCELLED,
              rentEscrowStatus: RentEscrowStatus.REFUNDED_TO_GUEST,
              depositHoldStatus: DepositHoldStatus.AUTO_RELEASED,
              abortReasonCode: params.scenario,
              abortNotes: params.notes,
            },
          });
          await restoreCapacity();
          break;
        }

        case AbortReasonScenario.PROPERTY_DEFECT_AT_DOOR: {
          // تجميد الإيجار والتأمين بالضمان دون تحرير أو خصم مبكر لحين حكم الإدارة العليا
          await tx.dispute.upsert({
            where: { bookingId: booking.id },
            update: {
              reasonCode: AbortReasonScenario.PROPERTY_DEFECT_AT_DOOR,
              description:
                params.notes ||
                'الضيف رفض الاستلام على الباب لمخالفة الوحدة للمواصفات المعلنة',
              claimedAmount: grossRent + securityDeposit,
              evidenceImageUrls: (params.evidenceImageUrls ||
                []) as Prisma.InputJsonValue,
              status: DisputeStatus.OPEN,
            },
            create: {
              bookingId: booking.id,
              initiatorId: params.actorId,
              reasonCode: AbortReasonScenario.PROPERTY_DEFECT_AT_DOOR,
              description:
                params.notes ||
                'الضيف رفض الاستلام على الباب لمخالفة الوحدة للمواصفات المعلنة',
              claimedAmount: grossRent + securityDeposit,
              evidenceImageUrls: (params.evidenceImageUrls ||
                []) as Prisma.InputJsonValue,
              status: DisputeStatus.OPEN,
            },
          });

          await tx.booking.update({
            where: { id: booking.id },
            data: {
              status: BookingStatus.DISPUTED,
              rentEscrowStatus: RentEscrowStatus.FROZEN_FOR_DISPUTE,
              depositHoldStatus: DepositHoldStatus.FROZEN_FOR_DISPUTE,
              abortReasonCode: params.scenario,
              abortNotes: params.notes,
            },
          });
          break;
        }

        case AbortReasonScenario.MID_STAY_HOST_UTILITY_FAILURE: {
          // انقطاع المرافق أثناء الإقامة يخضع لتحكيم إداري وأدلة مصورة مع تجميد كامل للضمان والتأمين
          await tx.dispute.upsert({
            where: { bookingId: booking.id },
            update: {
              reasonCode: AbortReasonScenario.MID_STAY_HOST_UTILITY_FAILURE,
              description:
                params.notes ||
                'أبلغ المستأجر عن انقطاع مرافق أساسية أثناء الإقامة مع إرفاق الأدلة',
              claimedAmount: grossRent + securityDeposit,
              evidenceImageUrls: (params.evidenceImageUrls ||
                []) as Prisma.InputJsonValue,
              status: DisputeStatus.OPEN,
            },
            create: {
              bookingId: booking.id,
              initiatorId: params.actorId,
              reasonCode: AbortReasonScenario.MID_STAY_HOST_UTILITY_FAILURE,
              description:
                params.notes ||
                'أبلغ المستأجر عن انقطاع مرافق أساسية أثناء الإقامة مع إرفاق الأدلة',
              claimedAmount: grossRent + securityDeposit,
              evidenceImageUrls: (params.evidenceImageUrls ||
                []) as Prisma.InputJsonValue,
              status: DisputeStatus.OPEN,
            },
          });

          await tx.booking.update({
            where: { id: booking.id },
            data: {
              status: BookingStatus.DISPUTED,
              rentEscrowStatus: RentEscrowStatus.FROZEN_FOR_DISPUTE,
              depositHoldStatus: DepositHoldStatus.FROZEN_FOR_DISPUTE,
              abortReasonCode: params.scenario,
              abortNotes: params.notes,
            },
          });
          break;
        }

        case AbortReasonScenario.MID_STAY_GUEST_PERSONAL: {
          await releaseAvailabilities();
          // احتساب الليالي الفعلية من ساعة الخادم فقط (لا يُعتد بمدخلات العميل لمنع استغلال المضيف)
          const serverStayed = booking.actualCheckInAt
            ? Math.min(
                booking.nightsCount,
                Math.max(
                  1,
                  Math.ceil(
                    (Date.now() - new Date(booking.actualCheckInAt).getTime()) /
                      (1000 * 60 * 60 * 24),
                  ),
                ),
              )
            : 1;
          const chargeableNights = Math.min(
            booking.nightsCount,
            serverStayed + 1,
          );
          const unusedNights = Math.max(
            0,
            booking.nightsCount - chargeableNights,
          );
          const isRentStillInEscrow =
            booking.rentEscrowStatus === RentEscrowStatus.CAPTURED_IN_ESCROW;
          const effectiveNightlyRent =
            booking.nightsCount > 0
              ? Number((grossRent / booking.nightsCount).toFixed(2))
              : nightlyPrice;
          const unusedRentRefund = isRentStillInEscrow
            ? Math.min(
                grossRent,
                Number((unusedNights * effectiveNightlyRent).toFixed(2)),
              )
            : 0;

          // إبقاء مبلغ التأمين محتجزاً لحين انقضاء نافذة الفحص الإلزامية (120 دقيقة) أو تقديم مطالبة تلفيات
          const rentEscrowReleaseDec = isRentStillInEscrow ? grossRent : 0;
          const guestEscrowDec = Math.min(
            Number(booking.guest.escrowHeldBalance || 0),
            rentEscrowReleaseDec,
          );

          const updatedGuest = await tx.user.update({
            where: { id: guestId },
            data: {
              ...(unusedRentRefund > 0
                ? { availableWalletBalance: { increment: unusedRentRefund } }
                : {}),
              ...(guestEscrowDec > 0
                ? { escrowHeldBalance: { decrement: guestEscrowDec } }
                : {}),
            },
          });

          if (unusedRentRefund > 0) {
            await tx.ledgerEntry.create({
              data: {
                bookingId: booking.id,
                userId: guestId,
                type: LedgerEntryType.PRO_RATA_SETTLEMENT,
                direction: LedgerDirection.CREDIT,
                amountEgp: unusedRentRefund,
                balanceAfterEgp: Number(updatedGuest.availableWalletBalance),
                descriptionAr: `تسوية الخروج المبكر: استرداد الليالي غير المستخدمة (${unusedNights}) = ${unusedRentRefund} ج.م، مع إبقاء التأمين محجوزاً لفحص الـ 120 دقيقة`,
              },
            });
          }

          const hostEarnedRent = Math.min(
            netHostRent,
            Number(
              (
                (netHostRent * chargeableNights) /
                Math.max(1, booking.nightsCount)
              ).toFixed(2),
            ),
          );
          const earnedCommission = Math.max(
            0,
            Number(
              (grossRent - unusedRentRefund - hostEarnedRent).toFixed(2),
            ),
          );
          if (isRentStillInEscrow) {
            const hostEscrowDec = Math.min(
              netHostRent,
              Math.max(0, Number(booking.property.host.escrowHeldBalance || 0)),
            );
            const updatedHost = await tx.user.update({
              where: { id: hostId },
              data: {
                ...(hostEarnedRent > 0
                  ? { availableWalletBalance: { increment: hostEarnedRent } }
                  : {}),
                ...(hostEscrowDec > 0
                  ? { escrowHeldBalance: { decrement: hostEscrowDec } }
                  : {}),
              },
            });
            if (hostEarnedRent > 0) {
              await tx.ledgerEntry.create({
                data: {
                  bookingId: booking.id,
                  userId: hostId,
                  type: LedgerEntryType.RENT_RELEASE_TO_HOST,
                  direction: LedgerDirection.CREDIT,
                  amountEgp: hostEarnedRent,
                  balanceAfterEgp: Number(updatedHost.availableWalletBalance),
                  descriptionAr: `صرف مستحقات الليالي الفعلية (${chargeableNights}) بعد المغادرة المبكرة (${hostEarnedRent} ج.م)`,
                },
              });
            }
            if (earnedCommission > 0) {
              await tx.ledgerEntry.create({
                data: {
                  bookingId: booking.id,
                  userId: guestId,
                  type: LedgerEntryType.PLATFORM_COMMISSION,
                  direction: LedgerDirection.DEBIT,
                  amountEgp: earnedCommission,
                  balanceAfterEgp: Number(updatedGuest.availableWalletBalance),
                  metadataJson: {
                    settledFromEscrow: true,
                    hostId,
                  } as Prisma.InputJsonValue,
                  descriptionAr: `عمولة حماية المنصة لليالي المحسوبة (${earnedCommission} ج.م)`,
                },
              });
            }
          }

          const earlyCfg = await tx.platformFinancialConfig.findUnique({
            where: { id: 'default' },
          });
          const inspectionMins = Math.max(
            5,
            Number(earlyCfg?.inspectionWindowMinutes ?? 120),
          );
          const nowEarly = new Date();
          const inspectionExpiresEarly = new Date(
            nowEarly.getTime() + inspectionMins * 60 * 1000,
          );
          await tx.booking.update({
            where: { id: booking.id },
            data: {
              status: BookingStatus.CHECKOUT_PENDING_INSPECTION,
              isEarlyCheckout: true,
              actualCheckOutAt: nowEarly,
              inspectionExpiresAt: inspectionExpiresEarly,
              rentEscrowStatus: RentEscrowStatus.RELEASED_TO_HOST,
              depositHoldStatus: DepositHoldStatus.AUTHORIZED_HOLD,
              abortReasonCode: params.scenario,
              abortNotes: params.notes,
            },
          });
          await restoreCapacity();
          break;
        }
      }

      return tx.booking.findUniqueOrThrow({
        where: { id: booking.id },
        include: BOOKING_INCLUDE,
      });
    });
  }

  /**
   * معاملة تسجيل مطالبة الأضرار عند المغادرة: تجميد مبلغ التأمين في الإسكرو، إنشاء سجل نزاع (DISPUTED)، وحفظ صور الأدلة.
   * @param params معلمات المطالبة والمبلغ وصور الأدلة الحية.
   * @returns سجل الحجز بحالة النزاع المفتوح.
   */
  async fileCheckoutDamageClaimTransaction(
    params: FileCheckoutDamageClaimParams,
  ): Promise<BookingWithRelations> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${params.bookingId}::uuid FOR UPDATE`;
      const booking = await tx.booking.findUniqueOrThrow({
        where: { id: params.bookingId },
        include: { property: true },
      });
      if (
        (booking.status !== BookingStatus.CHECKED_IN &&
          booking.status !== BookingStatus.CHECKOUT_PENDING_INSPECTION) ||
        booking.depositHoldStatus === DepositHoldStatus.FROZEN_FOR_DISPUTE ||
        booking.depositHoldStatus === DepositHoldStatus.AUTO_RELEASED ||
        booking.depositHoldStatus === DepositHoldStatus.CAPTURED_FOR_DAMAGES ||
        booking.depositHoldStatus === DepositHoldStatus.PARTIALLY_DEDUCTED
      ) {
        throw AppDomainException.conflict({
          errorCode: 'DEPOSIT_CLAIM_ALREADY_EXISTS_OR_SETTLED',
          messageAr: 'تم تسوية التأمين أو فتح نزاع مسبقاً على هذا الحجز',
          messageEn: 'Deposit is already frozen, settled, or booking state is invalid for damage claim',
          moduleName: 'bookings',
          useCaseName: 'fileCheckoutDamageClaimTransaction',
        });
      }

      await tx.depositClaim.upsert({
        where: { bookingId: params.bookingId },
        update: {
          claimedAmountEgp: params.claimedAmount,
          description: params.description,
          evidencePhotos: params.evidenceImageUrls as Prisma.InputJsonValue,
          status: DepositClaimStatus.PENDING_REVIEW,
        },
        create: {
          bookingId: params.bookingId,
          hostId: booking.property.hostId,
          guestId: booking.guestId,
          claimedAmountEgp: params.claimedAmount,
          description: params.description,
          evidencePhotos: params.evidenceImageUrls as Prisma.InputJsonValue,
          status: DepositClaimStatus.PENDING_REVIEW,
        },
      });

      await tx.dispute.upsert({
        where: { bookingId: params.bookingId },
        update: {
          reasonCode: 'CHECKOUT_DAMAGE_CLAIM',
          description: params.description,
          claimedAmount: params.claimedAmount,
          evidenceImageUrls:
            params.evidenceImageUrls as Prisma.InputJsonValue,
          status: DisputeStatus.OPEN,
        },
        create: {
          bookingId: params.bookingId,
          initiatorId: params.hostId,
          reasonCode: 'CHECKOUT_DAMAGE_CLAIM',
          description: params.description,
          claimedAmount: params.claimedAmount,
          evidenceImageUrls:
            params.evidenceImageUrls as Prisma.InputJsonValue,
          status: DisputeStatus.OPEN,
        },
      });

      await tx.booking.update({
        where: { id: params.bookingId },
        data: {
          status: BookingStatus.DISPUTED,
          depositHoldStatus: DepositHoldStatus.FROZEN_FOR_DISPUTE,
          abortReasonCode: 'CHECKOUT_DAMAGE_CLAIM',
          abortNotes: params.description,
        },
      });

      return tx.booking.findUniqueOrThrow({
        where: { id: params.bookingId },
        include: BOOKING_INCLUDE,
      });
    });
}

  /**
   * معاملة تمديد مدة إقامة الحجز بعدد ليالٍ إضافية، وتحديث تاريخ المغادرة وسجل التوفر وإضافة قيود محاسبية إضافية في دفتر الأستاذ.
   * @param params معلمات الحجز والليالي الإضافية.
   * @returns سجل الحجز المحدث بعد التمديد.
   */
  async extendBookingStayTransaction(
    params: ExtendBookingStayParams,
  ): Promise<BookingWithRelations> {
    const extraNights = Math.max(1, Math.min(30, Math.floor(params.additionalNights || 1)));
    return this.prisma.$transaction(async (tx) => {
      // الحفاظ على ترتيب الأقفال الثابت (properties ثم bookings ثم users) لمنع Deadlock
      const meta = await tx.booking.findUniqueOrThrow({
        where: { id: params.bookingId },
        select: { id: true, propertyId: true, guestId: true, property: { select: { hostId: true } } },
      });
      await tx.$queryRaw`SELECT id FROM properties WHERE id = ${meta.propertyId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${params.bookingId}::uuid FOR UPDATE`;
      await this.lockUsersInOrder(tx, [meta.guestId, meta.property.hostId]);
      const booking = await tx.booking.findUniqueOrThrow({
        where: { id: params.bookingId },
        include: { property: { include: { host: true } }, guest: true },
      });

      if (
        booking.status !== BookingStatus.AWAITING_HOST_APPROVAL &&
        booking.status !== BookingStatus.CONFIRMED &&
        booking.status !== BookingStatus.CHECKED_IN
      ) {
        throw new AppDomainException({
          statusCode: HttpStatus.BAD_REQUEST,
          errorCode: 'INVALID_BOOKING_STATE_FOR_EXTENSION',
          messageAr: 'لا يمكن تمديد إقامة حجز منتهٍ أو ملغى أو قيد التفتيش/النزاع',
          messageEn: `Cannot extend booking in state ${booking.status}`,
          moduleName: 'bookings',
          useCaseName: 'extendBookingStayTransaction',
        });
      }
      if (booking.rentEscrowStatus === RentEscrowStatus.RELEASED_TO_HOST) {
        throw AppDomainException.conflict({
          errorCode: 'BOOKING_ESCROW_ALREADY_RELEASED',
          messageAr: 'تمت تسوية الإيجار المالي لهذا الحجز بالفعل؛ يرجى إنشاء حجز جديد',
          messageEn: 'Cannot extend booking whose rent escrow was already released',
          moduleName: 'bookings',
          useCaseName: 'extendBookingStayTransaction',
        });
      }
      if (booking.checkOutDate <= getStartOfTodayUtc()) {
        throw AppDomainException.conflict({
          errorCode: 'BOOKING_STAY_ALREADY_ENDED',
          messageAr: 'انتهى تاريخ المغادرة لهذا الحجز ولا يمكن تمديده',
          messageEn: 'Cannot extend a booking whose checkout date has already passed',
          moduleName: 'bookings',
          useCaseName: 'extendBookingStayTransaction',
        });
      }
      if (booking.nightsCount + extraNights > 365) {
        throw AppDomainException.badRequest({
          errorCode: 'MAX_STAY_DURATION_EXCEEDED',
          messageAr: 'لا يمكن أن يتجاوز إجمالي مدة الإقامة بعد التمديد 365 ليلة',
          messageEn: 'Total stay duration after extension cannot exceed 365 nights',
          moduleName: 'bookings',
          useCaseName: 'extendBookingStayTransaction',
        });
      }

      const oldCheckOut = new Date(booking.checkOutDate);
      const newCheckOut = new Date(oldCheckOut);
      newCheckOut.setUTCDate(newCheckOut.getUTCDate() + extraNights);

      const extensionDates: Date[] = [];
      for (let i = 0; i < extraNights; i++) {
        const d = new Date(oldCheckOut);
        d.setUTCDate(d.getUTCDate() + i);
        extensionDates.push(d);
      }

      // Guard against date collisions with host blocks (bookingId IS NULL) or other bookings
      const conflictingSlots = await tx.propertyAvailability.findMany({
        where: {
          propertyId: booking.propertyId,
          date: { in: extensionDates },
          OR: [{ bookingId: null }, { bookingId: { not: booking.id } }],
          status: {
            in: [
              PropertyAvailabilityStatus.BOOKED,
              PropertyAvailabilityStatus.BLOCKED_BY_HOST,
            ],
          },
        },
      });
      if (conflictingSlots.length > 0) {
        throw new BookingDatesLockedException('extendBookingStayTransaction');
      }

      const totalRooms = Math.max(1, Number((booking.property as any).totalRooms ?? 1));
      const roomsBooked = Math.max(1, Number((booking as any).roomsBooked ?? 1));
      const overlappingAccepted = await tx.booking.findMany({
        where: {
          propertyId: booking.propertyId,
          id: { not: booking.id },
          status: {
            in: [
              BookingStatus.CONFIRMED,
              BookingStatus.CHECKED_IN,
              BookingStatus.CHECKOUT_PENDING_INSPECTION,
            ],
          },
          AND: [
            { checkInDate: { lt: newCheckOut } },
            { checkOutDate: { gt: oldCheckOut } },
          ],
        },
        select: { roomsBooked: true },
      });
      const occupiedInExtension = overlappingAccepted.reduce(
        (sum, b) => sum + Math.max(1, Number((b as any).roomsBooked ?? 1)),
        0,
      );
      if (occupiedInExtension + roomsBooked > totalRooms) {
        throw new BookingDatesLockedException('extendBookingStayTransaction');
      }

      const newNightsCount = booking.nightsCount + extraNights;
      const nightlyPrice = Number(booking.nightlyPriceSnapshot);
      const oldGrossRent = Number(booking.grossRent);
      const oldNetHostRent = Number(booking.netHostRent);

      const addedNetHostRent = Number((nightlyPrice * extraNights).toFixed(2));
      const finConfig =
        booking.commissionRateSnapshot === null ||
        booking.commissionRateSnapshot === undefined
          ? await tx.platformFinancialConfig.findUnique({
              where: { id: 'default' },
            })
          : null;
      const commType = String(
        booking.commissionTypeSnapshot || finConfig?.commissionType || 'PERCENTAGE',
      ).toUpperCase();
      const commRate = Number(
        booking.commissionRateSnapshot ?? finConfig?.commissionValue ?? 8.0,
      );
      const addedPlatformFee =
        commType === 'FIXED'
          ? 0
          : commType === 'FIXED_PER_NIGHT' || commType === 'DAILY_FIXED'
            ? Number((commRate * extraNights).toFixed(2))
            : Number(((addedNetHostRent * commRate) / 100).toFixed(2));
      const addedGrossRent = Number((addedNetHostRent + addedPlatformFee).toFixed(2));

      const debitedGuest = await tx.user.updateMany({
        where: {
          id: booking.guestId,
          availableWalletBalance: { gte: addedGrossRent },
        },
        data: {
          availableWalletBalance: { decrement: addedGrossRent },
          escrowHeldBalance: { increment: addedGrossRent },
        },
      });
      if (debitedGuest.count === 0) {
        throw new AppDomainException({
          statusCode: HttpStatus.PAYMENT_REQUIRED,
          errorCode: 'INSUFFICIENT_WALLET_BALANCE_FOR_EXTENSION',
          messageAr: `رصيد محفظتك الحالي (${Number(booking.guest.availableWalletBalance || 0)} ج.م) غير كافٍ لتمديد الإقامة بمقدار ${extraNights} ليلة (${addedGrossRent} ج.م).`,
          messageEn: 'Insufficient wallet balance to extend booking stay',
          moduleName: 'bookings',
          useCaseName: 'extendBookingStayTransaction',
        });
      }
      const updatedGuest = await tx.user.findUniqueOrThrow({
        where: { id: booking.guestId },
      });

      const newGrossRent = Number((oldGrossRent + addedGrossRent).toFixed(2));
      const newPlatformFee = Number((Number(booking.platformFee) + addedPlatformFee).toFixed(2));
      const newNetHostRent = Number((oldNetHostRent + addedNetHostRent).toFixed(2));

      const extSlotStatus =
        booking.status === BookingStatus.AWAITING_HOST_APPROVAL
          ? PropertyAvailabilityStatus.PENDING_APPROVAL
          : PropertyAvailabilityStatus.BOOKED;
      if (extensionDates.length > 0 && occupiedInExtension + roomsBooked >= totalRooms) {
        await tx.propertyAvailability.createMany({
          data: extensionDates.map((d) => ({
            propertyId: booking.propertyId,
            date: d,
            status: extSlotStatus,
            bookingId: booking.id,
          })),
          skipDuplicates: true,
        });
        await tx.propertyAvailability.updateMany({
          where: {
            propertyId: booking.propertyId,
            date: { in: extensionDates },
          },
          data: {
            status: extSlotStatus,
            bookingId: booking.id,
          },
        });
      }

      // إيجار ليالي التمديد يبقى دائماً في حساب الضمان لحين المغادرة وإخلاء الطرف
      if (
        booking.status === BookingStatus.CONFIRMED ||
        booking.status === BookingStatus.CHECKED_IN
      ) {
        await tx.user.update({
          where: { id: booking.property.hostId },
          data: {
            escrowHeldBalance: { increment: addedNetHostRent },
          },
        });
      }

      await tx.ledgerEntry.create({
        data: {
          bookingId: booking.id,
          userId: booking.guestId,
          type: LedgerEntryType.PREAUTH_HOLD,
          direction: LedgerDirection.DEBIT,
          amountEgp: addedGrossRent,
          balanceAfterEgp: Number(updatedGuest.availableWalletBalance),
          descriptionAr: `تمديد الإقامة لمدة (${extraNights}) ليلة إضافية — إجمالي الإيجار المضاف (${addedGrossRent} ج.م)`,
        },
      });

      await tx.booking.update({
        where: { id: booking.id },
        data: {
          checkOutDate: newCheckOut,
          nightsCount: newNightsCount,
          grossRent: newGrossRent,
          platformFee: newPlatformFee,
          netHostRent: newNetHostRent,
          ...(booking.status === BookingStatus.CONFIRMED ||
          booking.status === BookingStatus.CHECKED_IN
            ? { rentEscrowStatus: RentEscrowStatus.CAPTURED_IN_ESCROW }
            : {}),
        },
      });
      await tx.digitalContract.updateMany({
        where: { bookingId: booking.id },
        data: { bookingEndDate: newCheckOut },
      });

      return tx.booking.findUniqueOrThrow({
        where: { id: booking.id },
        include: BOOKING_INCLUDE,
      });
    });
  }

  /**
   * جلب سياق التحقق من الكوبون الترويجي (العقار، السياسة المالية، وسجل الكوبون).
   */
  async findCouponValidationContext(
    propertyId: string,
    cleanCode: string,
  ): Promise<CouponValidationContext> {
    const property = await this.prisma.property.findUnique({
          where: { id: propertyId },
        });

    if (!property) {
      return {
        property: null,
        financialConfig: undefined,
        coupon: null,
      };
    }

    const [configRecord, couponRecord] = await Promise.all([
      this.prisma.platformFinancialConfig.findUnique({
            where: { id: 'default' },
          }),
      this.prisma.promoCoupon.findUnique({
            where: { code: cleanCode },
          }),
    ]);

    const financialConfig = configRecord
      ? {
          commissionType: configRecord.commissionType,
          commissionValue: Number(configRecord.commissionValue),
          securityDepositMode: configRecord.securityDepositMode,
          defaultSecurityDepositValue: Number(
            configRecord.defaultSecurityDepositValue,
          ),
          minSecurityDepositEgp: Number(configRecord.minSecurityDepositEgp),
          maxSecurityDepositEgp: Number(configRecord.maxSecurityDepositEgp),
          csrDiscountEnabled: configRecord.csrDiscountEnabled,
          csrCommissionDiscountType: configRecord.csrCommissionDiscountType,
          csrCommissionDiscountValue: Number(
            configRecord.csrCommissionDiscountValue,
          ),
          minPayoutAmountEgp: Number(configRecord.minPayoutAmountEgp),
          maxPayoutAmountEgp: Number(configRecord.maxPayoutAmountEgp),
          hostDefaultPenaltyPercent: Number(
            configRecord.hostDefaultPenaltyPercent,
          ),
          hostDefaultMinPenaltyEgp: Number(
            configRecord.hostDefaultMinPenaltyEgp,
          ),
        }
      : undefined;

    return {
      property: {
        id: property.id,
        nightlyPrice: Number(property.nightlyPrice),
        securityDeposit: Number(property.securityDeposit),
        isCsrSupported: Boolean(property.isCsrSupported),
      },
      financialConfig,
      coupon: couponRecord
        ? {
            code: couponRecord.code,
            discountType: couponRecord.discountType,
            discountValue: Number(couponRecord.discountValue),
            isActive: couponRecord.isActive,
            validFrom: couponRecord.validFrom,
            validUntil: couponRecord.validUntil,
            maxUses: couponRecord.maxUses,
            usedCount: couponRecord.usedCount,
          }
        : null,
    };
  }

  async getPreBookingCheckContext(
    guestId: string,
    propertyId: string,
    cleanCouponCode?: string,
  ) {
    const isUuid = (v?: string) =>
      Boolean(
        v &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            v,
          ),
      );

    const [guest, prop, config, coupon] = await Promise.all([
          isUuid(guestId)
            ? this.prisma.user.findUnique({
                where: { id: guestId },
                select: {
                  id: true,
                  isKycVerified: true,
                  isActive: true,
                  gender: true,
                  userType: true,
                  availableWalletBalance: true,
                },
              })
            : null,
          isUuid(propertyId)
            ? this.prisma.property.findUnique({
                where: { id: propertyId },
                select: {
                  id: true,
                  hostId: true,
                  isActive: true,
                  isApproved: true,
                  moderationStatus: true,
                  allowedGender: true,
                  targetAudience: true,
                  nightlyPrice: true,
                  securityDeposit: true,
                  isCsrSupported: true,
                  maxOccupants: true,
                },
              })
            : null,
          this.prisma.platformFinancialConfig.findUnique({
            where: { id: 'default' },
          }),
          cleanCouponCode
            ? this.prisma.promoCoupon.findFirst({
                where: { code: cleanCouponCode },
              })
            : null,
        ]);

        return {
          cachedGuest: guest
            ? {
                ...guest,
                availableWalletBalance: Number(guest.availableWalletBalance || 0),
              }
            : null,
          cachedProp: prop
            ? {
                ...prop,
                nightlyPrice: Number(prop.nightlyPrice || 0),
                securityDeposit: Number(prop.securityDeposit || 0),
              }
            : null,
          finConfig: config
            ? {
                commissionType: config.commissionType,
                commissionValue: Number(config.commissionValue),
                securityDepositMode: config.securityDepositMode,
                defaultSecurityDepositValue: Number(
                  config.defaultSecurityDepositValue,
                ),
                minSecurityDepositEgp: Number(config.minSecurityDepositEgp),
                maxSecurityDepositEgp: Number(config.maxSecurityDepositEgp),
                csrDiscountEnabled: config.csrDiscountEnabled,
                csrCommissionDiscountType: config.csrCommissionDiscountType,
                csrCommissionDiscountValue: Number(
                  config.csrCommissionDiscountValue,
                ),
                hostApprovalTimeoutMinutes: Number(
                  config.hostApprovalTimeoutMinutes ?? 30,
                ),
                inspectionWindowMinutes: Number(
                  config.inspectionWindowMinutes ?? 120,
                ),
              }
            : DEFAULT_FINANCIAL_CONFIG,
          matchedCoupon: coupon
            ? {
                ...coupon,
                discountValue: Number(coupon.discountValue),
              }
            : null,
        };
  }

  async syncExpiredBookingsAndRestoreCapacity(
    now: Date = new Date(),
  ): Promise<number> {
    const todayUtc = getStartOfTodayUtc(now);
    return this.prisma.$transaction(async (tx) => {
          const expiredAccepted = await tx.booking.findMany({
            where: {
              status: {
                in: [BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN],
              },
              checkOutDate: { lte: todayUtc },
            },
            take: 100,
            select: { id: true, propertyId: true },
          });

          if (expiredAccepted.length === 0) return 0;

          const expiredIds = expiredAccepted.map((b) => b.id);
          const affectedPropertyIds = Array.from(
            new Set(expiredAccepted.map((b) => b.propertyId)),
          );

          // Free availability slots for past-due bookings without prematurely flipping unsettled escrows to COMPLETED
          await tx.propertyAvailability.updateMany({
            where: { bookingId: { in: expiredIds } },
            data: {
              status: PropertyAvailabilityStatus.AVAILABLE,
              lockedUntil: null,
              bookingId: null,
            },
          });

          for (const propertyId of affectedPropertyIds) {
            await this.recomputePropertyCapacityInTx(tx, propertyId, now);
          }

          return affectedPropertyIds.length;
        });
  }
}
