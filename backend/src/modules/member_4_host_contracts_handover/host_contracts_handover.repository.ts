import * as crypto from 'crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AllowedGender, BookingStatus, ContractTemplateStatus, CsrContribution, DepositClaimStatus, DepositHoldStatus, DigitalContract, DisputeStatus, Gender, LedgerDirection, LedgerEntryType, Prisma, PropertyAvailabilityStatus, RentEscrowStatus, UserRole, UserType } from '@prisma/client';
import { AppDomainException } from '../../common/exceptions/app-domain.exception';
import { PrismaService } from '../../infrastructure/prisma/prisma.module';
import { ContractTemplateWithCount, CreateContractVersionParams, CreateInquiryParams, CsrVoucherResult, IContractRepository, IInquiryRepository, InquiryWithUsers, IssueCsrVoucherParams, RecordSecurityChatAlertParams, UpdateContractVersionParams } from './host_contracts_handover.service';
import { DEFAULT_FINANCIAL_CONFIG, DEFAULT_LEGAL_CONTRACT_CLAUSES } from '../../common/constants/platform.constants';
import { EncryptionService, computeAcceptanceSignatureHash, computeCanonicalContractHash } from '../../common/crypto/crypto.module';
import { TRUST_SCORE_DELTAS, calculateUpdatedTrustScore, getStartOfTodayUtc } from '../../common/utils/common.utils';
import { evaluateAudienceLiabilityRequirement, normalizeTargetAudience } from '../member_2_properties_discovery/properties_discovery.service';

// --- Merged from inquiries.repository.ts ---

// --- Merged from prisma-inquiry.repository.ts ---
/**
 * تنفيذ مستودع الاستفسارات بالاعتماد على Prisma ومخزن البيانات الاحتياطي.
 */
@Injectable()
export class PrismaInquiryRepository implements IInquiryRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * استرجاع معرف المضيف المالك للعقار المعني بالاستفسار.
   */
  async findPropertyHostId(propertyId: string): Promise<string | null> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        propertyId,
      );
    if (!isUuid) return null;

    const prop = await this.prisma.property.findUnique({
          where: { id: propertyId },
          select: { hostId: true },
        });
        return prop?.hostId || null;
  }

  /**
   * إنشاء وتخزين رسالة استفسار جديدة مع بيانات المرسل والمستلم.
   */
  async createInquiry(data: CreateInquiryParams): Promise<InquiryWithUsers> {
    const created = await this.prisma.bookingInquiry.create({
          data: {
            propertyId: data.propertyId,
            senderId: data.senderId,
            receiverId: data.receiverId,
            messageText: data.messageText,
            isSanitized: data.isSanitized,
            isFlagged: data.isFlagged,
            flaggedReason: data.flaggedReason || null,
            source: data.source || 'INQUIRY_CHAT',
            ...(data.isFlagged ? { reviewStatus: 'OPEN' } : {}),
          },
          include: {
            sender: true,
            receiver: true,
            property: true,
          },
        });

        if (!data.isFlagged) {
          const titleAr = `رسالة استفسار جديدة من ${created.sender?.fullName || 'مستخدم رحال'} 💬`;
          const bodyAr = data.messageText.slice(0, 140);
          await this.prisma.notification.create({
            data: {
              userId: data.receiverId,
              type: 'NEW_INQUIRY_MESSAGE',
              titleAr,
              bodyAr,
              actionUrl: `/properties/${data.propertyId}`,
              propertyId: data.propertyId,
              isPinned: false,
            },
          });
        }

        return created;
  }

  /**
   * إنشاء تنبيهات فورية للإدارة وسجل تدقيق أمني عند محاولة تسريب بيانات التواصل.
   */
  async recordSecurityChatViolationAlert(
    params: RecordSecurityChatAlertParams,
  ): Promise<void> {
    const violationsSummary =
      params.violations.length > 0
        ? params.violations.join('، ')
        : 'محاولة مشاركة وسيلة تواصل خارجية';

    const [sender, property, admins] = await Promise.all([
          this.prisma.user.findUnique({
            where: { id: params.senderId },
            select: { fullName: true },
          }),
          this.prisma.property.findUnique({
            where: { id: params.propertyId },
            select: { title: true },
          }),
          this.prisma.user.findMany({
            where: { role: UserRole.SUPER_ADMIN, isActive: true },
            select: { id: true },
          }),
        ]);

        const titleAr =
          params.source === 'PUBLIC_COMMENT'
            ? 'تنبيه أمني: محاولة تسريب تواصل في التعليقات 🚨'
            : 'تنبيه أمني: محاولة تواصل خارجي في الشات 🚨';
        const bodyAr = `تم حجب رسالة مخالفة من (${sender?.fullName || 'مستخدم'}) على وحدة "${property?.title || 'عقار رحال'}": ${violationsSummary}`;

        await Promise.all([
          admins.length > 0
            ? this.prisma.notification.createMany({
                data: admins.map((a) => ({
                  userId: a.id,
                  type: 'SECURITY_CHAT_ALERT',
                  titleAr,
                  bodyAr,
                  actionUrl: '/admin/dashboard?tab=flagged_chat',
                  propertyId: params.propertyId,
                  isPinned: true,
                })),
              })
            : Promise.resolve(),
          this.prisma.auditLog.create({
            data: {
              actorId: params.senderId,
              action: 'CHAT_PII_VIOLATION_BLOCKED',
              moduleName: 'inquiries',
              targetId: params.inquiryId,
              metadataJson: {
                propertyId: params.propertyId,
                senderId: params.senderId,
                source: params.source,
                violations: params.violations,
              },
            },
          }),
        ]);
  }

  /**
   * استرجاع رسائل الاستفسار لعقار محدد مرتبة تصاعدياً حسب وقت الإرسال.
   */
  async listByProperty(
    propertyId: string,
    participantUserId?: string,
  ): Promise<InquiryWithUsers[]> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        propertyId,
      );
    if (!isUuid) return [];

    const rows = await this.prisma.bookingInquiry.findMany({
          where: {
            propertyId,
            source: 'INQUIRY_CHAT',
            ...(participantUserId
              ? {
                  OR: [
                    { senderId: participantUserId },
                    { receiverId: participantUserId },
                  ],
                }
              : {}),
          },
          orderBy: { createdAt: 'desc' },
          take: 100,
          include: {
            sender: true,
            receiver: true,
            property: true,
          },
        });
        return rows.reverse();
  }

  /**
   * استرجاع كافة الرسائل الواردة أو الصادرة للمضيف عبر كافة عقاراته مرتبة بالأحدث.
   */
  async listByHost(hostId: string): Promise<InquiryWithUsers[]> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        hostId,
      );
    if (!isUuid) return [];

    return this.prisma.bookingInquiry.findMany({
          where: {
            source: 'INQUIRY_CHAT',
            OR: [
              { receiverId: hostId },
              { senderId: hostId },
              { property: { hostId } },
            ],
          },
          orderBy: { createdAt: 'desc' },
          take: 100,
          include: {
            sender: true,
            receiver: true,
            property: true,
          },
        });
  }
}

// --- Merged from contracts.repository.ts ---

// --- Merged from prisma-contract.repository.ts ---
/**
 * تنفيذ مستودع العقود الرقمية باستخدام Prisma ومخزن البيانات الاحتياطي.
 */
@Injectable()
export class PrismaContractRepository implements IContractRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryptionService: EncryptionService,
  ) {}

  private safeDecryptAddress(
    encryptedAddress?: string | null,
    fallback?: string | null,
  ): string | null {
    const raw = String(encryptedAddress || '').trim();
    if (!raw || !raw.includes(':') || raw === 'standby-encrypted') {
      return fallback ?? null;
    }
    try {
      const decrypted = this.encryptionService.decryptText(raw);
      return decrypted || fallback || null;
    } catch {
      return fallback ?? null;
    }
  }

  /**
   * البحث عن العقد الرقمي للحجز عبر قاعدة البيانات.
   */
  async findByBookingId(bookingId: string): Promise<DigitalContract | null> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        bookingId,
      );
    if (!isUuid) return null;

    const dbContract = await this.prisma.digitalContract.findUnique({
      where: { bookingId },
      include: {
        contractVersion: true,
        booking: {
          include: {
            guest: { include: { kycVerification: true } },
            property: {
              include: {
                host: { include: { kycVerification: true } },
                images: { orderBy: { sortOrder: 'asc' } },
              },
            },
            dispute: true,
          },
        },
      },
    });
    if (dbContract) {
      const prop = dbContract.booking?.property;
      (dbContract as any)._decryptedExactAddress = this.safeDecryptAddress(
        prop?.encryptedAddress,
        prop?.safeZoneName || prop?.city,
      );
      return dbContract;
    }
    return null;
  }

  /**
   * إصدار قسيمة دعم مجتمعي (CSR) وحفظها ضمن معاملة قاعدة بيانات متسقة.
   */
  async issueCsrVoucher(
    params: IssueCsrVoucherParams,
  ): Promise<CsrVoucherResult> {
    return this.prisma.$transaction(async (tx) => {
        const booking = await tx.booking.findUnique({
          where: { id: params.bookingId },
          include: { digitalContract: true, property: true },
        });

        if (!booking) {
          throw new AppDomainException({
            statusCode: HttpStatus.NOT_FOUND,
            errorCode: 'BOOKING_NOT_FOUND',
            messageAr: 'الحجز غير موجود لإصدار قسيمة المسؤولية المجتمعية',
            messageEn: 'Booking record not found for CSR voucher issuance',
            moduleName: 'contracts',
            useCaseName: 'PrismaContractRepository',
          });
        }

        const eligibleStatuses = new Set<BookingStatus>([
          BookingStatus.CONFIRMED,
          BookingStatus.CHECKED_IN,
          BookingStatus.CHECKOUT_PENDING_INSPECTION,
          BookingStatus.COMPLETED,
        ]);
        if (
          !eligibleStatuses.has(booking.status) ||
          booking.property?.isCsrSupported === false
        ) {
          throw AppDomainException.badRequest({
            errorCode: 'CSR_BOOKING_NOT_ELIGIBLE',
            messageAr:
              'هذا الحجز غير مؤهل لإصدار قسيمة المسؤولية المجتمعية (يجب أن يكون الحجز مؤكداً أو مكتملاً على وحدة داعمة للمبادرة)',
            messageEn: 'Booking is not eligible for CSR voucher issuance',
            moduleName: 'contracts',
            useCaseName: 'issueCsrVoucher',
          });
        }

        const resolvedUserId = params.partnerUserId || booking.guestId;
        if (!resolvedUserId) {
          throw new AppDomainException({
            statusCode: HttpStatus.BAD_REQUEST,
            errorCode: 'USER_ID_REQUIRED',
            messageAr: 'معرف المستخدم مطلوب لإصدار قسيمة الدعم',
            messageEn: 'Valid user ID is required for CSR voucher issuance',
            moduleName: 'contracts',
            useCaseName: 'PrismaContractRepository',
          });
        }

        const existing = await tx.csrContribution.findFirst({
          where: { bookingId: booking.id },
          orderBy: { createdAt: 'desc' },
        });

        if (existing) {
          return {
            contribution: existing,
            contractHashSha256:
              booking.digitalContract?.contractHashSha256 ||
              crypto
                .createHash('sha256')
                .update(existing.taxCertificateReference || existing.id)
                .digest('hex'),
          };
        }

        const maxValidCsrEgp = Math.max(
          1,
          Number(booking.platformFee || 0) > 0
            ? Number(booking.platformFee)
            : Number((Number(booking.grossRent || 150) * 0.15).toFixed(2)),
        );
        const finalCsrAmount = Math.min(
          maxValidCsrEgp,
          Math.max(1, Number(params.amountEgp || maxValidCsrEgp)),
        );

        const voucherCode = `CSR-TAX-2026-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        const created = await tx.csrContribution.create({
          data: {
            partnerUserId: resolvedUserId,
            bookingId: booking.id,
            contributionType: 'MEAL_AND_MEDICAL_SUBSIDY',
            monetaryValue: finalCsrAmount,
            beneficiarySummary: `${params.partnerOrganizationName} — قسيمة دعم طبي ووجبات للمغتربين`,
            hospitalOrUniversityName:
              params.beneficiaryHospital ||
              booking.property?.safeZoneName ||
              'مستشفيات قصر العيني ومعهد الأورام',
            taxCertificateReference: voucherCode,
            status: 'DELIVERED',
          },
        });

        return {
          contribution: created,
          contractHashSha256:
            booking.digitalContract?.contractHashSha256 ||
            crypto.createHash('sha256').update(voucherCode).digest('hex'),
        };
      });
  }

  async getContractTemplateConfig() {
    const config = await this.prisma.platformFinancialConfig.findUnique({
      where: { id: 'default' },
    });
    return {
      contractTitleAr:
        config?.contractTitleAr ?? DEFAULT_FINANCIAL_CONFIG.contractTitleAr,
      contractLawReferenceAr:
        config?.contractLawReferenceAr ??
        DEFAULT_FINANCIAL_CONFIG.contractLawReferenceAr,
      contractPreambleAr:
        config?.contractPreambleAr ??
        DEFAULT_FINANCIAL_CONFIG.contractPreambleAr,
      contractClauses:
        config?.contractClauses ?? DEFAULT_FINANCIAL_CONFIG.contractClauses,
    };
  }

  async findBookingParticipants(bookingId: string): Promise<{
    readonly guestId: string;
    readonly hostId: string;
  } | null> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        bookingId,
      );
    if (!isUuid) return null;

    const b = await this.prisma.booking.findUnique({
          where: { id: bookingId },
          select: { guestId: true, property: { select: { hostId: true } } },
        });
        if (!b) return null;
        return { guestId: b.guestId, hostId: b.property.hostId };
  }

  async listContractVersions(): Promise<ContractTemplateWithCount[]> {
    return this.prisma.contractTemplate.findMany({
          orderBy: { versionNumber: 'desc' },
          take: 100,
          include: {
            _count: {
              select: { bookings: true, digitalContracts: true },
            },
          },
        });
  }

  async findContractVersionById(
    id: string,
  ): Promise<ContractTemplateWithCount | null> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id,
      );
    if (!isUuid) return null;

    return this.prisma.contractTemplate.findUnique({
          where: { id },
          include: {
            _count: {
              select: { bookings: true, digitalContracts: true },
            },
          },
        });
  }

  async resolveActiveContractVersion(
    atDate: Date = new Date(),
  ): Promise<ContractTemplateWithCount | null> {
    return this.prisma.$transaction(async (tx) => {
          const dueScheduled = await tx.contractTemplate.findFirst({
            where: {
              status: ContractTemplateStatus.SCHEDULED,
              effectiveFrom: { lte: atDate },
            },
            orderBy: { effectiveFrom: 'desc' },
          });

          if (dueScheduled) {
            await tx.contractTemplate.updateMany({
              where: {
                status: ContractTemplateStatus.ACTIVE,
                id: { not: dueScheduled.id },
              },
              data: {
                status: ContractTemplateStatus.ARCHIVED,
                effectiveTo: atDate,
              },
            });
            await tx.contractTemplate.update({
              where: { id: dueScheduled.id },
              data: {
                status: ContractTemplateStatus.ACTIVE,
                publishedAt: dueScheduled.publishedAt ?? atDate,
              },
            });
          }

          const active = await tx.contractTemplate.findFirst({
            where: {
              status: ContractTemplateStatus.ACTIVE,
              effectiveFrom: { lte: atDate },
              OR: [{ effectiveTo: null }, { effectiveTo: { gt: atDate } }],
            },
            orderBy: { versionNumber: 'desc' },
            include: {
              _count: {
                select: { bookings: true, digitalContracts: true },
              },
            },
          });
          if (active) return active;

          return tx.contractTemplate.findFirst({
            where: { status: ContractTemplateStatus.ACTIVE },
            orderBy: { versionNumber: 'desc' },
            include: {
              _count: {
                select: { bookings: true, digitalContracts: true },
              },
            },
          });
        });
  }

  async createContractVersion(
    params: CreateContractVersionParams,
  ): Promise<ContractTemplateWithCount> {
    return this.prisma.$transaction(async (tx) => {
          const agg = await tx.contractTemplate.aggregate({
            _max: { versionNumber: true },
          });
          const nextVersion = (agg._max.versionNumber ?? 0) + 1;
          return tx.contractTemplate.create({
            data: {
              versionNumber: nextVersion,
              title: params.title,
              lawReferenceAr:
                params.lawReferenceAr ||
                'قانون رقم ٤ لسنة ١٩٩٦ وقانون التوقيع الإلكتروني رقم ١٥ لسنة ٢٠٠٤',
              preambleAr: params.preambleAr || '',
              content: params.content as unknown as Prisma.InputJsonValue,
              effectiveFrom: params.effectiveFrom,
              effectiveTo: params.effectiveTo ?? null,
              status: params.status ?? ContractTemplateStatus.DRAFT,
              createdByAdminId: params.createdByAdminId ?? null,
            },
            include: {
              _count: {
                select: { bookings: true, digitalContracts: true },
              },
            },
          });
        });
  }

  async updateContractVersion(
    id: string,
    params: UpdateContractVersionParams,
  ): Promise<ContractTemplateWithCount> {
    return this.prisma.contractTemplate.update({
          where: { id },
          data: {
            ...(params.title !== undefined ? { title: params.title } : {}),
            ...(params.lawReferenceAr !== undefined
              ? { lawReferenceAr: params.lawReferenceAr }
              : {}),
            ...(params.preambleAr !== undefined
              ? { preambleAr: params.preambleAr }
              : {}),
            ...(params.content !== undefined
              ? { content: params.content as unknown as Prisma.InputJsonValue }
              : {}),
            ...(params.effectiveFrom !== undefined
              ? { effectiveFrom: params.effectiveFrom }
              : {}),
            ...(params.effectiveTo !== undefined
              ? { effectiveTo: params.effectiveTo }
              : {}),
          },
          include: {
            _count: {
              select: { bookings: true, digitalContracts: true },
            },
          },
        });
  }

  async publishContractVersion(
    id: string,
    actorId?: string,
  ): Promise<ContractTemplateWithCount> {
    return this.prisma.$transaction(async (tx) => {
          const target = await tx.contractTemplate.findUnique({ where: { id } });
          if (!target) {
            throw AppDomainException.notFound({
              errorCode: 'CONTRACT_VERSION_NOT_FOUND',
              messageAr: 'إصدار العقد المطلوب غير موجود',
              messageEn: 'Contract version not found',
              moduleName: 'contracts',
              useCaseName: 'PrismaContractRepository.publishContractVersion',
            });
          }
          if (
            target.status === ContractTemplateStatus.ACTIVE ||
            target.status === ContractTemplateStatus.ARCHIVED
          ) {
            throw AppDomainException.conflict({
              errorCode: 'CONTRACT_VERSION_CANNOT_BE_REPUBLISHED',
              messageAr: 'لا يمكن إعادة نشر إصدار عقد مفعل أو مؤرشف',
              messageEn: `Contract version in status ${target.status} cannot be republished`,
              moduleName: 'contracts',
              useCaseName: 'PrismaContractRepository.publishContractVersion',
            });
          }
          const now = new Date();
          const isImmediate = target.effectiveFrom <= now;

          if (isImmediate) {
            await tx.contractTemplate.updateMany({
              where: {
                status: ContractTemplateStatus.ACTIVE,
                id: { not: target.id },
              },
              data: {
                status: ContractTemplateStatus.ARCHIVED,
                effectiveTo: now,
              },
            });
          }

          const updated = await tx.contractTemplate.update({
            where: { id: target.id },
            data: {
              status: isImmediate
                ? ContractTemplateStatus.ACTIVE
                : ContractTemplateStatus.SCHEDULED,
              publishedAt: now,
            },
            include: {
              _count: {
                select: { bookings: true, digitalContracts: true },
              },
            },
          });

          await tx.auditLog.create({
            data: {
              actorId: actorId ?? null,
              action: isImmediate
                ? 'CONTRACT_VERSION_PUBLISHED_ACTIVE'
                : 'CONTRACT_VERSION_SCHEDULED',
              moduleName: 'contracts',
              targetId: updated.id,
              metadataJson: {
                versionNumber: updated.versionNumber,
                effectiveFrom: updated.effectiveFrom.toISOString(),
              },
            },
          });

          return updated;
        });
  }

  async archiveContractVersion(
    id: string,
    actorId?: string,
  ): Promise<ContractTemplateWithCount> {
    return this.prisma.$transaction(async (tx) => {
          const target = await tx.contractTemplate.findUnique({ where: { id } });
          if (!target) {
            throw AppDomainException.notFound({
              errorCode: 'CONTRACT_VERSION_NOT_FOUND',
              messageAr: 'إصدار العقد المطلوب غير موجود',
              messageEn: 'Contract version not found',
              moduleName: 'contracts',
              useCaseName: 'PrismaContractRepository.archiveContractVersion',
            });
          }
          if (target.status === ContractTemplateStatus.ARCHIVED) {
            throw AppDomainException.conflict({
              errorCode: 'CONTRACT_VERSION_ALREADY_ARCHIVED',
              messageAr: 'إصدار العقد مؤرشف بالفعل',
              messageEn: 'Contract version is already archived',
              moduleName: 'contracts',
              useCaseName: 'PrismaContractRepository.archiveContractVersion',
            });
          }
          const now = new Date();
          const updated = await tx.contractTemplate.update({
            where: { id: target.id },
            data: {
              status: ContractTemplateStatus.ARCHIVED,
              effectiveTo: target.effectiveTo ?? now,
            },
            include: {
              _count: {
                select: { bookings: true, digitalContracts: true },
              },
            },
          });
          await tx.auditLog.create({
            data: {
              actorId: actorId ?? null,
              action: 'CONTRACT_VERSION_ARCHIVED',
              moduleName: 'contracts',
              targetId: updated.id,
              metadataJson: { versionNumber: updated.versionNumber },
            },
          });
          return updated;
        });
  }
}
