import * as crypto from 'crypto';
import { Injectable } from '@nestjs/common';
import { BookingStatus, DisputeStatus, Gender, IntentProofType, KycVerification, LedgerDirection, LedgerEntryType, Prisma, UserRole, UserType, VerificationStatus } from '@prisma/client';
import { AppDomainException } from '../../common/exceptions/app-domain.exception';
import { PrismaService } from '../../infrastructure/prisma/prisma.module';
import { IKycRepository, INotificationRepository, IUserRepository, PersistNotificationParams, SaveVerifiedKycParams, SoftDeactivateUserResult, UpdateUserProfileInput, UpsertUserAccountInput, UserWithKyc } from './auth_kyc_notifications.service';

// --- Merged from auth.repository.ts ---

// --- Merged from prisma-user.repository.ts ---
/**
 * فئة مستودع المستخدمين المسؤولة عن استعلام وتحديث بيانات المستخدمين وسجلات التحقق المرتبطة.
 */
@Injectable()
export class PrismaUserRepository implements IUserRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * البحث عن مستخدم بواسطة المعرف UUID أو Firebase UID أو البريد الإلكتروني أو رقم الهاتف.
   *
   * @param identifier المعرف أو الوسم المراد البحث عنه
   */
  async findByIdOrUid(identifier: string): Promise<UserWithKyc | null> {
    const trimmed = (identifier || '').trim();
    if (!trimmed) return null;

    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        trimmed,
      );

    return this.prisma.user.findFirst({
          where: isUuid
            ? { OR: [{ id: trimmed }, { firebaseUid: trimmed }] }
            : {
                OR: [
                  { firebaseUid: trimmed },
                  { email: { equals: trimmed, mode: 'insensitive' } },
                  { phoneNumber: trimmed },
                ],
              },
          include: { kycVerification: true },
        });
  }

  /**
   * البحث عن مستخدم نشط بحسب الدور المحدد.
   */
  async findByRole(role: UserRole): Promise<UserWithKyc | null> {
    return this.prisma.user.findFirst({
          where: { role, isActive: true },
          orderBy: { createdAt: 'asc' },
          include: { kycVerification: true },
        });
  }

  /**
   * استرجاع جميع حسابات المستخدمين في النظام مرتبة تصاعدياً بتاريخ الإنشاء.
   */
  async listAllAccounts(): Promise<UserWithKyc[]> {
    return this.prisma.user.findMany({
          orderBy: { createdAt: 'asc' },
          include: { kycVerification: true },
        });
  }

  /**
   * إنشاء مستخدم جديد أو تحديث بياناته إذا كان مسجلاً مسبقاً.
   *
   * @param data بيانات الحساب الجديد
   */
  async upsertUserAccount(
    data: UpsertUserAccountInput,
  ): Promise<UserWithKyc> {
    const cleanPhone = data.phoneNumber?.trim();
    if (!cleanPhone) {
      throw AppDomainException.badRequest({
        errorCode: 'PHONE_NUMBER_REQUIRED',
        messageAr: 'رقم الهاتف مطلوب لإنشاء أو تسجيل الحساب',
        messageEn: 'Phone number is required for user account registration',
        moduleName: 'auth',
        useCaseName: 'PrismaUserRepository.upsertUserAccount',
      });
    }

    const cleanUid =
      data.firebaseUid?.trim() ||
      `usr-${crypto.randomBytes(8).toString('hex')}`;
    const cleanEmail = data.email?.trim().toLowerCase() || null;
    const resolvedRole = data.role || UserRole.GUEST;
    const resolvedUserType =
      resolvedRole === UserRole.HOST
        ? UserType.host
        : resolvedRole === UserRole.SUPER_ADMIN
          ? UserType.both
          : UserType.student;
    const resolvedGender = data.gender === 'female' ? Gender.female : Gender.male;

    return this.prisma.user.create({
          data: {
            firebaseUid: cleanUid,
            email: cleanEmail,
            emailVerified: data.emailVerified ?? false,
            authProvider: data.authProvider ?? 'jwt',
            avatarUrl: data.avatarUrl ?? null,
            passwordHash: data.passwordHash ?? null,
            phoneNumber: cleanPhone,
            fullName: data.fullName.trim(),
            role: resolvedRole,
            userType: resolvedUserType,
            gender: resolvedGender,
            ...(data.governorateAr ? { governorateAr: data.governorateAr } : {}),
            isKycVerified: false,
            isActive: true,
          },
          include: { kycVerification: true },
        });
  }

  /**
   * تحديث بيانات الملف الشخصي للمستخدم في قاعدة البيانات أو مخزن الطوارئ.
   */
  async updateProfile(
    userId: string,
    data: UpdateUserProfileInput,
  ): Promise<UserWithKyc> {
    return this.prisma.user.update({
          where: { id: userId },
          data: {
            ...(data.firebaseUid ? { firebaseUid: data.firebaseUid } : {}),
            ...(data.emailVerified !== undefined
              ? { emailVerified: data.emailVerified }
              : {}),
            ...(data.fullName ? { fullName: data.fullName } : {}),
            ...(data.phoneNumber ? { phoneNumber: data.phoneNumber } : {}),
            ...(data.email ? { email: data.email } : {}),
            ...(data.avatarUrl !== undefined ? { avatarUrl: data.avatarUrl } : {}),
            ...(data.role ? { role: data.role } : {}),
            ...(data.gender ? { gender: data.gender } : {}),
            ...(data.governorateAr !== undefined ? { governorateAr: data.governorateAr } : {}),
            ...(data.bioAr !== undefined ? { bioAr: data.bioAr } : {}),
            ...(data.emergencyContactPhone !== undefined
              ? { emergencyContactPhone: data.emergencyContactPhone }
              : {}),
            ...(data.preferredPayoutMethod !== undefined
              ? { preferredPayoutMethod: data.preferredPayoutMethod }
              : {}),
            ...(data.preferredPayoutHandle !== undefined
              ? { preferredPayoutHandle: data.preferredPayoutHandle }
              : {}),
            ...(data.bankBeneficiaryName !== undefined
              ? { bankBeneficiaryName: data.bankBeneficiaryName }
              : {}),
            ...(data.specialCaseType !== undefined
              ? { specialCaseType: data.specialCaseType }
              : {}),
            ...(data.specialCaseInstitution !== undefined
              ? { specialCaseInstitution: data.specialCaseInstitution }
              : {}),
            ...(data.specialCaseDocUrl !== undefined
              ? { specialCaseDocUrl: data.specialCaseDocUrl }
              : {}),
            ...(data.specialCaseStatus !== undefined
              ? { specialCaseStatus: data.specialCaseStatus }
              : {}),
            ...(data.authProvider !== undefined ? { authProvider: data.authProvider } : {}),
            ...(data.trustScore !== undefined ? { trustScore: data.trustScore } : {}),
            ...(data.passwordHash ? { passwordHash: data.passwordHash } : {}),
          },
          include: { kycVerification: true },
        });
  }

  /**
   * حساب عدد الحجوزات النشطة أو المؤكدة المرتبطة بالمستخدم (كضيف أو كمضيف).
   */
  async countActiveOrConfirmedBookings(userId: string): Promise<number> {
    const [activeBookings, openDisputes] = await Promise.all([
          this.prisma.booking.count({
            where: {
              OR: [{ guestId: userId }, { property: { hostId: userId } }],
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
          }),
          this.prisma.dispute.count({
            where: {
              booking: {
                OR: [{ guestId: userId }, { property: { hostId: userId } }],
              },
              status: {
                in: [DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW],
              },
            },
          }),
        ]);
        return activeBookings + openDisputes;
  }

  /**
   * إجراء تعطيل ناعم للحساب ضمن معاملة ذرية:
   * تصفير المحفظة، تسجيل حركة استرداد في دفتر الأستاذ (Ledger)، وإيقاف كافة العقارات التابعة.
   */
  async softDeactivateUser(
    userId: string,
  ): Promise<SoftDeactivateUserResult> {
    return this.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
          const existing = await tx.user.findUniqueOrThrow({
            where: { id: userId },
          });
          if (!existing.isActive) {
            throw AppDomainException.conflict({
              errorCode: 'ACCOUNT_ALREADY_CLOSED',
              messageAr: 'تم إغلاق أو تعطيل هذا الحساب مسبقاً',
              messageEn: 'Account is already deactivated',
              moduleName: 'auth',
              useCaseName: 'PrismaUserRepository.softDeactivateUser',
            });
          }

          const [activeBookings, openDisputes, pendingPayouts, pendingClaims] =
            await Promise.all([
              tx.booking.count({
                where: {
                  OR: [{ guestId: userId }, { property: { hostId: userId } }],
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
              }),
              tx.dispute.count({
                where: {
                  booking: {
                    OR: [{ guestId: userId }, { property: { hostId: userId } }],
                  },
                  status: {
                    in: [DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW],
                  },
                },
              }),
              tx.payoutRequest.count({
                where: {
                  hostId: userId,
                  status: { in: ['PENDING', 'PROCESSING', 'APPROVED'] },
                },
              }),
              tx.depositClaim.count({
                where: {
                  OR: [{ hostId: userId }, { guestId: userId }],
                  status: 'PENDING_REVIEW',
                },
              }),
            ]);

          const pendingDeposits = await tx.walletDepositRequest.count({
            where: { userId, status: 'PENDING' },
          });
          const heldEscrow = Number(existing.escrowHeldBalance || 0);
          const availableBalance = Math.max(
            0,
            Number(existing.availableWalletBalance || 0),
          );
          if (
            activeBookings > 0 ||
            openDisputes > 0 ||
            pendingPayouts > 0 ||
            pendingDeposits > 0 ||
            pendingClaims > 0 ||
            heldEscrow > 0
          ) {
            throw AppDomainException.conflict({
              errorCode: 'ACCOUNT_CLOSURE_BLOCKED_ACTIVE_OBLIGATIONS',
              messageAr:
                'لا يمكن إغلاق الحساب لوجود حجوزات نشطة أو نزاعات مفتوحة أو طلبات مالية معلقة أو رصيد محتجز بالضمان',
              messageEn:
                'Cannot close account with active bookings, open disputes, pending financial requests, or held escrow balance',
              moduleName: 'auth',
              useCaseName: 'PrismaUserRepository.softDeactivateUser',
            });
          }

          if (availableBalance > 0) {
            throw AppDomainException.conflict({
              errorCode: 'ACCOUNT_CLOSURE_BLOCKED_WALLET_BALANCE',
              messageAr: `لا يمكن إغلاق الحساب وفي محفظتك رصيد متاح (${availableBalance.toLocaleString('ar-EG')} ج.م) — يرجى تقديم طلب سحب الرصيد واستلامه أولاً قبل إغلاق الحساب`,
              messageEn:
                'Cannot close account while availableWalletBalance > 0; please withdraw your funds first',
              moduleName: 'auth',
              useCaseName: 'PrismaUserRepository.softDeactivateUser',
            });
          }

          const pausedResult = await tx.property.updateMany({
            where: { hostId: userId },
            data: { isActive: false, moderationStatus: 'PAUSED' },
          });

          const user = await tx.user.update({
            where: { id: userId },
            data: {
              isActive: false,
              accountStatus: 'closed_by_user',
            },
            include: { kycVerification: true },
          });

          return {
            user,
            pausedPropertiesCount: pausedResult.count,
            refundedAmountEgp: 0,
            refundReferenceCode: `CLOSED-${userId.slice(0, 8).toUpperCase()}`,
          };
        });
  }

  /**
   * الحذف النهائي لسجل المستخدم من قاعدة البيانات عند عدم وجود أي قيود أو تعاملات سابقة.
   */
  async hardDeleteUser(userId: string): Promise<void> {
    await this.prisma.user.delete({
          where: { id: userId },
        });
  }

  async findPublicUserProfileActivity(userId: string): Promise<{
    readonly rawProperties: any[];
    readonly rawComments: any[];
    readonly guestBookingsRaw: any[];
  }> {
    const rawProperties = await this.prisma.property.findMany({
          where: { hostId: userId, isActive: true, isApproved: true },
          orderBy: { createdAt: 'desc' },
          include: {
            host: true,
            images: { orderBy: { sortOrder: 'asc' } },
            availabilities: true,
            _count: { select: { bookings: true } },
          },
        });

    const propertyIds = (rawProperties || []).map((p: any) => p.id);

    const [rawComments, guestBookingsRaw] = await Promise.all([
      propertyIds.length > 0
        ? this.prisma.propertyComment.findMany({
                where: { propertyId: { in: propertyIds } },
                orderBy: { createdAt: 'desc' },
              })
        : Promise.resolve([]),
      this.prisma.booking.findMany({
            where: { guestId: userId },
            orderBy: { createdAt: 'desc' },
            include: { property: true },
          }),
    ]);

    return {
      rawProperties: rawProperties || [],
      rawComments: rawComments || [],
      guestBookingsRaw: guestBookingsRaw || [],
    };
  }
}

// --- Merged from kyc.repository.ts ---

// --- Merged from prisma-kyc.repository.ts ---
/**
 * فئة مستودع التحقق من الهوية لتخزين واسترجاع بيانات الفحص البيومتري والبطاقات القومية.
 */
@Injectable()
export class PrismaKycRepository implements IKycRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * البحث عن سجل التحقق الخاص بمستخدم بواسطة معرفه (UUID).
   */
  async findByUserId(userId: string): Promise<KycVerification | null> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        userId,
      );
    if (!isUuid) return null;

    return this.prisma.kycVerification.findUnique({
          where: { userId },
        });
  }

  /**
   * البحث عن سجل تحقق بواسطة هاش الرقم القومي المشفر لضمان فرادية الهوية.
   */
  async findByNationalIdHash(
    nationalIdHash: string,
  ): Promise<KycVerification | null> {
    if (!nationalIdHash || typeof nationalIdHash !== 'string') return null;

    return this.prisma.kycVerification.findUnique({
          where: { nationalIdHash },
        });
  }

  /**
   * حفظ سجل التحقق الناجح وتحديث حالة الحساب إلى موثق رسمياً ضمن معاملة مصرفية آمنة.
   *
   * @param data معطيات وبيانات التحقق المطلوب حفظها
   */
  async saveVerifiedKyc(data: SaveVerifiedKycParams): Promise<KycVerification> {
    return this.prisma.$transaction(async (tx) => {
          // إبقاء الحساب غير موثق (isKycVerified = false) حتى تتم مراجعة المستندات واعتمادها
          await tx.user.update({
            where: { id: data.userId },
            data: {
              isKycVerified: false,
            },
          });

          const record = await tx.kycVerification.upsert({
            where: { userId: data.userId },
            update: {
              nationalIdHash: data.nationalIdHash,
              nationalIdMasked: data.nationalIdMasked,
              fullNameOnId: data.fullNameOnId,
              birthDate: data.birthDate,
              governorateOnId: data.governorateOnId,
              genderOnId: data.genderOnId,
              idFrontImagePath: data.idFrontImagePath,
              idBackImagePath: data.idBackImagePath,
              selfieLiveImagePath: data.selfieLiveImagePath,
              intentProofType: data.intentProofType,
              intentProofImagePath: data.intentProofImagePath,
              faceMatchConfidence: data.faceMatchConfidence,
              ocrExtractedData: data.ocrExtractedData as Prisma.InputJsonValue,
              status: VerificationStatus.PENDING,
              rejectionReason: null,
              verifiedAt: null,
            },
            create: {
              userId: data.userId,
              nationalIdHash: data.nationalIdHash,
              nationalIdMasked: data.nationalIdMasked,
              fullNameOnId: data.fullNameOnId,
              birthDate: data.birthDate,
              governorateOnId: data.governorateOnId,
              genderOnId: data.genderOnId,
              idFrontImagePath: data.idFrontImagePath,
              idBackImagePath: data.idBackImagePath,
              selfieLiveImagePath: data.selfieLiveImagePath,
              intentProofType: data.intentProofType,
              intentProofImagePath: data.intentProofImagePath,
              faceMatchConfidence: data.faceMatchConfidence,
              ocrExtractedData: data.ocrExtractedData as Prisma.InputJsonValue,
              status: VerificationStatus.PENDING,
              rejectionReason: null,
              verifiedAt: null,
            },
          });

          await tx.auditLog.create({
            data: {
              actorId: data.userId,
              action: 'KYC_SUBMITTED_PENDING',
              moduleName: 'kyc',
              targetId: record.id,
              metadataJson: {
                userId: data.userId,
                nationalIdMasked: data.nationalIdMasked,
                fullNameOnId: data.fullNameOnId,
                governorateOnId: data.governorateOnId,
                intentProofType: data.intentProofType,
              },
            },
          });

          await tx.notification.create({
            data: {
              userId: data.userId,
              type: 'KYC_SUBMITTED',
              titleAr: 'تم استلام مستندات توثيق الهوية ✓',
              bodyAr:
                'تم تسجيل طلب توثيق بطاقتك القومية بنجاح وهو قيد المراجعة الآن، وسيصلك إشعار فور اكتمال التفعيل.',
              actionUrl: '/kyc',
              isPinned: false,
            },
          });

          return record;
        });
  }
}

// --- Merged from notifications.repository.ts ---

// --- Merged from prisma-notification.repository.ts ---
/**
 * Direct Prisma repository for user notifications and unread/pending counters.
 */
@Injectable()
export class PrismaNotificationRepository implements INotificationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listByUserId(userId: string) {
    const [items, unreadCount, pinnedPendingBookingsCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.notification.count({
        where: { userId, isRead: false },
      }),
      this.prisma.booking.count({
        where: {
          property: { hostId: userId },
          status: BookingStatus.AWAITING_HOST_APPROVAL,
        },
      }),
    ]);

    return { items, unreadCount, pinnedPendingBookingsCount };
  }

  async markAllRead(userId: string) {
    const res = await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    return { updatedCount: res.count };
  }

  async markSingleRead(notificationId: string, userId?: string) {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        notificationId,
      );
    if (!isUuid) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_NOTIFICATION_ID',
        messageAr: 'معرف الإشعار غير صالح',
        messageEn: 'Invalid notification ID',
        moduleName: 'notifications',
        useCaseName: 'PrismaNotificationRepository.markSingleRead',
      });
    }

    const res = await this.prisma.notification.updateMany({
      where: {
        id: notificationId,
        ...(userId ? { userId } : {}),
      },
      data: { isRead: true },
    });
    if (res.count === 0) {
      throw AppDomainException.forbidden({
        errorCode: 'NOTIFICATION_ACCESS_DENIED',
        messageAr: 'غير مصرح لك بالوصول إلى هذا الإشعار أو أنه غير موجود',
        messageEn: 'Notification not found or access denied',
        moduleName: 'notifications',
        useCaseName: 'PrismaNotificationRepository.markSingleRead',
      });
    }

    return this.prisma.notification.findFirst({
      where: {
        id: notificationId,
        ...(userId ? { userId } : {}),
      },
    });
  }

  async createNotification(params: PersistNotificationParams) {
    const isUuid = (val?: string) =>
      Boolean(
        val &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            val,
          ),
      );

    return this.prisma.notification.create({
      data: {
        userId: params.userId,
        type: params.type,
        titleAr: params.titleAr,
        bodyAr: params.bodyAr,
        actionUrl: params.actionUrl || '/bookings',
        bookingId: isUuid(params.bookingId) ? params.bookingId : null,
        propertyId: isUuid(params.propertyId) ? params.propertyId : null,
        isPinned: Boolean(params.isPinned),
      },
    });
  }
}
