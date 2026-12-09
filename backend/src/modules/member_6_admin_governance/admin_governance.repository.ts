import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { HttpStatus, Injectable } from '@nestjs/common';
import { EncryptionService, buildVerificationQrUrl, computeCanonicalEvidenceBundleHash, computeDisputeCaseRef, getIncidentCategoryLabelAr, normalizeIncidentCategory } from '../../common/crypto/crypto.module';
import { PrismaService } from '../../infrastructure/prisma/prisma.module';
import { IAdminRepository } from './admin_governance.service';
import { AuditLog, BookingInquiry, BookingStatus, DepositClaim, DepositClaimStatus, DepositHoldStatus, Dispute, DisputeResolutionType, DisputeStatus, LedgerDirection, LedgerEntry, LedgerEntryType, PayoutRequest, PayoutStatus, PlatformFinancialConfig, Prisma, PromoCoupon, Property, RentEscrowStatus, User, UserRole, WalletDepositRequest } from '@prisma/client';
import { DEFAULT_FINANCIAL_CONFIG } from '../../common/constants/platform.constants';
import { AppDomainException } from '../../common/exceptions/app-domain.exception';
import { TRUST_SCORE_DELTAS, calculateUpdatedTrustScore } from '../../common/utils/common.utils';

// --- Merged from admin.repository.ts ---

// --- Merged from prisma-admin.repository.ts ---
/**
 * تطبيق مستودع الإدارة والحوكمة المعتمد على Prisma
 */
@Injectable()
export class PrismaAdminRepository implements IAdminRepository {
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
   * حساب وجمع مؤشرات الأداء الحيوية للمنصة
   */
  async getPlatformKpis() {
    const [
          totalUsers,
          verifiedUsers,
          activeProperties,
          totalBookings,
          openDisputesCount,
          pendingPayoutsCount,
          flaggedInquiriesCount,
          escrowBookings,
          commissionAgg,
        ] = await Promise.all([
          this.prisma.user.count(),
          this.prisma.user.count({ where: { isKycVerified: true } }),
          this.prisma.property.count({ where: { isActive: true } }),
          this.prisma.booking.count(),
          this.prisma.dispute.count({
            where: {
              status: { in: [DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW] },
            },
          }),
          this.prisma.payoutRequest.count({
            where: {
              status: {
                in: [
                  PayoutStatus.PENDING,
                  PayoutStatus.PROCESSING,
                  PayoutStatus.APPROVED,
                ],
              },
            },
          }),
          this.prisma.bookingInquiry.count({ where: { isFlagged: true } }),
          this.prisma.booking.findMany({
            where: {
              status: {
                in: [
                  BookingStatus.AWAITING_HOST_APPROVAL,
                  BookingStatus.CONFIRMED,
                  BookingStatus.CHECKED_IN,
                  BookingStatus.CHECKOUT_PENDING_INSPECTION,
                  BookingStatus.DISPUTED,
                ],
              },
            },
            select: {
              grossRent: true,
              securityDeposit: true,
              rentEscrowStatus: true,
              depositHoldStatus: true,
            },
          }),
          this.prisma.booking.aggregate({
            where: {
              OR: [
                { status: BookingStatus.COMPLETED },
                { rentEscrowStatus: RentEscrowStatus.RELEASED_TO_HOST },
              ],
            },
            _sum: {
              platformFee: true,
            },
          }),
        ]);

        const activeEscrowVolumeEgp = Number(
          escrowBookings
            .reduce((sum, b) => {
              const rentHeld =
                b.rentEscrowStatus === RentEscrowStatus.AUTHORIZED_HOLD ||
                b.rentEscrowStatus === RentEscrowStatus.CAPTURED_IN_ESCROW ||
                b.rentEscrowStatus === RentEscrowStatus.FROZEN_FOR_DISPUTE
                  ? Number(b.grossRent || 0)
                  : 0;
              const depositHeld =
                b.depositHoldStatus === DepositHoldStatus.AUTHORIZED_HOLD ||
                b.depositHoldStatus === DepositHoldStatus.FROZEN_FOR_DISPUTE
                  ? Number(b.securityDeposit || 0)
                  : 0;
              return sum + rentHeld + depositHeld;
            }, 0)
            .toFixed(2),
        );
        const platformRevenueEgp = Number(commissionAgg._sum.platformFee || 0);

        return {
          totalUsers,
          verifiedUsers,
          activeProperties,
          totalBookings,
          activeEscrowVolumeEgp,
          platformRevenueEgp,
          openDisputesCount,
          pendingPayoutsCount,
          flaggedInquiriesCount,
        };
  }

  /**
   * استرجاع قائمة المستخدمين مع بيانات التحقق من الهوية من قاعدة البيانات أو متجر الاستعداد
   */
  async listUsers(): Promise<User[]> {
    const users = await this.prisma.user.findMany({
          orderBy: { createdAt: 'desc' },
          take: 100,
          include: { kycVerification: true },
        });
        return users;
  }

  async findUserById(userId: string): Promise<User | null> {
    return this.prisma.user.findUnique({
          where: { id: userId },
          include: { kycVerification: true },
        });
  }

  async listStaffUsers(): Promise<User[]> {
    return this.prisma.user.findMany({
          where: {
            OR: [
              { role: UserRole.SUPER_ADMIN },
              { adminRoleTier: { not: null } },
            ],
          },
          orderBy: { createdAt: 'desc' },
          take: 100,
          include: { kycVerification: true },
        });
  }

  async findDisputeByIdOrBookingId(id: string): Promise<any | null> {
    return this.prisma.dispute.findFirst({
          where: { OR: [{ id }, { bookingId: id }] },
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

  async findDepositClaimByIdOrBookingId(id: string): Promise<any | null> {
    return this.prisma.depositClaim.findFirst({
          where: { OR: [{ id }, { bookingId: id }] },
          include: {
            booking: { include: { property: true } },
            host: true,
            guest: true,
          },
        });
  }

  async listPayoutRequests(): Promise<
    Array<PayoutRequest & { host?: User | null }>
  > {
    return this.prisma.payoutRequest.findMany({
          orderBy: { createdAt: 'desc' },
          take: 100,
          include: { host: true },
        });
  }

  async computeBatchUserRiskSummaries(userIds: string[]) {
    // [خطوة 1] إزالة تكرار المعرّفات عبر Set بتعقيد O(N) لتوحيد الاستعلام الدفعي وتفادي N+1 Queries.
    const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
    const result = new Map<
      string,
      {
        flaggedChatCount: number;
        disputesCount: number;
        warningsCount: number;
        riskScore: number;
        riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
        isSuspended: boolean;
      }
    >();
    if (uniqueIds.length === 0) return result;

    // [خطوة 2] تنفيذ 4 استعلامات تجميعية (groupBy) متوازية عبر Promise.all بدلاً من استعلام لكل مستخدم.
        const [users, flaggedGroups, warningGroups, initiatorGroups] =
          await Promise.all([
            this.prisma.user.findMany({
              where: { id: { in: uniqueIds } },
              select: { id: true, isActive: true },
            }),
            this.prisma.bookingInquiry.groupBy({
              by: ['senderId'],
              where: { senderId: { in: uniqueIds }, isFlagged: true },
              _count: { _all: true },
            }),
            this.prisma.auditLog.groupBy({
              by: ['targetId'],
              where: {
                targetId: { in: uniqueIds },
                action: {
                  in: [
                    'USER_WARNING_SENT',
                    'DIRECT_NOTIFICATION_SENT',
                    'ADMIN_DIRECT_NOTIFICATION',
                    'WARN_USER',
                    'USER_GOVERNANCE_UPDATED',
                  ],
                },
              },
              _count: { _all: true },
            }),
            this.prisma.dispute.groupBy({
              by: ['initiatorId'],
              where: { initiatorId: { in: uniqueIds } },
              _count: { _all: true },
            }),
          ]);

        // [خطوة 3] تحويل النتائج إلى جداول Map للوصول السريع O(1) ومنع الحلقات المتداخلة O(N^2).
        const activeMap = new Map(users.map((u) => [u.id, u.isActive]));
        const flaggedMap = new Map(
          flaggedGroups.map((g) => [g.senderId, g._count._all]),
        );
        const warningMap = new Map(
          warningGroups
            .filter((g) => Boolean(g.targetId))
            .map((g) => [g.targetId as string, g._count._all]),
        );
        const disputeMap = new Map(
          initiatorGroups.map((g) => [g.initiatorId, g._count._all]),
        );

        // [خطوة 4] حساب درجة المخاطر (0..100) وتصنيف المستوى في تمريرة خطية واحدة O(N).
        for (const uid of uniqueIds) {
          const flaggedChatCount = flaggedMap.get(uid) || 0;
          const disputesCount = disputeMap.get(uid) || 0;
          const warningsCount = warningMap.get(uid) || 0;
          const isSuspended = activeMap.has(uid) ? !activeMap.get(uid) : false;
          const riskScore = Math.min(
            100,
            flaggedChatCount * 15 +
              disputesCount * 20 +
              warningsCount * 10 +
              (isSuspended ? 30 : 0),
          );
          const riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' =
            riskScore >= 60 || isSuspended
              ? 'CRITICAL'
              : riskScore >= 35
                ? 'HIGH'
                : riskScore >= 15
                  ? 'MEDIUM'
                  : 'LOW';
          result.set(uid, {
            flaggedChatCount,
            disputesCount,
            warningsCount,
            riskScore,
            riskLevel,
            isSuspended,
          });
        }
        return result;
  }

  /**
   * إنشاء أو ترقية حساب مشرف إداري وتوثيق ذلك في سجل التدقيق
   */
  async createAdminStaff(params: {
    actorId: string;
    userId?: string;
    fullName?: string;
    email?: string;
    phoneNumber?: string;
    adminRoleTier: string;
    adminPermissions?: string[];
    reason?: string;
    password?: string;
  }): Promise<User> {
    return this.prisma.$transaction(async (tx) => {
          const targetUserId = params.userId?.trim();
          const normalizedEmail = (params.email || '').trim().toLowerCase();
          const normalizedPhone = (params.phoneNumber || '').trim();
          const existing = targetUserId
            ? await tx.user.findUnique({ where: { id: targetUserId } })
            : await tx.user.findFirst({
                where: {
                  OR: [
                    ...(normalizedEmail ? [{ email: normalizedEmail }] : []),
                    ...(normalizedPhone ? [{ phoneNumber: normalizedPhone }] : []),
                  ],
                },
              });

          if (targetUserId && !existing) {
            throw AppDomainException.notFound({
              errorCode: 'STAFF_TARGET_USER_NOT_FOUND',
              messageAr: 'المستخدم المحدد غير موجود في قاعدة البيانات',
              messageEn: 'Selected user was not found',
              moduleName: 'admin',
              useCaseName: 'createOrPromoteAdminStaff',
            });
          }

          const providedStaffPassword = params.password?.trim();
          const existingCanSignIn =
            Boolean(existing?.passwordHash) ||
            existing?.authProvider === 'google' ||
            Boolean(existing?.firebaseUid);
          if (
            (!existing || !existingCanSignIn) &&
            (!providedStaffPassword || providedStaffPassword.length < 8)
          ) {
            throw AppDomainException.badRequest({
              errorCode: 'ADMIN_STAFF_PASSWORD_REQUIRED',
              messageAr:
                'يجب إدخال كلمة مرور قوية (8 أحرف على الأقل) عند إنشاء حساب إداري جديد',
              messageEn:
                'An explicit strong password (at least 8 characters) is required when provisioning a new admin staff account',
              moduleName: 'admin',
              useCaseName: 'createOrPromoteAdminStaff',
            });
          }
          const staffPasswordHash = providedStaffPassword
            ? (() => {
                const staffSalt = crypto.randomBytes(16).toString('hex');
                return `${staffSalt}:${crypto.scryptSync(providedStaffPassword, staffSalt, 64).toString('hex')}`;
              })()
            : undefined;

          const trimmedFullName = params.fullName?.trim();
          const staffUser = existing
            ? await tx.user.update({
                where: { id: existing.id },
                data: {
                  ...(trimmedFullName ? { fullName: trimmedFullName } : {}),
                  role: UserRole.SUPER_ADMIN,
                  adminRoleTier: params.adminRoleTier,
                  adminPermissions:
                    params.adminPermissions !== undefined
                      ? params.adminPermissions
                      : Prisma.DbNull,
                  ...(staffPasswordHash
                    ? { passwordHash: staffPasswordHash }
                    : {}),
                  isActive: true,
                  isKycVerified: true,
                },
              })
            : await tx.user.create({
                data: {
                  firebaseUid: `admin-staff-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
                  fullName: trimmedFullName || 'مشرف إداري',
                  email: normalizedEmail,
                  emailVerified: true,
                  passwordHash: staffPasswordHash!,
                  phoneNumber: normalizedPhone,
                  role: UserRole.SUPER_ADMIN,
                  adminRoleTier: params.adminRoleTier,
                  ...(params.adminPermissions !== undefined
                    ? { adminPermissions: params.adminPermissions }
                    : {}),
                  isKycVerified: true,
                  isActive: true,
                  trustScore: 5.0,
                },
              });

          await tx.auditLog.create({
            data: {
              actorId: params.actorId,
              action: existing ? 'ADMIN_STAFF_PROMOTED' : 'ADMIN_STAFF_PROVISIONED',
              moduleName: 'admin',
              targetId: staffUser.id,
              metadataJson: {
                fullName: staffUser.fullName,
                email: staffUser.email,
                previousRole: existing?.role ?? null,
                adminRoleTier: staffUser.adminRoleTier,
                adminPermissions: params.adminPermissions,
                reason:
                  params.reason ||
                  (existing
                    ? 'ترقية مستخدم حالي إلى فريق الإدارة'
                    : 'تعيين موظف إداري جديد'),
              },
            },
          });

          await tx.notification.create({
            data: {
              userId: staffUser.id,
              type: 'ADMIN_STAFF_PROMOTED',
              titleAr: 'تم منح حسابك صلاحيات إدارية في منصة رحال ✓',
              bodyAr: `تمت ترقية حسابك إلى فريق الإدارة برتبة (${params.adminRoleTier}). يمكنك الآن الوصول إلى لوحة الإدارة والرقابة.`,
              actionUrl: '/admin',
              isPinned: true,
            },
          });

          if (params.adminPermissions !== undefined) {
            (staffUser as any).adminPermissions = [...params.adminPermissions];
          }

          return staffUser;
        });
  }

  /**
   * تحديث حوكمة المستخدم وتعديل حالته، صلاحياته، ونقاط الثقة مع تدوين سجل تدقيق
   */
  async updateUserGovernance(params: {
    actorId: string;
    targetUserId: string;
    isActive?: boolean;
    isKycVerified?: boolean;
    role?: UserRole;
    adminRoleTier?: string | null;
    adminPermissions?: string[];
    trustScore?: number;
    accountStatus?: string;
    reason?: string;
    suspensionReason?: string;
    kycStatus?: 'verified' | 'pending' | 'rejected';
    kycRejectionReason?: string;
    specialCaseStatus?: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  }): Promise<User> {
    return this.prisma.$transaction(async (tx) => {
          if (params.isActive === false) {
            await tx.property.updateMany({
              where: { hostId: params.targetUserId },
              data: { isActive: false },
            });
          } else if (params.isActive === true) {
            await tx.property.updateMany({
              where: { hostId: params.targetUserId },
              data: { isActive: true },
            });
          }

          let syncedIsKycVerified = params.isKycVerified;
          let approvedKycName: string | undefined;
          let approvedKycGender: any;
          if (params.kycStatus !== undefined || params.isKycVerified !== undefined) {
            const nextStatus =
              params.kycStatus === 'verified' || params.isKycVerified === true
                ? 'VERIFIED'
                : params.kycStatus === 'rejected'
                  ? 'REJECTED'
                  : 'PENDING';
            syncedIsKycVerified = nextStatus === 'VERIFIED';

            if (syncedIsKycVerified) {
              const kycDoc = await tx.kycVerification.findUnique({
                where: { userId: params.targetUserId },
              });
              if (
                !kycDoc ||
                !kycDoc.idFrontImagePath ||
                !kycDoc.idBackImagePath ||
                !kycDoc.selfieLiveImagePath
              ) {
                throw AppDomainException.badRequest({
                  errorCode: 'KYC_DOCUMENTS_REQUIRED_FOR_VERIFICATION',
                  messageAr:
                    'لا يمكن توثيق الحساب إدارياً قبل رفع صور البطاقة القومية (وجه وظهر) وصورة السيلفي الحية',
                  messageEn:
                    'Cannot verify KYC without National ID (front + back) and live selfie documents',
                  moduleName: 'admin',
                  useCaseName: 'PrismaAdminRepository.updateUserGovernance',
                });
              }
              if (
                kycDoc.fullNameOnId &&
                kycDoc.fullNameOnId !== 'مواطن مصري موثق بالرقم القومي'
              ) {
                approvedKycName = kycDoc.fullNameOnId;
              }
              if (kycDoc.genderOnId) {
                approvedKycGender = kycDoc.genderOnId;
              }
            }

            await tx.kycVerification.updateMany({
              where: { userId: params.targetUserId },
              data: {
                status: nextStatus as any,
                rejectionReason:
                  nextStatus === 'REJECTED'
                    ? params.kycRejectionReason || params.reason || null
                    : null,
                ...(nextStatus === 'VERIFIED' ? { verifiedAt: new Date() } : {}),
              },
            });

            if (nextStatus === 'VERIFIED') {
              await tx.notification.create({
                data: {
                  userId: params.targetUserId,
                  type: 'KYC_VERIFIED',
                  titleAr: 'تم توثيق هويتك القومية بنجاح ✓',
                  bodyAr:
                    'تم اعتماد بطاقة الرقم القومي بنجاح وأصبح حسابك موثقاً ويمكنك الآن الحجز ونشر وحداتك السكنية بأمان.',
                  actionUrl: '/kyc',
                  isPinned: true,
                },
              });
            } else if (nextStatus === 'REJECTED') {
              const rejReason = params.kycRejectionReason || params.reason || '';
              await tx.notification.create({
                data: {
                  userId: params.targetUserId,
                  type: 'KYC_REJECTED',
                  titleAr: 'يرجى إعادة رفع مستندات توثيق الهوية',
                  bodyAr: rejReason
                    ? `تعذر اعتماد مستندات الهوية للسبب التالي: ${rejReason}. يمكنك إعادة رفع صور واضحة من صفحة التوثيق.`
                    : 'تعذر اعتماد مستندات الهوية. يرجى إعادة رفع صور واضحة للبطاقة والسيلفي من صفحة التوثيق.',
                  actionUrl: '/kyc',
                  isPinned: true,
                },
              });
            }
          }

          const currentTarget = await tx.user.findUnique({
            where: { id: params.targetUserId },
            select: {
              role: true,
              userType: true,
            },
          });

          const isClearingTier =
            params.adminRoleTier === null ||
            params.adminRoleTier === '' ||
            (params.role !== undefined &&
              params.role !== UserRole.SUPER_ADMIN &&
              !params.adminRoleTier);

          const ownedPropertiesCount = isClearingTier
            ? await tx.property.count({
                where: { hostId: params.targetUserId },
              })
            : 0;

          const wasHost =
            currentTarget?.userType === 'host' ||
            currentTarget?.userType === 'both' ||
            ownedPropertiesCount > 0;

          const resolvedRole =
            isClearingTier &&
            (params.role === undefined || params.role === UserRole.GUEST)
              ? wasHost
                ? UserRole.HOST
                : UserRole.GUEST
              : params.role !== undefined
                ? params.role
                : params.adminRoleTier && !isClearingTier
                  ? UserRole.SUPER_ADMIN
                  : undefined;
          const resolvedAdminRoleTier = isClearingTier
            ? null
            : params.adminRoleTier !== undefined
              ? params.adminRoleTier
              : undefined;

          const normalizedStatusInput =
            params.accountStatus !== undefined
              ? String(params.accountStatus).trim().toLowerCase()
              : undefined;
          const isStatusRestricted =
            normalizedStatusInput === 'suspended' ||
            normalizedStatusInput === 'banned' ||
            normalizedStatusInput === 'suspended_by_admin' ||
            normalizedStatusInput === 'closed_by_user';
          const effectiveIsActive = isStatusRestricted
            ? false
            : params.isActive !== undefined
              ? params.isActive
              : normalizedStatusInput === 'active'
                ? true
                : undefined;
          const effectiveAccountStatus =
            params.accountStatus !== undefined
              ? String(params.accountStatus).trim()
              : params.isActive === false
                ? 'SUSPENDED'
                : params.isActive === true
                  ? 'active'
                  : undefined;

          const updated = await tx.user.update({
            where: { id: params.targetUserId },
            include: { kycVerification: true },
            data: {
              ...(effectiveIsActive !== undefined
                ? { isActive: effectiveIsActive }
                : {}),
              ...(effectiveAccountStatus !== undefined
                ? { accountStatus: effectiveAccountStatus }
                : {}),
              ...(syncedIsKycVerified !== undefined
                ? { isKycVerified: syncedIsKycVerified }
                : {}),
              ...(approvedKycName ? { fullName: approvedKycName } : {}),
              ...(approvedKycGender ? { gender: approvedKycGender } : {}),
              ...(params.specialCaseStatus !== undefined
                ? { specialCaseStatus: params.specialCaseStatus }
                : {}),
              ...(resolvedRole !== undefined ? { role: resolvedRole } : {}),
              ...(resolvedAdminRoleTier !== undefined
                ? { adminRoleTier: resolvedAdminRoleTier }
                : {}),
              ...(isClearingTier
                ? { adminPermissions: Prisma.DbNull }
                : params.adminPermissions !== undefined
                  ? { adminPermissions: params.adminPermissions }
                  : params.adminRoleTier !== undefined
                    ? { adminPermissions: Prisma.DbNull }
                    : {}),
              ...(params.trustScore !== undefined
                ? { trustScore: params.trustScore }
                : {}),
            },
          });

          if (params.adminPermissions !== undefined && !isClearingTier) {
            (updated as any).adminPermissions = [...params.adminPermissions];
          }

          const auditAction =
            params.kycStatus === 'verified' || params.isKycVerified === true
              ? 'KYC_APPROVED'
              : params.kycStatus === 'rejected'
                ? 'KYC_REJECTED'
                : isClearingTier && currentTarget?.role === UserRole.SUPER_ADMIN
                  ? 'ADMIN_STAFF_REVOKED'
                  : params.isActive === false
                    ? params.accountStatus === 'BANNED'
                      ? 'USER_BANNED'
                      : 'USER_SUSPENDED'
                    : params.isActive === true
                      ? 'USER_REACTIVATED'
                      : 'USER_GOVERNANCE_UPDATED';

          await tx.auditLog.create({
            data: {
              actorId: params.actorId,
              action: auditAction,
              moduleName: 'admin',
              targetId: params.targetUserId,
              metadataJson: {
                isActive: params.isActive,
                isKycVerified: params.isKycVerified,
                kycStatus: params.kycStatus,
                kycRejectionReason: params.kycRejectionReason,
                role: resolvedRole ?? params.role,
                adminRoleTier: params.adminRoleTier,
                adminPermissions: params.adminPermissions,
                reason: params.reason || params.suspensionReason,
                accountStatus: params.accountStatus,
              },
            },
          });

          if (isClearingTier && currentTarget?.role === UserRole.SUPER_ADMIN) {
            await tx.notification.create({
              data: {
                userId: params.targetUserId,
                type: 'ADMIN_STAFF_REVOKED',
                titleAr: 'تم تحديث صلاحيات حسابك الإدارية',
                bodyAr:
                  'تم سحب الصلاحيات الإدارية وإعادة حسابك إلى وضعه الأساسي بنجاح.',
                actionUrl: '/profile',
                isPinned: true,
              },
            });
          }

          if (params.kycStatus === 'verified' || params.isKycVerified === true) {
            await tx.notification.create({
              data: {
                userId: params.targetUserId,
                type: 'KYC_VERIFIED',
                titleAr: 'تم توثيق هويتك واعتماد الحساب بنجاح ✓',
                bodyAr: 'أصبح حسابك موثقاً بالرقم القومي ويمكنك الحجز والاستضافة بكامل المزايا.',
                actionUrl: '/kyc',
                isPinned: true,
              },
            });
          } else if (params.kycStatus === 'rejected') {
            await tx.notification.create({
              data: {
                userId: params.targetUserId,
                type: 'KYC_REJECTED',
                titleAr: 'تم رفض مستندات التوثيق — يرجى إعادة المحاولة ⚠️',
                bodyAr: params.kycRejectionReason || params.reason || 'يرجى إعادة تصوير البطاقة القومية والسيلفي بوضوح.',
                actionUrl: '/kyc',
                isPinned: true,
              },
            });
          } else if (params.isActive === false) {
            await tx.notification.create({
              data: {
                userId: params.targetUserId,
                type: 'ACCOUNT_SUSPENDED',
                titleAr: 'تم تقييد أو تعليق حسابك إدارياً 🚫',
                bodyAr: params.suspensionReason || params.reason || 'يرجى التواصل مع الدعم للمراجعة.',
                actionUrl: '/profile',
                isPinned: true,
              },
            });
          }

          return updated;
        });
  }

  /**
   * استرجاع قائمة العقارات مع بيانات المالك
   */
  async listProperties(): Promise<
    Array<
      Property & {
        host: User;
        images?: Array<{ imageUrl: string; sortOrder?: number }>;
      }
    >
  > {
    return this.prisma.property.findMany({
          orderBy: { createdAt: 'desc' },
          take: 100,
          include: {
            host: true,
            images: { orderBy: { sortOrder: 'asc' } },
          },
        });
  }

  /**
   * تعديل حالة العقار الرقابية مع تدوين سجل تدقيق في النظام
   */
  async moderateProperty(params: {
    actorId: string;
    propertyId: string;
    isApproved?: boolean;
    isActive?: boolean;
    moderationStatus?: string;
    moderationNotes?: string;
  }): Promise<Property> {
    return this.prisma.$transaction(async (tx) => {
          const updated = await tx.property.update({
            where: { id: params.propertyId },
            data: {
              ...(params.isApproved !== undefined
                ? { isApproved: params.isApproved }
                : {}),
              ...(params.isActive !== undefined
                ? { isActive: params.isActive }
                : {}),
              ...(params.moderationStatus !== undefined
                ? { moderationStatus: params.moderationStatus }
                : {}),
              ...(params.moderationNotes !== undefined
                ? { moderationNotes: params.moderationNotes }
                : {}),
            },
          });

          await tx.auditLog.create({
            data: {
              actorId: params.actorId,
              action: 'PROPERTY_MODERATED',
              moduleName: 'admin',
              targetId: params.propertyId,
              metadataJson: {
                isApproved: params.isApproved,
                isActive: params.isActive,
                moderationStatus: params.moderationStatus,
              },
            },
          });

          const propApproved =
            params.isApproved === true ||
            params.moderationStatus === 'APPROVED';
          const propRejected =
            params.moderationStatus === 'REJECTED' || params.isActive === false;
          if (updated.hostId && (propApproved || propRejected)) {
            await tx.notification.create({
              data: {
                userId: updated.hostId,
                type: propApproved ? 'PROPERTY_APPROVED' : 'PROPERTY_MODERATED',
                titleAr: propApproved
                  ? `تمت الموافقة ونشر وحدتك "${updated.title}" ✓`
                  : `تحديث إداري على وحدة "${updated.title}" ⚠️`,
                bodyAr: propApproved
                  ? 'أصبحت وحدتك السكنية متاحة الآن لاستقبال حجوزات الطلاب والضيوف.'
                  : params.moderationNotes ||
                    'تم إيقاف أو رفض الإعلان مؤقتاً للمراجعة الإدارية.',
                actionUrl: `/properties/${updated.id}`,
                propertyId: updated.id,
                isPinned: true,
              },
            });
          }

          return updated;
        });
  }

  /**
   * استرجاع النزاعات مع بيانات الحجز والوحدة السكنية والمبادر بالشكوى
   */
  async listDisputes() {
    return this.prisma.dispute.findMany({
          orderBy: { createdAt: 'desc' },
          take: 100,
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
   * استرجاع كافة العقود الرقمية وبصماتها التشفيرية مع بيانات الحجز والأطراف
   */
  async listContracts(): Promise<any[]> {
    const rows = await this.prisma.digitalContract.findMany({
          orderBy: { signedAt: 'desc' },
          take: 100,
          include: {
            contractVersion: true,
            booking: {
              include: {
                property: {
                  include: {
                    host: { include: { kycVerification: true } },
                    images: { orderBy: { sortOrder: 'asc' } },
                  },
                },
                guest: { include: { kycVerification: true } },
                dispute: true,
              },
            },
          },
        });
        return rows.map((row: any) => {
          const prop = row.booking?.property;
          return {
            ...row,
            _decryptedExactAddress: this.safeDecryptAddress(
              prop?.encryptedAddress,
              prop?.safeZoneName || prop?.city,
            ),
          };
        });
  }

  /**
   * الفصل التحكيمي في النزاع وتوزيع الأموال بين المضيف والنزيل وإصدار القيود وسجلات التدقيق
   */
  async resolveDisputeArbitration(params: {
    actorId: string;
    disputeId: string;
    resolutionType: DisputeResolutionType;
    adminNotes?: string;
    hostAwardAmountEgp?: number;
    guestRefundAmountEgp?: number;
  }): Promise<Dispute> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        params.disputeId,
      );
    if (!isUuid) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_DISPUTE_ID',
        messageAr: 'معرف النزاع غير صالح',
        messageEn: 'Invalid dispute ID',
        moduleName: 'admin',
        useCaseName: 'resolveDisputeArbitration',
      });
    }
    return this.prisma.$transaction(async (tx) => {
      // [خطوة 1] قفل تشاؤمي (FOR UPDATE) على صف الحجز المرتبط بالنزاع لمنع تسوية مزدوجة متزامنة (Double-Spend).
      await tx.$queryRaw`
        SELECT b.id FROM bookings b
        INNER JOIN disputes d ON d.booking_id = b.id
        WHERE d.id = ${params.disputeId}::uuid OR d.booking_id = ${params.disputeId}::uuid
        FOR UPDATE
      `;
      const dispute = await tx.dispute.findFirstOrThrow({
        where: {
          OR: [{ id: params.disputeId }, { bookingId: params.disputeId }],
        },
        include: {
          booking: {
            include: {
              property: true,
              guest: true,
            },
          },
        },
      });

      // [خطوة 2] التحقق من عدم إغلاق النزاع أو صرف التأمين مسبقاً (Idempotency / State Invariant).
      const booking = dispute.booking;
      if (
        (dispute.status !== DisputeStatus.OPEN &&
          dispute.status !== DisputeStatus.UNDER_REVIEW) ||
        booking.depositHoldStatus === DepositHoldStatus.CAPTURED_FOR_DAMAGES ||
        booking.depositHoldStatus === DepositHoldStatus.PARTIALLY_DEDUCTED ||
        booking.depositHoldStatus === DepositHoldStatus.AUTO_RELEASED
      ) {
        throw AppDomainException.conflict({
          errorCode: 'DISPUTE_ALREADY_RESOLVED',
          messageAr: 'تم الفصل التحكيمي في هذا النزاع أو تسوية التأمين مسبقاً ولا يمكن إعادة صرف المبالغ مرة أخرى',
          messageEn: 'Dispute or deposit has already been resolved and settled',
          moduleName: 'admin',
          useCaseName: 'resolveDisputeArbitration',
        });
      }
      const nextStatus: DisputeStatus =
        params.resolutionType === DisputeResolutionType.FULL_REFUND_TO_GUEST
          ? DisputeStatus.RESOLVED_GUEST_REFUND
          : params.resolutionType === DisputeResolutionType.RELEASE_TO_HOST
            ? DisputeStatus.RESOLVED_HOST_RELEASE
            : DisputeStatus.RESOLVED_SPLIT_50_50;

      // [خطوة 3] ترقية حالة النزاع ذرياً عبر updateMany المشروط بحالة OPEN/UNDER_REVIEW.
      const claimedDispute = await tx.dispute.updateMany({
        where: {
          id: dispute.id,
          status: { in: [DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW] },
        },
        data: {
          status: nextStatus,
          resolutionType: params.resolutionType,
          adminNotes: params.adminNotes || 'تم الفصل التحكيمي النهائي من الإدارة',
          resolvedById: params.actorId,
          resolvedAt: new Date(),
        },
      });
      if (claimedDispute.count === 0) {
        throw AppDomainException.conflict({
          errorCode: 'DISPUTE_ALREADY_RESOLVED',
          messageAr: 'تم الفصل التحكيمي في هذا النزاع مسبقاً',
          messageEn: 'Dispute has already been resolved',
          moduleName: 'admin',
          useCaseName: 'resolveDisputeArbitration',
        });
      }

      // [خطوة 4] حصر التوزيع المالي داخل سقف مبلغ التأمين المحتجز فقط (Conservation of Money Invariant) وقفل المستخدمين بالترتيب.
      const guestId = booking.guestId;
      const hostId = booking.property.hostId;
      for (const uid of Array.from(new Set([guestId, hostId])).sort()) {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${uid}::uuid FOR UPDATE`;
      }
      const freshGuest = await tx.user.findUniqueOrThrow({ where: { id: guestId } });
      const freshHost = await tx.user.findUniqueOrThrow({ where: { id: hostId } });

      const maxSecurityDeposit = Number(booking.securityDeposit || 0);
      const rawClaimed = Number(dispute.claimedAmount || maxSecurityDeposit);
      const poolAmount = Math.max(
        0,
        Math.min(rawClaimed, maxSecurityDeposit),
      );
      const unclaimedDepositRemainder = Math.max(
        0,
        Number((maxSecurityDeposit - poolAmount).toFixed(2)),
      );
      const isRentHeldOrFrozen =
        booking.rentEscrowStatus === RentEscrowStatus.CAPTURED_IN_ESCROW ||
        booking.rentEscrowStatus === RentEscrowStatus.FROZEN_FOR_DISPUTE;
      const totalGuestHold =
        (isRentHeldOrFrozen ? Number(booking.grossRent || 0) : 0) +
        maxSecurityDeposit;
      const guestEscrowDec = Math.min(
        totalGuestHold,
        Math.max(0, Number(freshGuest.escrowHeldBalance || 0)),
      );

      let resolvedHostAward = 0;

      if (
        params.resolutionType === DisputeResolutionType.FULL_REFUND_TO_GUEST
      ) {
        const fullGuestDepositRefund = Number(
          (poolAmount + unclaimedDepositRemainder).toFixed(2),
        );
        const updatedGuest = await tx.user.update({
          where: { id: guestId },
          data: {
            availableWalletBalance: { increment: fullGuestDepositRefund },
            ...(guestEscrowDec > 0
              ? { escrowHeldBalance: { decrement: guestEscrowDec } }
              : {}),
          },
        });
        await tx.ledgerEntry.create({
          data: {
            bookingId: booking.id,
            userId: guestId,
            type: LedgerEntryType.DISPUTE_ARBITRATION_SETTLEMENT,
            direction: LedgerDirection.CREDIT,
            amountEgp: fullGuestDepositRefund,
            balanceAfterEgp: Number(updatedGuest.availableWalletBalance),
            descriptionAr: `حكم تحكيم الإدارة العليا (100% لصالح الضيف ورد كامل التأمين = ${fullGuestDepositRefund} ج.م)`,
          },
        });
      } else if (
        params.resolutionType === DisputeResolutionType.RELEASE_TO_HOST
      ) {
        resolvedHostAward = poolAmount;
        const penalizedGuestTrust = calculateUpdatedTrustScore(
          freshGuest.trustScore,
          TRUST_SCORE_DELTAS.DISPUTE_DAMAGE_PENALTY,
        );
        const updatedGuest = await tx.user.update({
          where: { id: guestId },
          data: {
            trustScore: penalizedGuestTrust,
            ...(unclaimedDepositRemainder > 0
              ? { availableWalletBalance: { increment: unclaimedDepositRemainder } }
              : {}),
            ...(guestEscrowDec > 0
              ? { escrowHeldBalance: { decrement: guestEscrowDec } }
              : {}),
          },
        });
        if (unclaimedDepositRemainder > 0) {
          await tx.ledgerEntry.create({
            data: {
              bookingId: booking.id,
              userId: guestId,
              type: LedgerEntryType.DEPOSIT_REFUND,
              direction: LedgerDirection.CREDIT,
              amountEgp: unclaimedDepositRemainder,
              balanceAfterEgp: Number(updatedGuest.availableWalletBalance),
              descriptionAr: `رد فائض وديعة التأمين غير المطالب به (${unclaimedDepositRemainder} ج.م) بعد تسوية النزاع`,
            },
          });
        }
        const updatedHost = await tx.user.update({
          where: { id: hostId },
          data: { availableWalletBalance: { increment: poolAmount } },
        });
        await tx.ledgerEntry.create({
          data: {
            bookingId: booking.id,
            userId: hostId,
            type: LedgerEntryType.DISPUTE_ARBITRATION_SETTLEMENT,
            direction: LedgerDirection.CREDIT,
            amountEgp: poolAmount,
            balanceAfterEgp: Number(updatedHost.availableWalletBalance),
            descriptionAr: `حكم تحكيم الإدارة العليا (تعويض لصالح المُضيف = ${poolAmount} ج.م)`,
          },
        });
      } else {
        const rawGuest =
          typeof params.guestRefundAmountEgp === 'number'
            ? Math.max(0, Math.min(poolAmount, Number(params.guestRefundAmountEgp.toFixed(2))))
            : Number((poolAmount / 2).toFixed(2));
        const expectedRemainder = Number((poolAmount - rawGuest).toFixed(2));
        const clampedHostAward =
          typeof params.hostAwardAmountEgp === 'number'
            ? Math.max(0, Math.min(poolAmount, Number(params.hostAwardAmountEgp.toFixed(2))))
            : expectedRemainder;
        if (
          typeof params.hostAwardAmountEgp === 'number' &&
          Number(params.hostAwardAmountEgp.toFixed(2)) <= poolAmount &&
          Math.abs(clampedHostAward - expectedRemainder) > 0.05
        ) {
          throw AppDomainException.badRequest({
            errorCode: 'INVALID_ARBITRATION_SPLIT_SUM',
            messageAr: `يجب أن يساوي مجموع حصة المضيف والضيف إجمالي مبلغ التأمين المتنازع عليه (${poolAmount} ج.م) دون نقص أو زيادة.`,
            messageEn: `Arbitration split sum must equal pool amount (${poolAmount} EGP)`,
            moduleName: 'admin',
            useCaseName: 'resolveDisputeArbitration',
          });
        }
        const guestAward = Number((rawGuest + unclaimedDepositRemainder).toFixed(2));
        const hostAward = expectedRemainder;
        resolvedHostAward = hostAward;
        const updatedGuest = await tx.user.update({
          where: { id: guestId },
          data: {
            availableWalletBalance: { increment: guestAward },
            ...(guestEscrowDec > 0
              ? { escrowHeldBalance: { decrement: guestEscrowDec } }
              : {}),
          },
        });
        const updatedHost = await tx.user.update({
          where: { id: hostId },
          data: { availableWalletBalance: { increment: hostAward } },
        });
        await tx.ledgerEntry.createMany({
          data: [
            {
              bookingId: booking.id,
              userId: guestId,
              type: LedgerEntryType.DISPUTE_ARBITRATION_SETTLEMENT,
              direction: LedgerDirection.CREDIT,
              amountEgp: guestAward,
              balanceAfterEgp: Number(updatedGuest.availableWalletBalance),
              descriptionAr: `حكم تحكيم الإدارة العليا (حصة الضيف = ${guestAward} ج.م)`,
            },
            {
              bookingId: booking.id,
              userId: hostId,
              type: LedgerEntryType.DISPUTE_ARBITRATION_SETTLEMENT,
              direction: LedgerDirection.CREDIT,
              amountEgp: hostAward,
              balanceAfterEgp: Number(updatedHost.availableWalletBalance),
              descriptionAr: `حكم تحكيم الإدارة العليا (حصة المُضيف = ${hostAward} ج.م)`,
            },
          ],
        });
      }

      // حسم الإيجار المحتجز أو المجمد حسب طبيعة النزاع وقرار التحكيم بدقة
      const netHostRent = Number(booking.netHostRent || 0);
      const platformFee = Number(booking.platformFee || 0);
      const shouldRefundRentToGuestInstead =
        params.resolutionType === DisputeResolutionType.FULL_REFUND_TO_GUEST &&
        (dispute.initiatorId === guestId ||
          !booking.actualCheckInAt ||
          dispute.reasonCode === 'PROPERTY_DEFECT_AT_DOOR' ||
          dispute.reasonCode === 'MID_STAY_HOST_UTILITY_FAILURE' ||
          Number(dispute.claimedAmount || 0) > maxSecurityDeposit);
      let nextRentEscrowStatus = booking.rentEscrowStatus;
      if (isRentHeldOrFrozen && (netHostRent > 0 || Number(booking.grossRent || 0) > 0)) {
        const hostEscrowDec = Math.min(
          netHostRent,
          Math.max(0, Number(freshHost.escrowHeldBalance || 0)),
        );
        if (shouldRefundRentToGuestInstead) {
          const rentToRefund = Number(booking.grossRent || 0);
          const updatedGuestRent = await tx.user.update({
            where: { id: guestId },
            data: { availableWalletBalance: { increment: rentToRefund } },
          });
          if (hostEscrowDec > 0) {
            await tx.user.update({
              where: { id: hostId },
              data: { escrowHeldBalance: { decrement: hostEscrowDec } },
            });
          }
          await tx.ledgerEntry.create({
            data: {
              bookingId: booking.id,
              userId: guestId,
              type: LedgerEntryType.FULL_REFUND,
              direction: LedgerDirection.CREDIT,
              amountEgp: rentToRefund,
              balanceAfterEgp: Number(updatedGuestRent.availableWalletBalance),
              descriptionAr: `رد كامل قيمة الإيجار (${rentToRefund} ج.م) للضيف وفق قرار التحكيم`,
            },
          });
          nextRentEscrowStatus = RentEscrowStatus.REFUNDED_TO_GUEST;
        } else {
          const updatedHostForRent = await tx.user.update({
            where: { id: hostId },
            data: {
              ...(netHostRent > 0
                ? { availableWalletBalance: { increment: netHostRent } }
                : {}),
              ...(hostEscrowDec > 0
                ? { escrowHeldBalance: { decrement: hostEscrowDec } }
                : {}),
            },
          });
          if (netHostRent > 0) {
            await tx.ledgerEntry.create({
              data: {
                bookingId: booking.id,
                userId: hostId,
                type: LedgerEntryType.RENT_RELEASE_TO_HOST,
                direction: LedgerDirection.CREDIT,
                amountEgp: netHostRent,
                balanceAfterEgp: Number(updatedHostForRent.availableWalletBalance),
                descriptionAr: `تحرير صافي الإيجار المحجوز (${netHostRent} ج.م) للمُضيف بالتزامن مع إغلاق النزاع`,
              },
            });
          }
          if (platformFee > 0) {
            const latestGuest = await tx.user.findUniqueOrThrow({ where: { id: guestId } });
            await tx.ledgerEntry.create({
              data: {
                bookingId: booking.id,
                userId: guestId,
                type: LedgerEntryType.PLATFORM_COMMISSION,
                direction: LedgerDirection.DEBIT,
                amountEgp: platformFee,
                balanceAfterEgp: Number(latestGuest.availableWalletBalance),
                metadataJson: {
                  settledFromEscrow: true,
                  hostId,
                } as Prisma.InputJsonValue,
                descriptionAr: `عمولة حماية المنصة المسددة من الضمان (${platformFee} ج.م)`,
              },
            });
          }
          nextRentEscrowStatus = RentEscrowStatus.RELEASED_TO_HOST;
        }
      }

      const terminalBookingStatus =
        shouldRefundRentToGuestInstead && !booking.actualCheckInAt
          ? BookingStatus.CANCELLED
          : BookingStatus.COMPLETED;

      await tx.booking.update({
        where: { id: booking.id },
        data: {
          status: terminalBookingStatus,
          rentEscrowStatus: nextRentEscrowStatus,
          depositHoldStatus:
            params.resolutionType === DisputeResolutionType.FULL_REFUND_TO_GUEST
              ? DepositHoldStatus.AUTO_RELEASED
              : params.resolutionType === DisputeResolutionType.RELEASE_TO_HOST
                ? DepositHoldStatus.CAPTURED_FOR_DAMAGES
                : DepositHoldStatus.PARTIALLY_DEDUCTED,
        },
      });

      await tx.propertyAvailability.updateMany({
        where: { bookingId: booking.id },
        data: { status: 'AVAILABLE', bookingId: null, lockedUntil: null },
      });
      await this.recomputePropertyCapacityInTx(tx, booking.propertyId);

      // Prevent double-spend between Dispute arbitration and pending DepositClaim
      await tx.depositClaim.updateMany({
        where: {
          bookingId: booking.id,
          status: DepositClaimStatus.PENDING_REVIEW,
        },
        data: {
          status:
            params.resolutionType === DisputeResolutionType.FULL_REFUND_TO_GUEST
              ? DepositClaimStatus.REJECTED_REFUND_GUEST
              : params.resolutionType === DisputeResolutionType.RELEASE_TO_HOST
                ? DepositClaimStatus.APPROVED_HOST_AWARD
                : DepositClaimStatus.PARTIAL_SETTLEMENT,
          resolvedAmountEgp: resolvedHostAward,
          adminNotes: params.adminNotes || 'تم الفصل عبر تحكيم النزاع',
          resolvedById: params.actorId,
          resolvedAt: new Date(),
        },
      });

      const resolved = await tx.dispute.findUniqueOrThrow({
        where: { id: dispute.id },
      });

      await tx.auditLog.create({
        data: {
          actorId: params.actorId,
          action: 'DISPUTE_ARBITRATED',
          moduleName: 'admin',
          targetId: dispute.id,
          metadataJson: {
            bookingId: booking.id,
            resolutionType: params.resolutionType,
            poolAmount,
          },
        },
      });

      const disputeParties = Array.from(new Set([booking.guestId, hostId]));
      const disputeNotifs = disputeParties.map((uid) => ({
        userId: uid,
        type: 'DISPUTE_RESOLVED',
        titleAr: 'صدر قرار التحكيم وإغلاق ملف النزاع',
        bodyAr:
          params.resolutionType === DisputeResolutionType.FULL_REFUND_TO_GUEST
            ? 'أصدر فريق رحال قراره برد كامل المستحقات المحجوزة بالضمان للضيف وإغلاق النزاع.'
            : params.resolutionType === DisputeResolutionType.RELEASE_TO_HOST
              ? 'أصدر فريق رحال قراره بتحرير المستحقات والتعويض المقرر للمُضيف وإغلاق النزاع.'
              : 'أصدر فريق رحال قراره بتسوية النزاع مناصفةً (50/50) بين الطرفين وإغلاق الملف.',
        actionUrl: `/bookings/${booking.id}/active`,
        bookingId: booking.id,
        propertyId: booking.propertyId,
        isPinned: true,
      }));
      if (disputeNotifs.length > 0) {
        await tx.notification.createMany({ data: disputeNotifs });
      }

      return resolved;
    });
  }

  /**
   * استرجاع قيود دفتر الأستاذ المحاسبي وقائمة طلبات السحب والإيداع المالي
   */
  async getFinancialLedgerAndPayouts(): Promise<{
    ledgerEntries: Array<LedgerEntry & { user: User }>;
    payoutRequests: Array<PayoutRequest & { host: User; processedBy?: User | null }>;
    depositRequests?: Array<
      WalletDepositRequest & { user?: User | null; processedBy?: User | null }
    >;
    bookingEscrowSummaries?: Array<Record<string, any>>;
  }> {
    const [ledgerEntries, payoutRequests, depositRequests, recentBookings] =
          await Promise.all([
            this.prisma.ledgerEntry.findMany({
              orderBy: { createdAt: 'desc' },
              take: 200,
              include: { user: true },
            }),
            this.prisma.payoutRequest.findMany({
              orderBy: { createdAt: 'desc' },
              take: 200,
              include: { host: true, processedBy: true },
            }),
            this.prisma.walletDepositRequest.findMany({
              orderBy: { createdAt: 'desc' },
              take: 200,
              include: { user: true, processedBy: true },
            }),
            this.prisma.booking.findMany({
              orderBy: { createdAt: 'desc' },
              take: 100,
              include: {
                guest: true,
                property: { include: { host: true } },
              },
            }),
          ]);

        const bookingEscrowSummaries = recentBookings.map((b) => {
          const grossRentEgp = Number(b.grossRent || 0);
          const netRentEgp = Number(b.netHostRent || 0);
          const securityDepositEgp = Number(b.securityDeposit || 0);
          const platformFeeEgp = Number(b.platformFee || 0);
          const rentHeld =
            b.rentEscrowStatus === RentEscrowStatus.AUTHORIZED_HOLD ||
            b.rentEscrowStatus === RentEscrowStatus.CAPTURED_IN_ESCROW ||
            b.rentEscrowStatus === RentEscrowStatus.FROZEN_FOR_DISPUTE
              ? grossRentEgp
              : 0;
          const depositHeld =
            b.depositHoldStatus === DepositHoldStatus.AUTHORIZED_HOLD ||
            b.depositHoldStatus === DepositHoldStatus.FROZEN_FOR_DISPUTE
              ? securityDepositEgp
              : 0;
          return {
            id: b.id,
            bookingId: b.id,
            propertyTitle: b.property.title,
            hostId: b.property.hostId,
            hostName: b.property.host.fullName,
            guestId: b.guestId,
            guestName: b.guest.fullName,
            grossRentEgp,
            netRentEgp,
            securityDepositEgp,
            platformFeeEgp,
            totalEscrowHoldEgp: Number((rentHeld + depositHeld).toFixed(2)),
            bookingStatus: b.status,
            depositStatus: b.depositHoldStatus,
            rentEscrowStatus: b.rentEscrowStatus,
            paymentMethod: b.paymentMethod || 'WALLET_ESCROW',
            createdAt: b.createdAt.toISOString(),
          };
        });

        return {
          ledgerEntries,
          payoutRequests,
          depositRequests,
          bookingEscrowSummaries,
        };
  }

  /**
   * استرجاع قائمة طلبات إيداع وشحن المحافظ
   */
  async listDepositRequests(): Promise<
    Array<WalletDepositRequest & { user?: User | null; processedBy?: User | null }>
  > {
    return this.prisma.walletDepositRequest.findMany({
          include: { user: true, processedBy: true },
          orderBy: { createdAt: 'desc' },
          take: 200,
        });
  }

  /**
   * البت في طلب إيداع رصيد في المحفظة (قبول وتحويل الرصيد فعلياً أو رفض)
   */
  async decideDepositRequest(params: {
    actorId: string;
    depositId: string;
    decision: 'APPROVE' | 'REJECT';
    adminNotes?: string;
    transactionRef?: string;
  }): Promise<
    WalletDepositRequest & { user?: User | null; processedBy?: User | null }
  > {
    return this.prisma.$transaction(
      async (tx) => {
        const deposit = await tx.walletDepositRequest.findUnique({
          where: { id: params.depositId },
          include: { user: true },
        });
        if (!deposit) {
          throw AppDomainException.notFound({
            errorCode: 'ADMIN_DEPOSIT_NOT_FOUND',
            messageAr: 'طلب الإيداع غير موجود في قاعدة البيانات',
            messageEn: 'WalletDepositRequest record was not found',
            moduleName: 'admin',
            useCaseName: 'decideDepositRequest',
          });
        }

        if (deposit.status !== PayoutStatus.PENDING) {
          throw AppDomainException.conflict({
            errorCode: 'DEPOSIT_ALREADY_DECIDED',
            messageAr: 'تم البت في طلب الإيداع هذا مسبقاً ولا يمكن إعادة تنفيذه',
            messageEn: 'Deposit request has already been processed',
            moduleName: 'admin',
            useCaseName: 'decideDepositRequest',
          });
        }

        const nextStatus =
          params.decision === 'APPROVE'
            ? PayoutStatus.PAID
            : PayoutStatus.REJECTED;

        const claim = await tx.walletDepositRequest.updateMany({
          where: { id: deposit.id, status: PayoutStatus.PENDING },
          data: {
            status: nextStatus,
            adminNotes: params.adminNotes || null,
            transactionRef:
              params.transactionRef || deposit.transactionRef || null,
            processedById: params.actorId,
            processedAt: new Date(),
          },
        });
        if (claim.count === 0) {
          throw AppDomainException.conflict({
            errorCode: 'DEPOSIT_ALREADY_DECIDED',
            messageAr: 'تم البت في طلب الإيداع هذا مسبقاً ولا يمكن إعادة تنفيذه',
            messageEn: 'Deposit request has already been processed',
            moduleName: 'admin',
            useCaseName: 'decideDepositRequest',
          });
        }

        const depositAmount = Number(deposit.amountEgp);
        let balanceAfterEgp: number | null = null;

        if (params.decision === 'APPROVE') {
          const updatedUser = await tx.user.update({
            where: { id: deposit.userId },
            data: {
              availableWalletBalance: {
                increment: deposit.amountEgp,
              },
            },
          });
          balanceAfterEgp = Number(updatedUser.availableWalletBalance);

          await tx.ledgerEntry.create({
            data: {
              userId: deposit.userId,
              type: LedgerEntryType.WALLET_DEPOSIT,
              direction: LedgerDirection.CREDIT,
              amountEgp: deposit.amountEgp,
              balanceAfterEgp,
              descriptionAr: `إيداع رصيد في المحفظة (+${depositAmount.toLocaleString('ar-EG')} ج.م) عبر ${deposit.method} (${deposit.senderIdentifier})`,
            },
          });

          await tx.auditLog.create({
            data: {
              actorId: params.actorId,
              action: 'DEPOSIT_APPROVE',
              moduleName: 'finances',
              targetId: deposit.id,
              metadataJson: {
                depositId: deposit.id,
                userId: deposit.userId,
                userName: deposit.user?.fullName || null,
                amountEgp: depositAmount,
                method: deposit.method,
                senderIdentifier: deposit.senderIdentifier,
                balanceAfterEgp,
                transactionRef: params.transactionRef || null,
                adminNotes: params.adminNotes || null,
              },
            },
          });

          await tx.notification.create({
            data: {
              userId: deposit.userId,
              type: 'WALLET_DEPOSIT_APPROVED',
              titleAr: `تم تنفيذ طلب الإيداع وإضافة الرصيد (+${depositAmount.toLocaleString('ar-EG')} ج.م) ✓`,
              bodyAr: `تمت إضافة مبلغ ${depositAmount.toLocaleString('ar-EG')} ج.م إلى رصيدك المتاح في المحفظة بنجاح.${params.transactionRef ? ` رقم المرجع: ${params.transactionRef}` : ''}`,
              actionUrl: '/wallet',
              isPinned: true,
            },
          });
        } else {
          await tx.auditLog.create({
            data: {
              actorId: params.actorId,
              action: 'DEPOSIT_REJECT',
              moduleName: 'finances',
              targetId: deposit.id,
              metadataJson: {
                depositId: deposit.id,
                userId: deposit.userId,
                userName: deposit.user?.fullName || null,
                amountEgp: depositAmount,
                method: deposit.method,
                senderIdentifier: deposit.senderIdentifier,
                adminNotes: params.adminNotes || null,
              },
            },
          });

          await tx.notification.create({
            data: {
              userId: deposit.userId,
              type: 'WALLET_DEPOSIT_REJECTED',
              titleAr: `تعذر تنفيذ طلب الإيداع (${depositAmount.toLocaleString('ar-EG')} ج.م)`,
              bodyAr: `لم يكتمل تنفيذ طلب الإيداع بمبلغ ${depositAmount.toLocaleString('ar-EG')} ج.م.${params.adminNotes ? ` السبب: ${params.adminNotes}` : ' يرجى التأكد من بيانات التحويل والمحاولة مجدداً.'}`,
              actionUrl: '/wallet',
              isPinned: true,
            },
          });
        }

        return tx.walletDepositRequest.findUniqueOrThrow({
          where: { id: deposit.id },
          include: { user: true, processedBy: true },
        });
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );
  }

  /**
   * البت في طلب سحب أرباح لمضيف وتحديث أرصدة المحفظة وتسجيل القيود المحاسبية وسجلات التدقيق
   */
  async decidePayoutRequest(params: {
    actorId: string;
    payoutId: string;
    decision: 'APPROVE' | 'REJECT';
    adminNotes?: string;
    transactionRef?: string;
    receiptUrl?: string;
  }): Promise<PayoutRequest> {
    return this.prisma.$transaction(async (tx) => {
      // [خطوة 1] قراءة طلب السحب بتعقيد O(1) والتحقق من بقائه في حالة PENDING لمنع الصرف المكرر.
      const payout = await tx.payoutRequest.findUniqueOrThrow({
        where: { id: params.payoutId },
        include: { host: true },
      });

      if (payout.status !== PayoutStatus.PENDING) {
        throw AppDomainException.conflict({
          errorCode: 'PAYOUT_ALREADY_PROCESSED',
          messageAr: 'تم البت في طلب السحب هذا مسبقاً ولا يمكن إعادة تنفيذه',
          messageEn: 'Payout request has already been processed',
          moduleName: 'admin',
          useCaseName: 'decidePayoutRequest',
        });
      }

      // [خطوة 2] ترقية حالة الطلب ذرياً عبر updateMany المشروط بحالة PENDING لضمان عدم التنافس المتزامن.
      const nextStatus =
        params.decision === 'APPROVE'
          ? PayoutStatus.PAID
          : PayoutStatus.REJECTED;

      const claimedPayout = await tx.payoutRequest.updateMany({
        where: { id: payout.id, status: PayoutStatus.PENDING },
        data: {
          status: nextStatus,
          adminNotes: params.adminNotes || null,
          transactionRef: params.transactionRef || payout.transactionRef || null,
          receiptUrl: params.receiptUrl || payout.receiptUrl || null,
          processedById: params.actorId,
          processedAt: new Date(),
        },
      });
      if (claimedPayout.count === 0) {
        throw AppDomainException.conflict({
          errorCode: 'PAYOUT_ALREADY_PROCESSED',
          messageAr: 'تم البت في طلب السحب هذا مسبقاً ولا يمكن إعادة تنفيذه',
          messageEn: 'Payout request has already been processed',
          moduleName: 'admin',
          useCaseName: 'decidePayoutRequest',
        });
      }

      // [خطوة 3] تسوية الأرصدة وتثبيت القيود المحاسبية غير القابلة للتعديل عند الاعتماد أو الرفض.
      const payoutAmount = Number(payout.amountEgp);

      if (params.decision === 'APPROVE') {
        await tx.user.update({
          where: { id: payout.hostId },
          data: {
            withdrawnBalance: {
              increment: payoutAmount,
            },
          },
        });
      } else {
        const updatedHost = await tx.user.update({
          where: { id: payout.hostId },
          data: {
            availableWalletBalance: {
              increment: payoutAmount,
            },
          },
        });

        await tx.ledgerEntry.create({
          data: {
            userId: payout.hostId,
            type: LedgerEntryType.HOLD_VOID,
            direction: LedgerDirection.CREDIT,
            amountEgp: payout.amountEgp,
            balanceAfterEgp: Number(updatedHost.availableWalletBalance),
            descriptionAr: `استرداد مبلغ طلب سحب غير مكتمل (${payoutAmount.toLocaleString('ar-EG')} ج.م) إلى رصيد المحفظة المتاح${params.adminNotes ? ` - ملاحظة: ${params.adminNotes}` : ''}`,
          },
        });
      }

      const updated = await tx.payoutRequest.findUniqueOrThrow({
        where: { id: payout.id },
      });

      await tx.auditLog.create({
        data: {
          actorId: params.actorId,
          action: `PAYOUT_${params.decision}`,
          moduleName: 'finances',
          targetId: payout.id,
          metadataJson: {
            userId: payout.hostId,
            hostId: payout.hostId,
            userName: payout.host?.fullName || null,
            amountEgp: Number(payout.amountEgp),
            method: payout.method,
            accountIdentifier: payout.accountIdentifier,
            transactionRef: params.transactionRef || null,
            adminNotes: params.adminNotes || null,
          },
        },
      });

      await tx.notification.create({
        data: {
          userId: payout.hostId,
          type:
            params.decision === 'APPROVE'
              ? 'PAYOUT_APPROVED'
              : 'PAYOUT_REJECTED',
          titleAr:
            params.decision === 'APPROVE'
              ? `تم تنفيذ طلب السحب وتحويل المبلغ (${payoutAmount.toLocaleString('ar-EG')} ج.م) ✓`
              : `تعذر تنفيذ طلب السحب وإعادة المبلغ للمحفظة (${payoutAmount.toLocaleString('ar-EG')} ج.م)`,
          bodyAr:
            params.decision === 'APPROVE'
              ? `تم تحويل مبلغ ${payoutAmount.toLocaleString('ar-EG')} ج.م إلى (${payout.accountIdentifier}) بنجاح.${params.transactionRef ? ` رقم المرجع: ${params.transactionRef}` : ''}`
              : params.adminNotes || 'تمت إعادة المبلغ بالكامل إلى رصيدك المتاح، يرجى مراجعة بيانات الحساب والمحاولة مجدداً.',
          actionUrl: '/wallet',
          isPinned: true,
        },
      });

      return updated;
    });
}

  /**
   * استرجاع الاستفسارات والرسائل التي تم تمييزها كرسائل مشبوهة
   */
  async listFlaggedInquiries(): Promise<
    Array<BookingInquiry & { sender: User; receiver: User; property: Property }>
  > {
    return this.prisma.bookingInquiry.findMany({
          where: { isFlagged: true },
          orderBy: { createdAt: 'desc' },
          take: 100,
          include: {
            sender: true,
            receiver: true,
            property: true,
          },
        });
  }

  /**
   * استرجاع كامل سياق المحادثة بين طرفين حول وحدة سكنية للإدارة
   */
  async listInquiryThread(
    propertyId: string,
    senderId: string,
    receiverId?: string,
  ): Promise<
    Array<BookingInquiry & { sender: User; receiver: User; property: Property }>
  > {
    return this.prisma.bookingInquiry.findMany({
          where: {
            propertyId,
            OR: receiverId
              ? [
                  { senderId, receiverId },
                  { senderId: receiverId, receiverId: senderId },
                ]
              : [{ senderId }, { receiverId: senderId }],
          },
          orderBy: { createdAt: 'asc' },
          include: {
            sender: true,
            receiver: true,
            property: true,
          },
        });
  }

  /**
   * تنفيذ إجراء إداري ذري على رسالة شات محظورة وتوثيق ذلك في سجل التدقيق
   */
  async takeFlaggedInquiryAction(params: {
    actorId: string;
    inquiryId: string;
    action:
      | 'REVIEWED'
      | 'DISMISSED'
      | 'WARN_USER'
      | 'SUSPEND_USER'
      | 'SUSPEND_LISTING';
    notes?: string;
  }): Promise<any> {
    const result = await this.prisma.$transaction(async (tx) => {
          const inq = await tx.bookingInquiry.findUnique({
            where: { id: params.inquiryId },
            include: { sender: true, property: true },
          });
          if (!inq) {
            throw AppDomainException.notFound({
              errorCode: 'FLAGGED_INQUIRY_NOT_FOUND',
              messageAr: 'التنبيه الأمني المطلوب غير موجود',
              messageEn: 'Flagged inquiry alert not found',
              moduleName: 'admin',
              useCaseName: 'takeFlaggedInquiryAction',
            });
          }

          const reviewStatus =
            params.action === 'DISMISSED'
              ? 'DISMISSED'
              : params.action === 'REVIEWED'
                ? 'REVIEWED'
                : 'ACTION_TAKEN';
          const cleanNotes = params.notes?.trim() || null;
          const now = new Date();

          const updated = await tx.bookingInquiry.update({
            where: { id: inq.id },
            data: {
              reviewStatus,
              reviewedById: params.actorId,
              reviewedAt: now,
              adminAction: params.action,
              adminNotes: cleanNotes,
            },
          });

          if (params.action === 'WARN_USER') {
            await tx.notification.create({
              data: {
                userId: inq.senderId,
                type: 'ADMIN_WARNING',
                titleAr: 'تحذير أمني إداري بخصوص سياسة المحادثات ⚠️',
                bodyAr:
                  cleanNotes ||
                  'تم رصد محاولة لمشاركة بيانات تواصل أو دفع خارج منصة رحال. يرجى الالتزام بقواعد المنصة تجنباً لتعليق الحساب.',
                actionUrl: '/notifications',
                propertyId: inq.propertyId,
                isPinned: true,
              },
            });
            await tx.auditLog.create({
              data: {
                actorId: params.actorId,
                action: 'USER_WARNING_SENT',
                moduleName: 'admin',
                targetId: inq.senderId,
                metadataJson: { inquiryId: inq.id, notes: cleanNotes },
              },
            });
          } else if (params.action === 'SUSPEND_USER') {
            const targetSender = await tx.user.findUnique({
              where: { id: inq.senderId },
              select: { id: true, role: true },
            });
            if (
              inq.senderId === params.actorId ||
              targetSender?.role === UserRole.SUPER_ADMIN
            ) {
              throw AppDomainException.forbidden({
                errorCode: 'SUPER_ADMIN_SUSPENSION_FORBIDDEN',
                messageAr:
                  'غير مصرح بتعليق حساب مدير تنفيذي أو حسابك الشخصي من خلال مراجعة الاستفسارات',
                messageEn:
                  'Cannot suspend a SUPER_ADMIN account or yourself via flagged inquiry action',
                moduleName: 'admin',
                useCaseName: 'takeFlaggedInquiryAction',
              });
            }
            await tx.user.update({
              where: { id: inq.senderId },
              data: {
                isActive: false,
                accountStatus: 'SUSPENDED',
              },
            });
            await tx.notification.create({
              data: {
                userId: inq.senderId,
                type: 'ACCOUNT_SUSPENDED',
                titleAr: 'تم تعليق حسابك مؤقتاً بسبب مخالفة سياسة الأمان 🚫',
                bodyAr:
                  cleanNotes ||
                  'تم رصد مخالفة متكررة لقواعد التواصل الآمن عبر المنصة.',
                actionUrl: '/auth',
                isPinned: true,
              },
            });
            await tx.auditLog.create({
              data: {
                actorId: params.actorId,
                action: 'USER_GOVERNANCE_UPDATED',
                moduleName: 'admin',
                targetId: inq.senderId,
                metadataJson: {
                  inquiryId: inq.id,
                  isActive: false,
                  accountStatus: 'SUSPENDED',
                  reason: cleanNotes,
                },
              },
            });
          } else if (params.action === 'SUSPEND_LISTING') {
            await tx.property.update({
              where: { id: inq.propertyId },
              data: {
                isActive: false,
                isApproved: false,
                moderationStatus: 'REJECTED',
                moderationNotes:
                  cleanNotes ||
                  'تم إيقاف الإعلان لمخالفة سياسة التواصل الآمن عبر المنصة',
              },
            });
            if (inq.property?.hostId) {
              await tx.notification.create({
                data: {
                  userId: inq.property.hostId,
                  type: 'PROPERTY_MODERATED',
                  titleAr: 'تم تعليق عرض الوحدة السكنية مؤقتاً ⚠️',
                  bodyAr:
                    cleanNotes ||
                    `تم إيقاف وحدة "${inq.property.title}" مؤقتاً لمراجعة تنبيه أمان المحادثات.`,
                  actionUrl: `/properties/${inq.propertyId}`,
                  propertyId: inq.propertyId,
                  isPinned: true,
                },
              });
            }
            await tx.auditLog.create({
              data: {
                actorId: params.actorId,
                action: 'PROPERTY_MODERATED',
                moduleName: 'admin',
                targetId: inq.propertyId,
                metadataJson: {
                  inquiryId: inq.id,
                  isActive: false,
                  moderationStatus: 'REJECTED',
                  notes: cleanNotes,
                },
              },
            });
          }

          await tx.auditLog.create({
            data: {
              actorId: params.actorId,
              action: 'FLAGGED_INQUIRY_ACTION_TAKEN',
              moduleName: 'admin',
              targetId: inq.id,
              metadataJson: {
                inquiryId: inq.id,
                action: params.action,
                senderId: inq.senderId,
                propertyId: inq.propertyId,
                notes: cleanNotes,
              },
            },
          });

          return updated;
        });

        return {
          success: true,
          id: result.id,
          reviewStatus: result.reviewStatus,
          adminAction: result.adminAction,
          adminNotes: result.adminNotes,
          reviewedById: result.reviewedById,
          reviewedAt: result.reviewedAt?.toISOString() || new Date().toISOString(),
        };
  }

  /**
   * حساب ملخص نقاط المخاطر والمخالفات والشكاوى لمستخدم معين (للإدارة فقط)
   */
  async computeUserRiskSummary(userId: string) {
    const [user, flaggedChatCount, disputesCount, warningsCount] = await Promise.all([
          this.prisma.user.findUnique({ where: { id: userId } }),
          this.prisma.bookingInquiry.count({ where: { senderId: userId, isFlagged: true } }),
          this.prisma.dispute.count({
            where: {
              OR: [
                { initiatorId: userId },
                { booking: { guestId: userId } },
                { booking: { property: { hostId: userId } } },
              ],
            },
          }),
          this.prisma.auditLog.count({
            where: {
              targetId: userId,
              action: {
                in: [
                  'USER_WARNING_SENT',
                  'DIRECT_NOTIFICATION_SENT',
                  'ADMIN_DIRECT_NOTIFICATION',
                  'WARN_USER',
                  'USER_GOVERNANCE_UPDATED',
                ],
              },
            },
          }),
        ]);
        const isSuspended = user ? !user.isActive : false;
        const riskScore = Math.min(
          100,
          flaggedChatCount * 15 + disputesCount * 20 + warningsCount * 10 + (isSuspended ? 30 : 0),
        );
        const riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' =
          riskScore >= 60 || isSuspended
            ? 'CRITICAL'
            : riskScore >= 35
              ? 'HIGH'
              : riskScore >= 15
                ? 'MEDIUM'
                : 'LOW';
        return {
          flaggedChatCount,
          disputesCount,
          warningsCount,
          riskScore,
          riskLevel,
          isSuspended,
        };
  }

  /**
   * استرجاع الملف الأمني الكامل للمستخدم شامل المخالفات والنزاعات وسجل العقوبات
   */
  async getUserRiskDossier(userId: string) {
    const [user, riskSummary, flaggedInquiries, disputes, adminActions] = await Promise.all([
          this.prisma.user.findUnique({ where: { id: userId } }),
          this.computeUserRiskSummary(userId),
          this.prisma.bookingInquiry.findMany({
            where: { senderId: userId, isFlagged: true },
            orderBy: { createdAt: 'desc' },
            include: { sender: true, receiver: true, property: true },
          }),
          this.prisma.dispute.findMany({
            where: {
              OR: [
                { initiatorId: userId },
                { booking: { guestId: userId } },
                { booking: { property: { hostId: userId } } },
              ],
            },
            orderBy: { createdAt: 'desc' },
            include: { booking: { include: { property: true, guest: true } }, initiator: true },
          }),
          this.prisma.auditLog.findMany({
            where: { targetId: userId },
            orderBy: { createdAt: 'desc' },
            include: { actor: true },
          }),
        ]);
        return {
          user,
          riskSummary,
          flaggedInquiries: flaggedInquiries as any,
          disputes,
          adminActions,
        };
  }

  /**
   * استرجاع الملف الشامل ٣٦٠ درجة للمستخدم (الهوية، صور البطاقة، العقارات، الحجوزات، العقود، المحفظة، النزاعات، وسجل الإدارة)
   */
  async getUserFullDossier(userId: string) {
    const isUuid =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            userId,
          );
        const user = await this.prisma.user.findUnique({
          where: isUuid ? { id: userId } : { firebaseUid: userId },
          include: { kycVerification: true },
        });
        if (!user) {
          return null;
        }

        const [
          riskSummary,
          flaggedInquiries,
          disputes,
          adminActions,
          properties,
          bookingsAsGuest,
          bookingsAsHost,
          payoutRequests,
          ledgerEntries,
          depositClaims,
          pgNotifications,
        ] = await Promise.all([
          this.computeUserRiskSummary(user.id),
          this.prisma.bookingInquiry.findMany({
            where: { senderId: user.id, isFlagged: true },
            orderBy: { createdAt: 'desc' },
            include: { sender: true, receiver: true, property: true },
          }),
          this.prisma.dispute.findMany({
            where: {
              OR: [
                { initiatorId: user.id },
                { booking: { guestId: user.id } },
                { booking: { property: { hostId: user.id } } },
              ],
            },
            orderBy: { createdAt: 'desc' },
            include: {
              booking: { include: { property: true, guest: true, digitalContract: true } },
              initiator: true,
            },
          }),
          this.prisma.auditLog.findMany({
            where: { targetId: user.id },
            orderBy: { createdAt: 'desc' },
            include: { actor: true },
          }),
          this.prisma.property.findMany({
            where: { hostId: user.id },
            orderBy: { createdAt: 'desc' },
            include: { images: { orderBy: { sortOrder: 'asc' } } },
          }),
          this.prisma.booking.findMany({
            where: { guestId: user.id },
            orderBy: { createdAt: 'desc' },
            include: { property: { include: { host: true } }, digitalContract: true, dispute: true },
          }),
          this.prisma.booking.findMany({
            where: { property: { hostId: user.id } },
            orderBy: { createdAt: 'desc' },
            include: { property: true, guest: true, digitalContract: true, dispute: true },
          }),
          this.prisma.payoutRequest.findMany({
            where: { hostId: user.id },
            orderBy: { createdAt: 'desc' },
          }),
          this.prisma.ledgerEntry.findMany({
            where: { userId: user.id },
            orderBy: { createdAt: 'desc' },
            take: 100,
          }),
          this.prisma.depositClaim.findMany({
            where: { OR: [{ hostId: user.id }, { guestId: user.id }] },
            orderBy: { createdAt: 'desc' },
            include: {
              booking: { include: { property: true, guest: true } },
            },
          }),
          this.prisma.notification.findMany({
            where: { userId: user.id },
            orderBy: { createdAt: 'desc' },
            take: 50,
          }),
        ]);

        const mergedNotifs = pgNotifications;

        return {
          user,
          riskSummary,
          flaggedInquiries,
          disputes,
          adminActions,
          properties,
          bookingsAsGuest,
          bookingsAsHost,
          payoutRequests,
          ledgerEntries,
          depositClaims,
          notifications: mergedNotifs,
        };
  }

  /**
   * البحث الموحد الشامل للإدارة (مستخدمون، حجوزات، عقود، محاضر شرطة ونزاعات)
   */
  async globalAdminLookup(query: string) {
    const q = String(query || '').trim();
        if (!q) {
          return {
            query: '',
            users: [],
            properties: [],
            bookings: [],
            disputes: [],
            hashVerification: null,
          };
        }

        const [dbUsers, dbProperties, dbBookings, dbDisputes] = await Promise.all([
          this.prisma.user.findMany({
            where: {
              OR: [
                { fullName: { contains: q, mode: 'insensitive' } },
                { email: { contains: q, mode: 'insensitive' } },
                { phoneNumber: { contains: q, mode: 'insensitive' } },
                { kycVerification: { nationalIdMasked: { contains: q, mode: 'insensitive' } } },
              ],
            },
            include: { kycVerification: true },
            take: 15,
          }),
          this.prisma.property.findMany({
            where: {
              OR: [
                { title: { contains: q, mode: 'insensitive' } },
                { safeZoneName: { contains: q, mode: 'insensitive' } },
                { governorate: { contains: q, mode: 'insensitive' } },
                { city: { contains: q, mode: 'insensitive' } },
                { host: { fullName: { contains: q, mode: 'insensitive' } } },
              ],
            },
            include: { host: true },
            take: 15,
          }),
          this.prisma.booking.findMany({
            where: {
              OR: [
                { property: { title: { contains: q, mode: 'insensitive' } } },
                { guest: { fullName: { contains: q, mode: 'insensitive' } } },
                { property: { host: { fullName: { contains: q, mode: 'insensitive' } } } },
              ],
            },
            include: {
              property: { include: { host: true } },
              guest: true,
              digitalContract: true,
            },
            take: 15,
          }),
          this.prisma.dispute.findMany({
            where: {
              OR: [
                { description: { contains: q, mode: 'insensitive' } },
                { reasonCode: { contains: q, mode: 'insensitive' } },
              ],
            },
            include: {
              booking: { include: { property: { include: { host: true } }, guest: true } },
              initiator: true,
            },
            take: 15,
          }),
        ]);

        return {
          query: q,
          users: dbUsers,
          properties: dbProperties,
          bookings: dbBookings,
          disputes: dbDisputes,
          hashVerification: null,
        };
  }

  /**
   * استرجاع أحدث سجلات تدقيق العمليات الإدارية
   */
  async listAuditLogs(): Promise<Array<AuditLog & { actor: User | null }>> {
    return this.prisma.auditLog.findMany({
          orderBy: { createdAt: 'desc' },
          take: 100,
          include: { actor: true },
        });
  }

  /**
   * استرجاع الإعدادات والسياسات المالية للمنصة من قاعدة البيانات مع دمج القيم الافتراضية
   */
  async getFinancialConfig(): Promise<PlatformFinancialConfig> {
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
        const defaults = DEFAULT_FINANCIAL_CONFIG;
        return {
          ...defaults,
          ...config,
          contractTitleAr: config.contractTitleAr ?? defaults.contractTitleAr,
          contractLawReferenceAr:
            config.contractLawReferenceAr ?? defaults.contractLawReferenceAr,
          contractPreambleAr:
            config.contractPreambleAr ?? defaults.contractPreambleAr,
          contractClauses: config.contractClauses ?? defaults.contractClauses,
          defaultInstapayHandle:
            config.defaultInstapayHandle ?? defaults.defaultInstapayHandle,
          defaultVodafoneCashPhone:
            config.defaultVodafoneCashPhone ?? defaults.defaultVodafoneCashPhone,
          defaultOrangeCashPhone:
            config.defaultOrangeCashPhone ?? defaults.defaultOrangeCashPhone,
          defaultEtisalatCashPhone:
            config.defaultEtisalatCashPhone ?? defaults.defaultEtisalatCashPhone,
          defaultWePayPhone:
            config.defaultWePayPhone ?? defaults.defaultWePayPhone,
          inspectionWindowMinutes:
            config.inspectionWindowMinutes ?? defaults.inspectionWindowMinutes,
          hostApprovalTimeoutMinutes:
            config.hostApprovalTimeoutMinutes ??
            defaults.hostApprovalTimeoutMinutes,
        } as any;
  }

  /**
   * تحديث الإعدادات والسياسات المالية للمنصة وحفظ سجل التدقيق الإداري
   */
  async updateFinancialConfig(
    actorId: string,
    data: any,
  ): Promise<PlatformFinancialConfig> {
    const updated = await this.prisma.platformFinancialConfig.upsert({
          where: { id: 'default' },
          update: {
            ...data,
            updatedById: actorId,
          },
          create: {
            id: 'default',
            ...data,
            updatedById: actorId,
          },
        });

        await this.prisma.auditLog.create({
          data: {
            actorId,
            action: 'UPDATE_PLATFORM_FINANCIAL_CONFIG',
            moduleName: 'admin',
            targetId: 'default',
            metadataJson: data as Prisma.InputJsonValue,
          },
        });

        return {
          ...DEFAULT_FINANCIAL_CONFIG,
          ...updated,
        } as any;
  }

  /**
   * استرجاع كافة كوبونات الخصم الترويجية
   */
  async listCoupons(): Promise<PromoCoupon[]> {
    return this.prisma.promoCoupon.findMany({
          orderBy: { createdAt: 'desc' },
          take: 100,
        });
  }

  /**
   * إنشاء كود خصم جديد مع التحقق من عدم التكرار وتسجيل حركة التدقيق
   */
  async createCoupon(
    actorId: string,
    data: {
      code: string;
      descriptionAr: string;
      discountType: string;
      discountValue: number;
      maxUses?: number;
      validFrom?: string | Date;
      validUntil?: string | Date;
      isActive?: boolean;
    },
  ): Promise<PromoCoupon> {
    const cleanCode = data.code.trim().toUpperCase();
        const existing = await this.prisma.promoCoupon.findUnique({
          where: { code: cleanCode },
        });
        if (existing) {
          throw AppDomainException.badRequest({
            errorCode: 'COUPON_ALREADY_EXISTS',
            messageAr: 'كود الكوبون موجود بالفعل؛ يرجى اختيار كود آخر',
            messageEn: 'Promo coupon with this code already exists',
            moduleName: 'admin',
            useCaseName: 'createCoupon',
          });
        }

        const created = await this.prisma.promoCoupon.create({
          data: {
            code: cleanCode,
            descriptionAr: data.descriptionAr.trim(),
            discountType: data.discountType || 'PERCENTAGE',
            discountValue: Number(data.discountValue),
            maxUses: data.maxUses !== undefined ? Number(data.maxUses) : 0,
            validFrom: data.validFrom ? new Date(data.validFrom) : new Date(),
            validUntil: data.validUntil
              ? new Date(data.validUntil)
              : new Date(Date.now() + 365 * 86400000),
            isActive: data.isActive !== false,
            createdById: actorId,
          },
        });

        await this.prisma.auditLog.create({
          data: {
            actorId,
            action: 'CREATE_PROMO_COUPON',
            moduleName: 'admin',
            targetId: created.id,
            metadataJson: {
              code: created.code,
              discountValue: Number(created.discountValue),
              discountType: created.discountType,
            },
          },
        });

        return created;
  }

  /**
   * تحديث بيانات وصلاحية كوبون الخصم
   */
  async updateCoupon(
    actorId: string,
    id: string,
    data: {
      descriptionAr?: string;
      discountType?: string;
      discountValue?: number;
      maxUses?: number;
      validFrom?: string | Date;
      validUntil?: string | Date;
      isActive?: boolean;
    },
  ): Promise<PromoCoupon> {
    const updated = await this.prisma.promoCoupon.update({
          where: { id },
          data: {
            ...(data.descriptionAr && { descriptionAr: data.descriptionAr.trim() }),
            ...(data.discountType && { discountType: data.discountType }),
            ...(data.discountValue !== undefined && {
              discountValue: Number(data.discountValue),
            }),
            ...(data.maxUses !== undefined && {
              maxUses: Number(data.maxUses),
            }),
            ...(data.validFrom && { validFrom: new Date(data.validFrom) }),
            ...(data.validUntil && { validUntil: new Date(data.validUntil) }),
            ...(data.isActive !== undefined && { isActive: data.isActive }),
          },
        });

        await this.prisma.auditLog.create({
          data: {
            actorId,
            action: 'UPDATE_PROMO_COUPON',
            moduleName: 'admin',
            targetId: id,
            metadataJson: data as Prisma.InputJsonValue,
          },
        });

        return updated;
  }

  /**
   * حذف كوبون خصم ترويجي وتوثيق الحدث في سجل التدقيق
   */
  async deleteCoupon(actorId: string, id: string): Promise<boolean> {
    const deleted = await this.prisma.promoCoupon.delete({
          where: { id },
        });

        await this.prisma.auditLog.create({
          data: {
            actorId,
            action: 'DELETE_PROMO_COUPON',
            moduleName: 'admin',
            targetId: id,
            metadataJson: { code: deleted.code },
          },
        });

        return true;
  }

  /**
   * استرجاع قائمة مطالبات التأمين مع بيانات الحجز والوحدة والمستأجر والمضيف
   */
  async listDepositClaims() {
    return this.prisma.depositClaim.findMany({
          orderBy: { createdAt: 'desc' },
          take: 100,
          include: {
            booking: {
              include: {
                property: true,
              },
            },
            host: true,
            guest: true,
          },
        });
  }

  /**
   * الفصل في مطالبة التأمين المالي وتوزيع المبالغ وتسجيل القيود المحاسبية وسجل التدقيق
   */
  async resolveDepositClaim(params: {
    actorId: string;
    claimId: string;
    decision: 'APPROVED_HOST_AWARD' | 'PARTIAL_SETTLEMENT' | 'REJECTED_REFUND_GUEST';
    resolvedAmountEgp?: number;
    adminNotes?: string;
  }): Promise<DepositClaim> {
    return this.prisma.$transaction(async (tx) => {
      // [خطوة 1] قفل صف الحجز تشاؤمياً (FOR UPDATE) لمنع تسوية مزدوجة متزامنة على نفس مطالبة التأمين.
      await tx.$queryRaw`
        SELECT b.id FROM bookings b
        INNER JOIN deposit_claims c ON c.booking_id = b.id
        WHERE c.id = ${params.claimId}::uuid
        FOR UPDATE
      `;
      const claim = await tx.depositClaim.findUniqueOrThrow({
        where: { id: params.claimId },
        include: {
          booking: {
            include: {
              property: true,
            },
          },
          host: true,
          guest: true,
        },
      });

      // [خطوة 2] التحقق من عدم إغلاق المطالبة أو تسوية التأمين مسبقاً (Idempotency / State Invariant).
      if (
        claim.status !== DepositClaimStatus.PENDING_REVIEW ||
        claim.booking.depositHoldStatus === DepositHoldStatus.CAPTURED_FOR_DAMAGES ||
        claim.booking.depositHoldStatus === DepositHoldStatus.PARTIALLY_DEDUCTED ||
        claim.booking.depositHoldStatus === DepositHoldStatus.AUTO_RELEASED
      ) {
        throw AppDomainException.conflict({
          errorCode: 'CLAIM_ALREADY_RESOLVED',
          messageAr: 'تم الفصل في مطالبة التأمين هذه أو تسوية التأمين مسبقاً',
          messageEn: 'Deposit claim or deposit has already been resolved',
          moduleName: 'admin',
          useCaseName: 'resolveDepositClaim',
        });
      }

      // [خطوة 3] قفل المستخدمين وحساب توزيع مبلغ التأمين المحتجز حصراً بين تعويض المضيف واسترداد الضيف.
      for (const uid of Array.from(new Set([claim.guestId, claim.hostId])).sort()) {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${uid}::uuid FOR UPDATE`;
      }
      const freshGuestClaim = await tx.user.findUniqueOrThrow({ where: { id: claim.guestId } });
      const freshHostClaim = await tx.user.findUniqueOrThrow({ where: { id: claim.hostId } });

      const securityDeposit = Math.max(0, Number(claim.booking.securityDeposit || 0));
      const claimedAmount = Math.max(0, Number(claim.claimedAmountEgp || 0));
      let hostAward = 0;
      let guestRefund = securityDeposit;
      let nextDepositHoldStatus: DepositHoldStatus = DepositHoldStatus.AUTO_RELEASED;

      if (params.decision === 'APPROVED_HOST_AWARD') {
        hostAward = Math.min(claimedAmount, securityDeposit);
        guestRefund = Math.max(0, securityDeposit - hostAward);
        nextDepositHoldStatus =
          guestRefund > 0
            ? DepositHoldStatus.PARTIALLY_DEDUCTED
            : DepositHoldStatus.CAPTURED_FOR_DAMAGES;
      } else if (params.decision === 'PARTIAL_SETTLEMENT') {
        const rawCustom = Number(params.resolvedAmountEgp ?? NaN);
        if (
          !Number.isFinite(rawCustom) ||
          rawCustom <= 0 ||
          rawCustom >= securityDeposit
        ) {
          throw AppDomainException.badRequest({
            errorCode: 'INVALID_PARTIAL_SETTLEMENT_AMOUNT',
            messageAr: `في التسوية الجزئية يجب إدخال مبلغ تعويض أكبر من 0 وأقل من كامل مبلغ التأمين (${securityDeposit} ج.م).`,
            messageEn: `Partial settlement requires resolvedAmountEgp strictly between 0 and ${securityDeposit}`,
            moduleName: 'admin',
            useCaseName: 'resolveDepositClaim',
          });
        }
        hostAward = Number(rawCustom.toFixed(2));
        guestRefund = Math.max(0, Number((securityDeposit - hostAward).toFixed(2)));
        nextDepositHoldStatus = DepositHoldStatus.PARTIALLY_DEDUCTED;
      } else {
        hostAward = 0;
        guestRefund = securityDeposit;
        nextDepositHoldStatus = DepositHoldStatus.AUTO_RELEASED;
      }

      const claimedRow = await tx.depositClaim.updateMany({
        where: { id: claim.id, status: DepositClaimStatus.PENDING_REVIEW },
        data: {
          status: params.decision as DepositClaimStatus,
          resolvedAmountEgp: hostAward,
          adminNotes: params.adminNotes || null,
          resolvedById: params.actorId,
          resolvedAt: new Date(),
        },
      });
      if (claimedRow.count === 0) {
        throw AppDomainException.conflict({
          errorCode: 'CLAIM_ALREADY_RESOLVED',
          messageAr: 'تم الفصل في مطالبة التأمين هذه مسبقاً',
          messageEn: 'Deposit claim has already been resolved',
          moduleName: 'admin',
          useCaseName: 'resolveDepositClaim',
        });
      }

      if (hostAward > 0) {
        const updatedHost = await tx.user.update({
          where: { id: claim.hostId },
          data: { availableWalletBalance: { increment: hostAward } },
        });
        await tx.ledgerEntry.create({
          data: {
            bookingId: claim.bookingId,
            userId: claim.hostId,
            type: LedgerEntryType.DEPOSIT_DAMAGE_CAPTURE,
            direction: LedgerDirection.CREDIT,
            amountEgp: hostAward,
            balanceAfterEgp: Number(updatedHost.availableWalletBalance),
            descriptionAr: `تعويض تلفيات من وديعة التأمين (${hostAward} ج.م) بقرار الإدارة العليا`,
          },
        });
      }

      const isMidStayActive =
        new Date(claim.booking.checkOutDate).getTime() > Date.now() &&
        !claim.booking.actualCheckOutAt;
      const isRentHeldOrFrozen =
        claim.booking.rentEscrowStatus === RentEscrowStatus.CAPTURED_IN_ESCROW ||
        claim.booking.rentEscrowStatus === RentEscrowStatus.FROZEN_FOR_DISPUTE;
      const shouldSettleRentNow = !isMidStayActive && isRentHeldOrFrozen;

      const totalGuestHold =
        (shouldSettleRentNow ? Number(claim.booking.grossRent || 0) : 0) +
        securityDeposit;
      const guestEscrowDec = Math.min(
        totalGuestHold,
        Math.max(0, Number(freshGuestClaim.escrowHeldBalance || 0)),
      );
      if (guestEscrowDec > 0) {
        await tx.user.update({
          where: { id: claim.guestId },
          data: { escrowHeldBalance: { decrement: guestEscrowDec } },
        });
      }

      if (guestRefund > 0) {
        const updatedGuest = await tx.user.update({
          where: { id: claim.guestId },
          data: { availableWalletBalance: { increment: guestRefund } },
        });
        await tx.ledgerEntry.create({
          data: {
            bookingId: claim.bookingId,
            userId: claim.guestId,
            type: LedgerEntryType.DEPOSIT_REFUND,
            direction: LedgerDirection.CREDIT,
            amountEgp: guestRefund,
            balanceAfterEgp: Number(updatedGuest.availableWalletBalance),
            descriptionAr: `رد وديعة التأمين المتبقية (${guestRefund} ج.م) بعد تسوية مطالبة التلفيات`,
          },
        });
      }

      const netHostRent = Number(claim.booking.netHostRent || 0);
      const platformFee = Number(claim.booking.platformFee || 0);
      let nextRentStatus = claim.booking.rentEscrowStatus;
      if (shouldSettleRentNow) {
        if (netHostRent > 0) {
          const hostEscrowDec = Math.min(
            netHostRent,
            Math.max(0, Number(freshHostClaim.escrowHeldBalance || 0)),
          );
          const updatedHostForRent = await tx.user.update({
            where: { id: claim.hostId },
            data: {
              availableWalletBalance: { increment: netHostRent },
              ...(hostEscrowDec > 0
                ? { escrowHeldBalance: { decrement: hostEscrowDec } }
                : {}),
            },
          });
          await tx.ledgerEntry.create({
            data: {
              bookingId: claim.bookingId,
              userId: claim.hostId,
              type: LedgerEntryType.RENT_RELEASE_TO_HOST,
              direction: LedgerDirection.CREDIT,
              amountEgp: netHostRent,
              balanceAfterEgp: Number(updatedHostForRent.availableWalletBalance),
              descriptionAr: `تحرير صافي الإيجار المحجوز (${netHostRent} ج.م) للمُضيف بالتزامن مع تسوية مطالبة التأمين`,
            },
          });
        }
        if (platformFee > 0) {
          const latestGuestClaim = await tx.user.findUniqueOrThrow({ where: { id: claim.guestId } });
          await tx.ledgerEntry.create({
            data: {
              bookingId: claim.bookingId,
              userId: claim.guestId,
              type: LedgerEntryType.PLATFORM_COMMISSION,
              direction: LedgerDirection.DEBIT,
              amountEgp: platformFee,
              balanceAfterEgp: Number(latestGuestClaim.availableWalletBalance),
              metadataJson: {
                settledFromEscrow: true,
                hostId: claim.hostId,
              } as Prisma.InputJsonValue,
              descriptionAr: `عمولة حماية المنصة المسددة من الضمان (${platformFee} ج.م)`,
            },
          });
        }
        nextRentStatus = RentEscrowStatus.RELEASED_TO_HOST;
      } else if (
        isMidStayActive &&
        nextRentStatus === RentEscrowStatus.FROZEN_FOR_DISPUTE
      ) {
        // عند انتهاء فحص مطالبة أثناء الإقامة، يعود إيجار الإقامة إلى حالة الاحتجاز النشط حتى المغادرة
        nextRentStatus = RentEscrowStatus.CAPTURED_IN_ESCROW;
      }

      await tx.booking.update({
        where: { id: claim.bookingId },
        data: {
          depositHoldStatus: nextDepositHoldStatus,
          rentEscrowStatus: nextRentStatus,
          status: isMidStayActive
            ? BookingStatus.CHECKED_IN
            : BookingStatus.COMPLETED,
        },
      });

      if (!isMidStayActive) {
        await tx.propertyAvailability.updateMany({
          where: { bookingId: claim.bookingId },
          data: { status: 'AVAILABLE', bookingId: null, lockedUntil: null },
        });
        await this.recomputePropertyCapacityInTx(tx, claim.booking.propertyId);
      }

      await tx.dispute.updateMany({
        where: {
          bookingId: claim.bookingId,
          status: { in: [DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW] },
        },
        data: {
          status:
            params.decision === 'REJECTED_REFUND_GUEST'
              ? DisputeStatus.RESOLVED_GUEST_REFUND
              : params.decision === 'APPROVED_HOST_AWARD'
                ? DisputeStatus.RESOLVED_HOST_RELEASE
                : DisputeStatus.RESOLVED_SPLIT_50_50,
          resolutionType:
            params.decision === 'REJECTED_REFUND_GUEST'
              ? DisputeResolutionType.FULL_REFUND_TO_GUEST
              : params.decision === 'APPROVED_HOST_AWARD'
                ? DisputeResolutionType.RELEASE_TO_HOST
                : DisputeResolutionType.SPLIT_50_50,
          adminNotes: params.adminNotes || 'تم البت في مطالبة التلفيات',
          resolvedById: params.actorId,
          resolvedAt: new Date(),
        },
      });

      const updated = await tx.depositClaim.findUniqueOrThrow({
        where: { id: claim.id },
      });

      await tx.auditLog.create({
        data: {
          actorId: params.actorId,
          action: `DEPOSIT_CLAIM_${params.decision}`,
          moduleName: 'admin',
          targetId: claim.id,
          metadataJson: {
            bookingId: claim.bookingId,
            hostAward,
            guestRefund,
          },
        },
      });

      return updated;
    });
}

  /**
   * بث إشعار عام للجمهور المستهدف أو شريحة محددة أو مجموعة مخصصة وحفظ سجل التدقيق
   */
  async broadcastNotification(params: {
    actorId: string;
    targetAudience?: string;
    targetUserId?: string;
    targetUserIds?: string[];
    titleAr: string;
    bodyAr: string;
    actionUrl?: string;
    type?: string;
    isPinned?: boolean;
  }): Promise<{ deliveredCount: number; recipientsCount: number; audience: string }> {
    const audience = (params.targetAudience || 'ALL').toUpperCase();
        const where: any = {
          isActive: true,
          accountStatus: { not: 'closed_by_user' },
        };

        if (audience === 'SINGLE_USER' && params.targetUserId?.trim()) {
          where.id = params.targetUserId.trim();
        } else if (audience === 'CUSTOM_GROUP') {
          const ids = (params.targetUserIds || [])
            .map((id) => id.trim())
            .filter(Boolean);
          where.id = { in: ids.length > 0 ? ids : ['00000000-0000-0000-0000-000000000000'] };
        } else if (audience === 'GUEST' || audience === 'GUESTS_ONLY') {
          where.role = UserRole.GUEST;
        } else if (audience === 'HOST' || audience === 'HOSTS_ONLY') {
          where.role = UserRole.HOST;
        } else if (audience === 'VERIFIED_USERS') {
          where.isKycVerified = true;
        } else if (audience === 'UNVERIFIED_USERS') {
          where.isKycVerified = false;
        } else if (audience === 'SPECIAL_CASE_USERS') {
          where.OR = [
            { specialCaseDocUrl: { not: null } },
            { specialCaseType: { not: null } },
          ];
        } else if (audience === 'STAFF') {
          where.role = UserRole.SUPER_ADMIN;
        }

        const users = await this.prisma.user.findMany({
          where,
          select: { id: true },
        });

        if (users.length > 0) {
          await this.prisma.notification.createMany({
            data: users.map((u) => ({
              userId: u.id,
              type: params.type || 'ADMIN_BROADCAST',
              titleAr: params.titleAr,
              bodyAr: params.bodyAr,
              actionUrl: params.actionUrl || '/',
              isPinned: params.isPinned ?? true,
            })),
          });
        }

        await this.prisma.auditLog.create({
          data: {
            actorId: params.actorId,
            action: 'ADMIN_BROADCAST_NOTIFICATION',
            moduleName: 'notifications',
            targetId: params.targetUserId || audience,
            metadataJson: {
              titleAr: params.titleAr,
              targetAudience: audience,
              count: users.length,
            },
          },
        });
        return {
          deliveredCount: users.length,
          recipientsCount: users.length,
          audience,
        };
  }

  /**
   * إرسال إشعار إداري مباشر لمستخدم محدد
   */
  async sendDirectNotification(params: {
    actorId: string;
    targetUserId: string;
    titleAr: string;
    bodyAr: string;
    actionUrl?: string;
    type?: string;
    isPinned?: boolean;
  }): Promise<{ success: boolean; deliveredTo: any; notification: any }> {
    const user = await this.prisma.user.findUnique({
          where: { id: params.targetUserId },
        });
        if (!user) {
          throw AppDomainException.notFound({
            errorCode: 'USER_NOT_FOUND',
            messageAr: 'المستخدم المستهدف غير موجود في النظام.',
            messageEn: 'Target user not found.',
            moduleName: 'admin',
            useCaseName: 'sendDirectNotification',
          });
        }
        const notif = await this.prisma.notification.create({
          data: {
            userId: user.id,
            type: params.type || 'ADMIN_DIRECT_MESSAGE',
            titleAr: params.titleAr,
            bodyAr: params.bodyAr,
            actionUrl: params.actionUrl || '/profile',
            isPinned: params.isPinned ?? true,
          },
        });
        await this.prisma.auditLog.create({
          data: {
            actorId: params.actorId,
            action: 'ADMIN_DIRECT_NOTIFICATION',
            moduleName: 'notifications',
            targetId: user.id,
            metadataJson: {
              titleAr: params.titleAr,
              targetUserName: user.fullName,
            },
          },
        });
        return {
          success: true,
          deliveredTo: {
            id: user.id,
            fullName: user.fullName,
            role: user.role,
            email: user.email,
            phone: user.phoneNumber,
          },
          notification: notif,
        };
  }

  private async recomputePropertyCapacityInTx(
    tx: Prisma.TransactionClient,
    propertyId: string,
  ): Promise<void> {
    const rows = await tx.$queryRaw<
      Array<{
        rentalMode: string;
        totalRooms: number;
        occupiedRooms: number;
      }>
    >`
      SELECT
        p.rental_mode::text AS "rentalMode",
        p.total_rooms AS "totalRooms",
        COALESCE((
          SELECT SUM(b.rooms_booked)::int
          FROM bookings b
          WHERE b.property_id = p.id
            AND b.status IN ('CONFIRMED', 'CHECKED_IN', 'CHECKOUT_PENDING_INSPECTION', 'DISPUTED')
        ), 0) AS "occupiedRooms"
      FROM properties p
      WHERE p.id = ${propertyId}::uuid
      FOR UPDATE
    `;
    const prop = rows[0];
    if (!prop) return;
    const totalRooms = Math.max(1, Number(prop.totalRooms || 1));
    const isWhole = prop.rentalMode !== 'MULTI_ROOM';
    const nextAvailable = isWhole
      ? prop.occupiedRooms > 0
        ? 0
        : 1
      : Math.max(0, totalRooms - prop.occupiedRooms);
    await tx.property.update({
      where: { id: propertyId },
      data: { availableRooms: nextAvailable },
    });
  }
}
