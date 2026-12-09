import * as crypto from 'crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { buildVerificationQrUrl, computeCanonicalEvidenceBundleHash, computeDisputeCaseRef, getIncidentCategoryLabelAr, normalizeIncidentCategory } from '../../common/crypto/crypto.module';
import { AppDomainException } from '../../common/exceptions/app-domain.exception';
import { AuditLog, Booking, BookingInquiry, BookingStatus, DepositClaim, Dispute, DisputeResolutionType, LedgerEntry, PayoutRequest, PlatformFinancialConfig, Prisma, PromoCoupon, Property, User, UserRole, WalletDepositRequest } from '@prisma/client';
import { DEFAULT_PROPERTY_IMAGE_KEY, TRUST_SCORE_DELTAS, buildNormalizedHaystack, inspectInquiryChatMessage, maskInquiryChatMessage, matchesSmartQuery, resolvePublicAssetUrl, toSafeIso, toSafeIsoOrNull } from '../../common/utils/common.utils';
import { DEFAULT_LEGAL_CONTRACT_CLAUSES, resolveEffectiveAdminPermissions } from '../../common/constants/platform.constants';
import { assertStrongPassword } from '../member_1_auth_kyc_notifications/auth_kyc_notifications.service';

// --- Merged from admin.service.ts ---

// --- Merged from admin.repository.port.ts ---
/**
 * الرمز المعرف لحقن الاعتمادية لمنفذ مستودع الإدارة
 */
export const ADMIN_REPOSITORY_PORT = Symbol('ADMIN_REPOSITORY_PORT');

/**
 * الرتب والمستويات الإدارية لفريق العمل
 * - super_admin: مدير عام بصلاحيات كاملة
 * - finance_admin: مسؤول الحسابات والمعاملات المالية
 * - trust_safety_admin: مسؤول الثقة والسلامة والتحقق من الهوية
 * - ops_moderator: مشرف عمليات لإدارة الإعلانات وتصديق العقارات
 */
export type AdminRoleTier =
  | 'super_admin'
  | 'finance_admin'
  | 'trust_safety_admin'
  | 'ops_moderator';

/**
 * واجهة منفذ مستودع الإدارة
 * تحدد كافة العمليات اللازمة للوحة التحكم المركزية لإدارة منصة رحال
 */
export interface IAdminRepository {
  /**
   * جلب مؤشرات الأداء التشغيلية والمالية الشاملة للمنصة
   */
  getPlatformKpis(): Promise<{
    totalUsers: number;
    verifiedUsers: number;
    activeProperties: number;
    totalBookings: number;
    activeEscrowVolumeEgp: number;
    platformRevenueEgp: number;
    openDisputesCount: number;
    pendingPayoutsCount: number;
    flaggedInquiriesCount: number;
  }>;

  /**
   * استرجاع قائمة بجميع المستخدمين المسجلين في المنصة
   */
  listUsers(): Promise<User[]>;

  findUserById(userId: string): Promise<User | null>;

  listStaffUsers(): Promise<User[]>;

  findDisputeByIdOrBookingId(id: string): Promise<any | null>;

  findDepositClaimByIdOrBookingId(id: string): Promise<any | null>;

  listPayoutRequests(): Promise<
    Array<PayoutRequest & { host?: User | null }>
  >;

  computeBatchUserRiskSummaries(userIds: string[]): Promise<
    Map<
      string,
      {
        flaggedChatCount: number;
        disputesCount: number;
        warningsCount: number;
        riskScore: number;
        riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
        isSuspended: boolean;
      }
    >
  >;

  /**
   * إنشاء حساب إداري جديد لموظف في المنصة مع تعيين الصلاحيات
   */
  createAdminStaff(params: {
    actorId: string;
    userId?: string;
    fullName?: string;
    email?: string;
    phoneNumber?: string;
    adminRoleTier: AdminRoleTier | string;
    adminPermissions?: string[];
    reason?: string;
    password?: string;
  }): Promise<User>;

  /**
   * تحديث إعدادات حوكمة المستخدم (التفعيل، التجميد، توثيق KYC، رتبة الإدارة، نقاط الثقة)
   */
  updateUserGovernance(params: {
    actorId: string;
    targetUserId: string;
    isActive?: boolean;
    isKycVerified?: boolean;
    role?: UserRole;
    adminRoleTier?: AdminRoleTier | string | null;
    adminPermissions?: string[];
    trustScore?: number;
    accountStatus?: string;
    reason?: string;
    suspensionReason?: string;
    kycStatus?: 'verified' | 'pending' | 'rejected';
    kycRejectionReason?: string;
    specialCaseStatus?: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  }): Promise<User>;

  /**
   * استرجاع كافة العقارات مع بيانات المضيف وصور العقار لكل عقار
   */
  listProperties(): Promise<
    Array<
      Property & {
        host: User;
        images?: Array<{ imageUrl: string; sortOrder?: number }>;
      }
    >
  >;

  /**
   * الإشراف على العقار (اعتماد، رفض، إلغاء تفعيل، أو حفظ ملاحظات الإشراف)
   */
  moderateProperty(params: {
    actorId: string;
    propertyId: string;
    isApproved?: boolean;
    isActive?: boolean;
    moderationStatus?: string;
    moderationNotes?: string;
  }): Promise<Property>;

  /**
   * استرجاع قائمة النزاعات المفتوحة والسابقة مع بيانات الحجز والأطراف
   */
  listDisputes(): Promise<
    Array<
      Dispute & {
        booking: {
          id: string;
          grossRent: Prisma.Decimal | number;
          securityDeposit: Prisma.Decimal | number;
          property: Property & { host: User };
          guest: User;
          digitalContract?: any;
        };
        initiator: User;
      }
    >
  >;

  /**
   * استرجاع قائمة كافة العقود الرقمية مع البصمات التشفيرية وبيانات الحجز والأطراف
   */
  listContracts?(): Promise<any[]>;

  /**
   * التحكيم وحل النزاع المالي وإصدار أوامر الصرف والاسترداد
   */
  resolveDisputeArbitration(params: {
    actorId: string;
    disputeId: string;
    resolutionType: DisputeResolutionType;
    adminNotes?: string;
    hostAwardAmountEgp?: number;
    guestRefundAmountEgp?: number;
  }): Promise<Dispute>;

  /**
   * استعراض القيود المحاسبية وطلبات السحب والإيداع المالي المعلقة والمكتملة
   */
  getFinancialLedgerAndPayouts(): Promise<{
    ledgerEntries: Array<LedgerEntry & { user: User }>;
    payoutRequests: Array<PayoutRequest & { host: User; processedBy?: User | null }>;
    depositRequests?: Array<
      WalletDepositRequest & { user?: User | null; processedBy?: User | null }
    >;
    bookingEscrowSummaries?: Array<Record<string, any>>;
  }>;

  /**
   * استعراض كافة طلبات إيداع وشحن المحافظ المقدمة من المستخدمين
   */
  listDepositRequests(): Promise<
    Array<WalletDepositRequest & { user?: User | null; processedBy?: User | null }>
  >;

  /**
   * اتخاذ قرار بشأن طلب إيداع وشحن محفظة (قبول وإضافة الرصيد أو رفض)
   */
  decideDepositRequest(params: {
    actorId: string;
    depositId: string;
    decision: 'APPROVE' | 'REJECT';
    adminNotes?: string;
    transactionRef?: string;
  }): Promise<WalletDepositRequest & { user?: User | null; processedBy?: User | null }>;

  /**
   * اتخاذ قرار بشأن طلب سحب مستحقات (موافقة أو رفض) وتوثيق الإيصال
   */
  decidePayoutRequest(params: {
    actorId: string;
    payoutId: string;
    decision: 'APPROVE' | 'REJECT';
    adminNotes?: string;
    transactionRef?: string;
    receiptUrl?: string;
  }): Promise<PayoutRequest>;

  /**
   * استعراض مطالبات التأمين المالي المحتجز
   */
  listDepositClaims(): Promise<
    Array<
      DepositClaim & {
        booking: Booking & { property: Property };
        host: User;
        guest: User;
      }
    >
  >;

  /**
   * البت في مطالبة التأمين وتسوية مبلغ الأضرار بين المضيف والنزيل
   */
  resolveDepositClaim(params: {
    actorId: string;
    claimId: string;
    decision: 'APPROVED_HOST_AWARD' | 'PARTIAL_SETTLEMENT' | 'REJECTED_REFUND_GUEST';
    resolvedAmountEgp?: number;
    adminNotes?: string;
  }): Promise<DepositClaim>;

  /**
   * استرجاع الرسائل والمحادثات التي تم تصنيفها كـ مشبوهة (Flagged)
   */
  listFlaggedInquiries(): Promise<
    Array<BookingInquiry & { sender: User; receiver: User; property: Property }>
  >;

  /**
   * استرجاع كامل سياق المحادثة بين طرفين حول وحدة سكنية للإدارة
   */
  listInquiryThread(
    propertyId: string,
    senderId: string,
    receiverId?: string,
  ): Promise<
    Array<BookingInquiry & { sender: User; receiver: User; property: Property }>
  >;

  /**
   * تنفيذ إجراء إداري (مراجعة / تجاهل / تحذير / تعليق مستخدم / تعليق وحدة) على تنبيه شات أمني
   */
  takeFlaggedInquiryAction(params: {
    actorId: string;
    inquiryId: string;
    action:
      | 'REVIEWED'
      | 'DISMISSED'
      | 'WARN_USER'
      | 'SUSPEND_USER'
      | 'SUSPEND_LISTING';
    notes?: string;
  }): Promise<any>;

  /**
   * حساب ملخص نقاط المخاطر والمخالفات والشكاوى الخاصة بمستخدم معين (حصري للإدارة)
   */
  computeUserRiskSummary(userId: string): Promise<{
    flaggedChatCount: number;
    disputesCount: number;
    warningsCount: number;
    riskScore: number;
    riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    isSuspended: boolean;
  }>;

  /**
   * استرجاع الملف الأمني الكامل للمستخدم شامل المخالفات والنزاعات وسجل العقوبات
   */
  getUserRiskDossier(userId: string): Promise<{
    user: User | null;
    riskSummary: {
      flaggedChatCount: number;
      disputesCount: number;
      warningsCount: number;
      riskScore: number;
      riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
      isSuspended: boolean;
    };
    flaggedInquiries: Array<BookingInquiry & { sender: User; receiver: User; property: Property }>;
    disputes: any[];
    adminActions: any[];
  }>;

  /**
   * استعراض سجلات التدقيق الإداري لمتابعة كافة الإجراءات الحساسة
   */
  listAuditLogs(): Promise<Array<AuditLog & { actor: User | null }>>;

  /**
   * جلب الإعدادات المالية العامة للمنصة (نسب العمولة، سياسات التأمين)
   */
  getFinancialConfig(): Promise<PlatformFinancialConfig>;

  /**
   * تحديث الإعدادات والسياسات المالية للمنصة
   */
  updateFinancialConfig(
    actorId: string,
    data: {
      commissionType?: string;
      commissionValue?: number;
      securityDepositMode?: string;
      defaultSecurityDepositValue?: number;
      minSecurityDepositEgp?: number;
      maxSecurityDepositEgp?: number;
      csrDiscountEnabled?: boolean;
      csrCommissionDiscountType?: string;
      csrCommissionDiscountValue?: number;
      minPayoutAmountEgp?: number;
      maxPayoutAmountEgp?: number;
      hostDefaultPenaltyPercent?: number;
      hostDefaultMinPenaltyEgp?: number;
    },
  ): Promise<PlatformFinancialConfig>;

  /**
   * استرجاع قائمة كوبونات الخصم الترويجية
   */
  listCoupons(): Promise<PromoCoupon[]>;

  /**
   * إنشاء كود خصم جديد
   */
  createCoupon(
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
  ): Promise<PromoCoupon>;

  /**
   * تعديل بيانات وصلاحية كود الخصم
   */
  updateCoupon(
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
  ): Promise<PromoCoupon>;

  /**
   * حذف كود خصم ترويجي
   */
  deleteCoupon(actorId: string, id: string): Promise<boolean>;

  /**
   * بث إشعار عام لمجموعة محددة من المستخدمين (الكل، الضيوف، المضيفين)
   */
  broadcastNotification(params: {
    actorId: string;
    targetAudience?: string;
    targetUserId?: string;
    targetUserIds?: string[];
    titleAr: string;
    bodyAr: string;
    actionUrl?: string;
    type?: string;
    isPinned?: boolean;
  }): Promise<{ deliveredCount: number; recipientsCount: number; audience: string }>;

  /**
   * إرسال إشعار إداري مباشر لمستخدم محدد
   */
  sendDirectNotification(params: {
    actorId: string;
    targetUserId: string;
    titleAr: string;
    bodyAr: string;
    actionUrl?: string;
    type?: string;
    isPinned?: boolean;
  }): Promise<{ success: boolean; deliveredTo: any; notification: any }>;

  /**
   * استرجاع الملف الشامل ٣٦٠ درجة للمستخدم (الهوية، صور البطاقة، العقارات، الحجوزات، العقود، المحفظة، النزاعات، وسجل الإدارة)
   */
  getUserFullDossier(userId: string): Promise<any>;

  /**
   * البحث الموحد الشامل للإدارة (مستخدمون، حجوزات، عقود، محاضر شرطة ونزاعات)
   */
  globalAdminLookup(query: string): Promise<any>;
}

// --- Merged from get-platform-kpis.use-case.ts ---
/**
 * حالة استخدام استخراج مؤشرات الأداء الحيوية للمنصة
 */
@Injectable()
export class GetPlatformKpisUseCase {
  constructor(
    @Inject(ADMIN_REPOSITORY_PORT)
    private readonly adminRepository: IAdminRepository,
  ) {}

  /**
   * تنفيذ الاستعلام لجلب ملخص مؤشرات الأداء (KPIs)
   * @returns كائن يحتوي على مؤشرات المستخدمين، العقارات، الحجوزات، والمالية
   */
  async execute() {
    return this.adminRepository.getPlatformKpis();
  }
}

// --- Merged from manage-platform-settings.use-case.ts ---
@Injectable()
export class ManagePlatformSettingsUseCase {
  constructor(
    @Inject(ADMIN_REPOSITORY_PORT)
    private readonly adminRepository: IAdminRepository,
  ) {}

  async getFinancialConfig() {
    return this.adminRepository.getFinancialConfig();
  }

  async updateFinancialConfig(
    actorId: string,
    dto: Parameters<IAdminRepository['updateFinancialConfig']>[1],
  ) {
    return this.adminRepository.updateFinancialConfig(actorId, dto);
  }

  async listCoupons() {
    return this.adminRepository.listCoupons();
  }

  async createCoupon(
    actorId: string,
    dto: Parameters<IAdminRepository['createCoupon']>[1],
  ) {
    return this.adminRepository.createCoupon(actorId, dto);
  }

  async updateCoupon(
    actorId: string,
    id: string,
    dto: Parameters<IAdminRepository['updateCoupon']>[2],
  ) {
    return this.adminRepository.updateCoupon(actorId, id, dto);
  }

  async deleteCoupon(actorId: string, id: string) {
    return this.adminRepository.deleteCoupon(actorId, id);
  }

  async broadcastNotification(
    params: Parameters<IAdminRepository['broadcastNotification']>[0],
  ) {
    return this.adminRepository.broadcastNotification(params);
  }

  async sendDirectNotification(
    params: Parameters<IAdminRepository['sendDirectNotification']>[0],
  ) {
    return this.adminRepository.sendDirectNotification(params);
  }
}

// --- Merged from manage-user-governance.use-case.ts ---
/**
 * حالة استخدام حوكمة المستخدمين وإدارة الصلاحيات
 */
@Injectable()
export class ManageUserGovernanceUseCase {
  constructor(
    @Inject(ADMIN_REPOSITORY_PORT)
    private readonly adminRepository: IAdminRepository,
  ) {}

  /**
   * استرجاع قائمة المستخدمين مع دعم البحث النصي وتجهيز تفاصيل KYC ونقاط الثقة
   * @param search كلمة البحث (الاسم، البريد، الهاتف، الرقم القومي، أو المعرف)
   */
  async listUsers(search?: string) {
    const users = await this.adminRepository.listUsers();
    const riskMap = await this.adminRepository.computeBatchUserRiskSummaries(
      users.map((u) => u.id),
    );

    let mapped = users.map((u) => {
      const kyc = (u as any).kycVerification;
      const rawKycStatus = String(
        (u as any).kycStatus || kyc?.status || (u.isKycVerified ? 'verified' : 'pending'),
      ).toLowerCase();
      const kycStatus =
        rawKycStatus === 'verified'
          ? 'verified'
          : rawKycStatus === 'rejected'
            ? 'rejected'
            : 'pending';
      return {
        id: u.id,
        userId: u.id,
        firebaseUid: u.firebaseUid,
        fullName: u.fullName,
        fullNameAr: u.fullName,
        email: u.email,
        phoneNumber: u.phoneNumber,
        phone: u.phoneNumber,
        nationalIdMasked: kyc?.nationalIdMasked || (u as any).nationalIdMasked || 'غير مسجل',
        role: u.role,
        adminRoleTier: u.adminRoleTier,
        adminTier: u.adminRoleTier ? u.adminRoleTier.toLowerCase() : null,
        adminPermissions: resolveEffectiveAdminPermissions(
          u.adminRoleTier,
          (u as any).adminPermissions,
        ),
        trustScore: Number(u.trustScore),
        riskSummary: riskMap.get(u.id) || {
          flaggedChatCount: 0,
          disputesCount: 0,
          warningsCount: 0,
          riskScore: 0,
          riskLevel: 'LOW',
          isSuspended: !u.isActive,
        },
        availableWalletBalance: Number(u.availableWalletBalance),
        escrowHeldBalance: Number(u.escrowHeldBalance),
        isKycVerified: u.isKycVerified,
        kycStatus,
        kycRejectionReason:
          (u as any).kycRejectionReason || kyc?.rejectionReason || null,
        biometricScore:
          kyc?.faceMatchConfidence != null
            ? Number(kyc.faceMatchConfidence)
            : null,
        specialCaseType: (u as any).specialCaseType || null,
        specialCaseInstitution: (u as any).specialCaseInstitution || null,
        specialCaseStatus: (u as any).specialCaseStatus || null,
        governorateAr: kyc?.governorateOnId || (u as any).governorateAr || 'جمهورية مصر العربية',
        gender: u.gender,
        idFrontImagePath: kyc?.idFrontImagePath || null,
        idBackImagePath: kyc?.idBackImagePath || null,
        selfieLiveImagePath: kyc?.selfieLiveImagePath || null,
        isActive: u.isActive,
        accountStatus: (u as any).accountStatus || (u.isActive ? 'ACTIVE' : 'SUSPENDED'),
        suspensionReason: (u as any).suspensionReason || null,
        createdAt: u.createdAt.toISOString(),
      };
    });

    if (search && search.trim().length > 0) {
      const q = search.trim().toLowerCase();
      mapped = mapped.filter(
        (u) =>
          u.fullNameAr.toLowerCase().includes(q) ||
          (u.email && u.email.toLowerCase().includes(q)) ||
          (u.phone && u.phone.includes(q)) ||
          (u.nationalIdMasked && u.nationalIdMasked.toLowerCase().includes(q)) ||
          u.id.toLowerCase().includes(q) ||
          u.userId.toLowerCase().includes(q),
      );
    }

    return mapped;
  }

  /**
   * استرجاع فريق الإدارة والمشرفين فقط (أصحاب الصلاحيات الإدارية)
   */
  async listStaff() {
    const staffUsers = await this.adminRepository.listStaffUsers();
    const riskMap = await this.adminRepository.computeBatchUserRiskSummaries(
      staffUsers.map((u) => u.id),
    );
    return staffUsers.map((u) => {
      const kyc = (u as any).kycVerification;
      const rawKycStatus = String(
        (u as any).kycStatus || kyc?.status || (u.isKycVerified ? 'verified' : 'pending'),
      ).toLowerCase();
      return {
        id: u.id,
        userId: u.id,
        firebaseUid: u.firebaseUid,
        fullName: u.fullName,
        fullNameAr: u.fullName,
        email: u.email,
        phoneNumber: u.phoneNumber,
        phone: u.phoneNumber,
        nationalIdMasked: kyc?.nationalIdMasked || (u as any).nationalIdMasked || 'غير مسجل',
        role: u.role,
        adminRoleTier: u.adminRoleTier,
        adminTier: u.adminRoleTier ? u.adminRoleTier.toLowerCase() : null,
        adminPermissions: resolveEffectiveAdminPermissions(
          u.adminRoleTier,
          (u as any).adminPermissions,
        ),
        trustScore: Number(u.trustScore),
        riskSummary: riskMap.get(u.id) || {
          flaggedChatCount: 0,
          disputesCount: 0,
          warningsCount: 0,
          riskScore: 0,
          riskLevel: 'LOW',
          isSuspended: !u.isActive,
        },
        availableWalletBalance: Number(u.availableWalletBalance),
        escrowHeldBalance: Number(u.escrowHeldBalance),
        isKycVerified: u.isKycVerified,
        kycStatus:
          rawKycStatus === 'verified'
            ? 'verified'
            : rawKycStatus === 'rejected'
              ? 'rejected'
              : 'pending',
        kycRejectionReason:
          (u as any).kycRejectionReason || kyc?.rejectionReason || null,
        gender: u.gender,
        isActive: u.isActive,
        accountStatus: (u as any).accountStatus || (u.isActive ? 'ACTIVE' : 'SUSPENDED'),
        suspensionReason: (u as any).suspensionReason || null,
        createdAt: u.createdAt.toISOString(),
      };
    });
  }

  /**
   * إنشاء موظف إداري جديد وتعيين رتبته وصلاحياته
   * @param params كائن يحتوي على معرف المدير المنشئ، الاسم، البريد، الهاتف، ورتبة الإدارة
   */
  async createStaff(params: {
    actorId: string;
    actorAdmin?: unknown;
    userId?: string;
    fullName?: string;
    email?: string;
    phoneNumber?: string;
    adminRoleTier: AdminRoleTier | string;
    adminPermissions?: string[];
    reason?: string;
    password?: string;
  }) {
    if (params.actorAdmin) {
      this.assertCanManageStaff(params.actorAdmin);
      const actorTier = String(
        (params.actorAdmin as { adminRoleTier?: string | null })?.adminRoleTier || 'super_admin',
      ).toLowerCase();
      const targetTier = String(params.adminRoleTier || '').toLowerCase();
      const grantingManageStaff =
        Array.isArray(params.adminPermissions) &&
        params.adminPermissions.includes('manage_staff');
      if (actorTier !== 'super_admin' && (targetTier === 'super_admin' || grantingManageStaff)) {
        throw AppDomainException.forbidden({
          errorCode: 'ADMIN_PRIVILEGE_ESCALATION_FORBIDDEN',
          messageAr: 'غير مصرح: تعيين رتبة المدير العام أو صلاحية إدارة الموظفين محصور بالمدير التنفيذي فقط',
          messageEn: 'Only super_admin can provision super_admin tier or grant manage_staff permission',
          moduleName: 'admin',
          useCaseName: `${ManageUserGovernanceUseCase.name}.createStaff`,
        });
      }
    }

    const targetUserId = params.userId?.trim();
    if (targetUserId) {
      if (targetUserId === params.actorId) {
        throw AppDomainException.badRequest({
          errorCode: 'ADMIN_SELF_GOVERNANCE_LOCKED',
          messageAr:
            'غير مصرح: لا يمكن للمدير تعديل رتبته أو صلاحياته الشخصية بنفسه',
          messageEn: 'Security violation: Admins cannot alter their own credentials',
          moduleName: 'admin',
          useCaseName: `${ManageUserGovernanceUseCase.name}.createStaff`,
        });
      }
      if (targetUserId === '00000000-0000-4000-8000-000000000003') {
        throw AppDomainException.forbidden({
          errorCode: 'ROOT_SUPER_ADMIN_PROTECTED',
          messageAr:
            'غير مصرح: حساب المؤسس والمدير التنفيذي الرئيسي محمي ضد التعديل',
          messageEn:
            'Forbidden: root founder super_admin account cannot be modified',
          moduleName: 'admin',
          useCaseName: `${ManageUserGovernanceUseCase.name}.createStaff`,
        });
      }
    } else if (!params.fullName?.trim() || !params.email?.trim() || !params.phoneNumber?.trim()) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_STAFF_CREDENTIALS',
        messageAr: 'الاسم الكامل والبريد الإلكتروني ورقم الهاتف مطلوبة لإنشاء حساب المشرف',
        messageEn: 'Full name, email, and phone number are required for staff provisioning',
        moduleName: 'admin',
        useCaseName: ManageUserGovernanceUseCase.name,
      });
    }

    if (params.password !== undefined && params.password.trim().length > 0) {
      assertStrongPassword(
        params.password,
        `${ManageUserGovernanceUseCase.name}.createStaff`,
      );
    }

    const created = await this.adminRepository.createAdminStaff(params);
    return {
      id: created.id,
      userId: created.id,
      firebaseUid: created.firebaseUid,
      fullName: created.fullName,
      fullNameAr: created.fullName,
      email: created.email,
      phoneNumber: created.phoneNumber,
      phone: created.phoneNumber,
      role: created.role,
      adminRoleTier: created.adminRoleTier,
      adminTier: created.adminRoleTier
        ? created.adminRoleTier.toLowerCase()
        : 'ops_moderator',
      adminPermissions: resolveEffectiveAdminPermissions(
        created.adminRoleTier,
        (created as any).adminPermissions,
      ),
      trustScore: Number(created.trustScore),
      availableWalletBalance: Number(created.availableWalletBalance),
      escrowHeldBalance: Number(created.escrowHeldBalance),
      isKycVerified: created.isKycVerified,
      isActive: created.isActive,
      createdAt: created.createdAt.toISOString(),
    };
  }

  assertCanManageStaff(admin: unknown): void {
    const actorRole = (admin as { role?: UserRole | string })?.role;
    const persistedTier = String(
      (admin as { adminRoleTier?: string | null })?.adminRoleTier || 'super_admin',
    ).toLowerCase();
    const callerPerms = Array.isArray(
      (admin as { adminPermissions?: unknown })?.adminPermissions,
    )
      ? ((admin as { adminPermissions?: string[] }).adminPermissions as string[])
      : null;
    const effectivePerms = resolveEffectiveAdminPermissions(persistedTier, callerPerms);
    const canManageStaff =
      actorRole === UserRole.SUPER_ADMIN && effectivePerms.includes('manage_staff');
    if (!canManageStaff) {
      throw AppDomainException.forbidden({
        errorCode: 'ADMIN_STAFF_PRIVILEGE_REQUIRED',
        messageAr:
          'غير مصرح: تعديل الرتب أو الصلاحيات الإدارية يتطلب صلاحية إدارة الموظفين (manage_staff)',
        messageEn:
          'Access denied: manage_staff permission is required to alter roles or adminPermissions',
        moduleName: 'admin',
        useCaseName: `${ManageUserGovernanceUseCase.name}.assertCanManageStaff`,
      });
    }
  }

  /**
   * تحديث إعدادات وحالة حوكمة المستخدم (التفعيل، التجميد، تعديل الصلاحيات أو توثيق الهوية)
   * يتضمن فحصاً أمنياً لمنع المدير من تعطيل حسابه أو سلب صلاحياته بنفسه.
   * @param params كائن إعدادات الحوكمة ومعرف المستخدم الهدف والمشرف المنفذ
   */
  async updateStatus(params: {
    actorId: string;
    actorAdmin?: unknown;
    targetUserId: string;
    isActive?: boolean;
    isKycVerified?: boolean;
    role?: UserRole;
    adminRoleTier?: AdminRoleTier | string | null;
    adminPermissions?: string[];
    trustScore?: number;
    accountStatus?: string;
    reason?: string;
    suspensionReason?: string;
    kycStatus?: 'verified' | 'pending' | 'rejected';
    kycRejectionReason?: string;
    specialCaseStatus?: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  }) {
    // Security Guard: Prevent Self-Lockout / Self-Demotion / Self-KYC-Approval
    if (params.actorId === params.targetUserId) {
      const selfStatusUpper = String(params.accountStatus || '').toUpperCase();
      if (
        params.isActive === false ||
        selfStatusUpper === 'SUSPENDED' ||
        selfStatusUpper === 'BANNED' ||
        selfStatusUpper === 'SUSPENDED_BY_ADMIN' ||
        selfStatusUpper === 'CLOSED_BY_USER' ||
        params.role !== undefined ||
        params.adminRoleTier !== undefined ||
        params.adminPermissions !== undefined ||
        params.isKycVerified !== undefined ||
        params.kycStatus !== undefined ||
        params.specialCaseStatus !== undefined ||
        params.trustScore !== undefined
      ) {
        throw AppDomainException.badRequest({
          errorCode: 'ADMIN_SELF_GOVERNANCE_LOCKED',
          messageAr:
            'غير مصرح: لا يمكن للمدير تعطيل حسابه الشخصي أو تعديل صلاحياته أو اعتماد توثيقه وتقييمه بنفسه',
          messageEn:
            'Security violation: Admins cannot deactivate, alter privileges, or self-approve KYC/trust score',
          moduleName: 'admin',
          useCaseName: ManageUserGovernanceUseCase.name,
        });
      }
    }

    const upperAccountStatus = String(params.accountStatus || '').toUpperCase();
    const isDeactivatingOrRestricting =
      params.isActive === false ||
      upperAccountStatus === 'SUSPENDED' ||
      upperAccountStatus === 'BANNED' ||
      upperAccountStatus === 'CLOSED_BY_USER';
    if (
      params.targetUserId === '00000000-0000-4000-8000-000000000003' &&
      (isDeactivatingOrRestricting ||
        params.role !== undefined ||
        params.adminRoleTier !== undefined ||
        params.adminPermissions !== undefined)
    ) {
      throw AppDomainException.forbidden({
        errorCode: 'ROOT_SUPER_ADMIN_PROTECTED',
        messageAr:
          'غير مصرح: حساب المؤسس والمدير التنفيذي الرئيسي للنظام محمي ضد التعطيل أو سحب الصلاحيات',
        messageEn:
          'Forbidden: root founder super_admin account cannot be deactivated or demoted',
        moduleName: 'admin',
        useCaseName: ManageUserGovernanceUseCase.name,
      });
    }

    if (params.actorAdmin) {
      const targetUser = await this.adminRepository.findUserById(params.targetUserId);
      const actorTier = String(
        (params.actorAdmin as { adminRoleTier?: string | null })?.adminRoleTier || 'super_admin',
      ).toLowerCase();
      const targetTier =
        targetUser?.role === UserRole.SUPER_ADMIN
          ? String(
              (targetUser as { adminRoleTier?: string | null })?.adminRoleTier ||
                'super_admin',
            ).toLowerCase()
          : '';
      const requestedTier = String(params.adminRoleTier || '').toLowerCase();
      const grantingManageStaff =
        Array.isArray(params.adminPermissions) &&
        params.adminPermissions.includes('manage_staff');

      if (targetUser && targetUser.role === UserRole.SUPER_ADMIN) {
        this.assertCanManageStaff(params.actorAdmin);
        if (
          targetTier === 'super_admin' &&
          actorTier !== 'super_admin' &&
          (isDeactivatingOrRestricting ||
            params.role !== undefined ||
            params.adminRoleTier !== undefined ||
            params.adminPermissions !== undefined)
        ) {
          throw AppDomainException.forbidden({
            errorCode: 'ADMIN_SUPER_ADMIN_PROTECTION',
            messageAr: 'غير مصرح: تعديل أو تعطيل حساب مدير تنفيذي محصور بالمدير التنفيذي فقط',
            messageEn: 'Only super_admin can modify or deactivate another super_admin account',
            moduleName: 'admin',
            useCaseName: ManageUserGovernanceUseCase.name,
          });
        }
      }
      if (actorTier !== 'super_admin' && (requestedTier === 'super_admin' || grantingManageStaff)) {
        throw AppDomainException.forbidden({
          errorCode: 'ADMIN_PRIVILEGE_ESCALATION_FORBIDDEN',
          messageAr: 'غير مصرح: الترقية إلى رتبة مدير تنفيذي أو منح صلاحية إدارة الموظفين محصور بالمدير التنفيذي فقط',
          messageEn: 'Only super_admin can grant super_admin tier or manage_staff permission',
          moduleName: 'admin',
          useCaseName: ManageUserGovernanceUseCase.name,
        });
      }
    }

    try {
      const updated = await this.adminRepository.updateUserGovernance(params);
      const kyc = (updated as any).kycVerification;
      const rawKycStatus = String(
        (updated as any).kycStatus ||
          kyc?.status ||
          (updated.isKycVerified ? 'verified' : 'pending'),
      ).toLowerCase();
      return {
        id: updated.id,
        fullName: updated.fullName,
        role: updated.role,
        adminRoleTier: updated.adminRoleTier,
        adminPermissions: resolveEffectiveAdminPermissions(
          updated.adminRoleTier,
          (updated as any).adminPermissions,
        ),
        trustScore: Number(updated.trustScore),
        isKycVerified: updated.isKycVerified,
        kycStatus:
          rawKycStatus === 'verified'
            ? 'verified'
            : rawKycStatus === 'rejected'
              ? 'rejected'
              : 'pending',
        kycRejectionReason:
          (updated as any).kycRejectionReason || kyc?.rejectionReason || null,
        isActive: updated.isActive,
        accountStatus: (updated as any).accountStatus || (updated.isActive ? 'ACTIVE' : 'SUSPENDED'),
        suspensionReason: (updated as any).suspensionReason || null,
      };
    } catch (error: any) {
      if (error instanceof AppDomainException) {
        throw error;
      }
      if (error?.code === 'P2025') {
        throw AppDomainException.notFound({
          errorCode: 'ADMIN_TARGET_USER_NOT_FOUND',
          messageAr: 'حساب المستخدم المطلوب تعديل حالته غير موجود',
          messageEn: 'Target user for governance update was not found',
          moduleName: 'admin',
          useCaseName: ManageUserGovernanceUseCase.name,
        });
      }
      throw error;
    }
  }

  /**
   * استرجاع الملف الشامل ٣٦٠ درجة للمستخدم وسجل المخالفات والنزاعات والعقارات والحجوزات والمحفظة وصور الهوية (حصري للإدارة)
   */
  async getUserDossier(userId: string) {
    const dossier = await this.adminRepository.getUserFullDossier(userId);
    if (!dossier.user) {
      throw AppDomainException.notFound({
        errorCode: 'ADMIN_DOSSIER_USER_NOT_FOUND',
        messageAr: 'المستخدم غير موجود',
        messageEn: 'User dossier target was not found',
        moduleName: 'admin',
        useCaseName: ManageUserGovernanceUseCase.name,
      });
    }

    const u = dossier.user as any;
    const kyc = u.kycVerification || null;
    const rawKycStatus = String(
      u.kycStatus || kyc?.status || (u.isKycVerified ? 'verified' : 'pending'),
    ).toLowerCase();
    const kycStatus =
      rawKycStatus === 'verified'
        ? 'verified'
        : rawKycStatus === 'rejected'
          ? 'rejected'
          : 'pending';

    const rawNationalId =
      kyc?.ocrExtractedData?.nationalId ||
      kyc?.ocrExtractedData?.nationalIdNumber ||
      u.nationalIdNumber ||
      kyc?.nationalIdMasked ||
      u.nationalIdMasked ||
      'غير مسجل';
    const maskedDossierNationalId = String(rawNationalId).replace(
      /^(\d{10})\d{4}$/,
      '$1****',
    );

    return {
      user: {
        id: u.id,
        fullName: u.fullName,
        phone: u.phoneNumber,
        email: u.email,
        role: u.role,
        adminRoleTier: u.adminRoleTier || null,
        gender: u.gender || 'male',
        governorateAr: kyc?.governorateOnId || u.governorateAr || u.governorate || 'القاهرة',
        bioAr: u.bioAr || null,
        emergencyContactPhone: u.emergencyContactPhone || null,
        preferredPayoutHandle: u.preferredPayoutHandle || null,
        avatarUrl: u.avatarUrl ? resolvePublicAssetUrl(u.avatarUrl) : null,
        nationalIdNumber: maskedDossierNationalId,
        nationalIdMasked: kyc?.nationalIdMasked || u.nationalIdMasked || 'غير مسجل',
        trustScore: Number(u.trustScore ?? 5),
        availableWalletBalance: Number(u.availableWalletBalance ?? 0),
        escrowHeldBalance: Number(u.escrowHeldBalance ?? 0),
        withdrawnBalance: Number(u.withdrawnBalance ?? 0),
        isKycVerified: Boolean(u.isKycVerified),
        kycStatus,
        kycSubmittedAt: kyc?.createdAt
          ? kyc.createdAt instanceof Date
            ? kyc.createdAt.toISOString()
            : String(kyc.createdAt)
          : null,
        kycReviewedAt: kyc?.verifiedAt
          ? kyc.verifiedAt instanceof Date
            ? kyc.verifiedAt.toISOString()
            : String(kyc.verifiedAt)
          : null,
        kycRejectionReason: u.kycRejectionReason || kyc?.rejectionReason || null,
        biometricScore: Number(kyc?.faceMatchConfidence ?? 0),
        kycFullNameOnId: kyc?.fullNameOnId || null,
        kycBirthDate: kyc?.birthDate || null,
        kycGenderOnId: kyc?.genderOnId || null,
        nationalIdFrontUrl: kyc?.idFrontImagePath || u.idFrontImagePath || null,
        nationalIdBackUrl: kyc?.idBackImagePath || u.idBackImagePath || null,
        selfieWithIdUrl: kyc?.selfieLiveImagePath || u.selfieLiveImagePath || null,
        intentProofType: kyc?.intentProofType || null,
        intentProofUrl: kyc?.intentProofImagePath || null,
        specialCaseType: u.specialCaseType || null,
        specialCaseInstitution: u.specialCaseInstitution || null,
        specialCaseDocUrl: u.specialCaseDocUrl || null,
        specialCaseStatus: u.specialCaseStatus || null,
        isActive: u.isActive,
        accountStatus: u.accountStatus || (u.isActive ? 'ACTIVE' : 'SUSPENDED'),
        suspensionReason: u.suspensionReason || null,
        createdAt:
          u.createdAt instanceof Date
            ? u.createdAt.toISOString()
            : String(u.createdAt || new Date().toISOString()),
        lastLoginAt:
          u.lastLoginAt instanceof Date
            ? u.lastLoginAt.toISOString()
            : u.lastLoginAt
              ? String(u.lastLoginAt)
              : null,
      },
      riskSummary: dossier.riskSummary,
      properties: (dossier.properties || []).map((p: any) => {
        const imgs = Array.isArray(p.images)
          ? p.images
              .map((img: any) =>
                resolvePublicAssetUrl(
                  typeof img === 'string' ? img : img?.imageUrl || '',
                ),
              )
              .filter(Boolean)
          : [];
        return {
          id: p.id,
          titleAr: p.title || p.titleAr || 'وحدة سكنية',
          description: p.description || '',
          governorateAr: p.governorate || p.governorateAr || 'القاهرة',
          city: p.city || '',
          safeZoneNameAr: p.safeZoneName || p.safeZoneNameAr || '',
          unitType: p.unitType || 'entire_apartment',
          pricePerNightEgp: Number(p.nightlyPrice ?? p.basePricePerNight ?? p.pricePerNightEgp ?? 0),
          securityDepositEgp: Number(p.securityDeposit ?? p.securityDepositAmount ?? p.securityDepositEgp ?? 0),
          isActive: p.isActive !== false,
          isApproved: p.isApproved !== false,
          moderationStatus: p.moderationStatus || 'APPROVED',
          moderationNotes: p.moderationNotes || null,
          imageUrl: imgs[0] || (p.imageUrl ? resolvePublicAssetUrl(p.imageUrl) : null),
          images: imgs,
          verificationVideoUrl: p.verificationVideoKey
            ? resolvePublicAssetUrl(p.verificationVideoKey)
            : null,
          createdAt: p.createdAt instanceof Date ? p.createdAt.toISOString() : String(p.createdAt || ''),
        };
      }),
      bookingsAsGuest: (dossier.bookingsAsGuest || []).map((b: any) => ({
        id: b.id,
        propertyId: b.propertyId,
        propertyTitleAr: b.property?.title || b.propertyTitleAr || 'وحدة سكنية',
        hostId: b.property?.hostId || b.hostId || '',
        hostName: b.property?.host?.fullName || b.hostFullNameAr || 'المالك',
        checkInDate: b.checkInDate instanceof Date ? b.checkInDate.toISOString().slice(0, 10) : String(b.checkInDate || '').slice(0, 10),
        checkOutDate: b.checkOutDate instanceof Date ? b.checkOutDate.toISOString().slice(0, 10) : String(b.checkOutDate || '').slice(0, 10),
        nightsCount: Number(b.nightsCount ?? 1),
        status: b.status,
        grossRentEgp: Number(b.grossRent ?? b.grossRentEgp ?? 0),
        securityDepositEgp: Number(b.securityDeposit ?? b.securityDepositEgp ?? 0),
        totalAmountEgp:
          Number(b.financialSnapshotJson?.totalGuestHold) ||
          Number(b.netHostRent ?? b.grossRent ?? 0) +
            Number(b.platformFee ?? 0) +
            Number(b.securityDeposit ?? 0),
        contractId: b.digitalContract?.id || `RAHAL-EG-${String(b.id).slice(0, 8).toUpperCase()}`,
        contractPdfUrl: `/api/v1/contracts/${encodeURIComponent(b.id)}/download`,
        hasDispute: Boolean(b.dispute || b.status === 'DISPUTED'),
        createdAt: b.createdAt instanceof Date ? b.createdAt.toISOString() : String(b.createdAt || ''),
      })),
      bookingsAsHost: (dossier.bookingsAsHost || []).map((b: any) => ({
        id: b.id,
        propertyId: b.propertyId,
        propertyTitleAr: b.property?.title || b.propertyTitleAr || 'وحدة سكنية',
        guestId: b.guestId || '',
        guestName: b.guest?.fullName || b.guestFullNameAr || 'المستأجر',
        checkInDate: b.checkInDate instanceof Date ? b.checkInDate.toISOString().slice(0, 10) : String(b.checkInDate || '').slice(0, 10),
        checkOutDate: b.checkOutDate instanceof Date ? b.checkOutDate.toISOString().slice(0, 10) : String(b.checkOutDate || '').slice(0, 10),
        nightsCount: Number(b.nightsCount ?? 1),
        status: b.status,
        netHostRentEgp: Number(b.netHostRent ?? b.grossRent ?? 0),
        securityDepositEgp: Number(b.securityDeposit ?? 0),
        contractId: b.digitalContract?.id || `RAHAL-EG-${String(b.id).slice(0, 8).toUpperCase()}`,
        contractPdfUrl: `/api/v1/contracts/${encodeURIComponent(b.id)}/download`,
        hasDispute: Boolean(b.dispute || b.status === 'DISPUTED'),
        createdAt: b.createdAt instanceof Date ? b.createdAt.toISOString() : String(b.createdAt || ''),
      })),
      payoutRequests: (dossier.payoutRequests || []).map((p: any) => ({
        id: p.id,
        amountEgp: Number(p.amountEgp ?? p.amount ?? 0),
        method: p.method || p.payoutMethod || 'INSTAPAY',
        destinationIdentifier: p.accountIdentifier || p.destinationIdentifier || '',
        status: p.status || 'PENDING',
        referenceCode: p.transactionRef || p.referenceCode || `PAYOUT-${String(p.id).slice(0, 8).toUpperCase()}`,
        receiptUrl: p.receiptUrl ? resolvePublicAssetUrl(p.receiptUrl) : null,
        adminNotes: p.adminNotes || null,
        createdAt: p.createdAt instanceof Date ? p.createdAt.toISOString() : String(p.createdAt || ''),
      })),
      ledgerEntries: (dossier.ledgerEntries || []).map((l: any) => ({
        id: l.id,
        bookingId: l.bookingId || null,
        type: l.type,
        direction: l.direction,
        amountEgp: Number(l.amountEgp ?? l.amount ?? 0),
        balanceAfterEgp: Number(l.balanceAfterEgp ?? 0),
        descriptionAr: l.descriptionAr || l.description || 'معاملة مالية',
        createdAt: l.createdAt instanceof Date ? l.createdAt.toISOString() : String(l.createdAt || ''),
      })),
      flaggedInquiries: (dossier.flaggedInquiries || []).map((r: any) => ({
        id: r.id,
        propertyId: r.propertyId,
        propertyTitle: r.property?.title || 'وحدة سكنية',
        receiverId: r.receiverId,
        receiverName: r.receiver?.fullName || 'مستخدم',
        messageText: r.messageText,
        flaggedReason: r.flaggedReason || 'مخالفة قواعد التواصل',
        createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
      })),
      disputes: (dossier.disputes || []).map((d: any) => {
        const bId = d.bookingId || d.booking?.id || '';
        const evidencePhotos: string[] = Array.isArray(d.evidenceImageUrls)
          ? d.evidenceImageUrls
          : Array.isArray(d.evidencePhotos)
            ? d.evidencePhotos
            : [];
        return {
          id: d.id,
          bookingId: bId,
          referenceNumber: `EG-FORENSIC-${String(bId).slice(0, 8).toUpperCase()}`,
          policeReportPdfUrl: `/api/v1/disputes/booking/${encodeURIComponent(bId)}/police-report.pdf`,
          contractPdfUrl: `/api/v1/contracts/${encodeURIComponent(bId)}/download`,
          propertyTitle: d.booking?.property?.title || 'وحدة سكنية',
          status: d.status,
          reason: d.reason || d.description || 'نزاع أو مطالبة تأمين',
          claimedAmountEgp: Number(d.claimedAmount ?? d.claimedAmountEgp ?? d.booking?.securityDeposit ?? 0),
          frozenDepositEgp: Number(d.frozenDepositEgp ?? d.booking?.securityDeposit ?? 0),
          evidenceImageUrls: evidencePhotos,
          resolutionType: d.resolutionType || null,
          adminNotes: d.adminNotes || null,
          createdAt: d.createdAt instanceof Date ? d.createdAt.toISOString() : String(d.createdAt),
        };
      }),
      adminActions: (dossier.adminActions || []).map((a: any) => ({
        id: a.id,
        action: a.action,
        actorName: a.actor?.fullName || 'الإدارة',
        metadataJson: a.metadataJson || {},
        createdAt: a.createdAt instanceof Date ? a.createdAt.toISOString() : String(a.createdAt),
      })),
      notifications: (dossier.notifications || []).map((n: any) => ({
        id: n.id,
        type: n.type,
        titleAr: n.titleAr,
        bodyAr: n.bodyAr,
        actionUrl: n.actionUrl || null,
        isRead: Boolean(n.isRead),
        createdAt: n.createdAt instanceof Date ? n.createdAt.toISOString() : String(n.createdAt || ''),
      })),
      depositClaims: ((dossier as any).depositClaims || []).map((c: any) => {
        const rawPhotos = Array.isArray(c.evidencePhotos) ? c.evidencePhotos : [];
        return {
          id: c.id,
          bookingId: c.bookingId,
          propertyTitle: c.booking?.property?.title || c.propertyTitle || 'وحدة سكنية',
          hostId: c.hostId,
          guestId: c.guestId,
          claimedAmountEgp: Number(c.claimedAmountEgp ?? 0),
          resolvedAmountEgp:
            c.resolvedAmountEgp !== null && c.resolvedAmountEgp !== undefined
              ? Number(c.resolvedAmountEgp)
              : null,
          reasonAr: c.reasonAr || c.description || 'مطالبة تأمين',
          status: c.status || 'PENDING_REVIEW',
          evidencePhotos: rawPhotos
            .map((ph: any) => resolvePublicAssetUrl(String(ph || '')))
            .filter(Boolean),
          adminNotes: c.adminNotes || null,
          createdAt: c.createdAt instanceof Date ? c.createdAt.toISOString() : String(c.createdAt || ''),
        };
      }),
      documents: (() => {
        const docs: Array<{
          category: string;
          labelAr: string;
          url: string;
          status?: string | null;
        }> = [];
        if (kyc?.idFrontImagePath || u.idFrontImagePath) {
          docs.push({
            category: 'KYC_ID_FRONT',
            labelAr: 'الرقم القومي (الأمامي)',
            url: String(kyc?.idFrontImagePath || u.idFrontImagePath),
            status: kycStatus,
          });
        }
        if (kyc?.idBackImagePath || u.idBackImagePath) {
          docs.push({
            category: 'KYC_ID_BACK',
            labelAr: 'الرقم القومي (الخلفي)',
            url: String(kyc?.idBackImagePath || u.idBackImagePath),
            status: kycStatus,
          });
        }
        if (kyc?.selfieLiveImagePath || u.selfieLiveImagePath) {
          docs.push({
            category: 'KYC_SELFIE',
            labelAr: 'الصورة الحية (سيلفي التحقق)',
            url: String(kyc?.selfieLiveImagePath || u.selfieLiveImagePath),
            status: kycStatus,
          });
        }
        if (kyc?.intentProofImagePath) {
          docs.push({
            category: 'INTENT_PROOF',
            labelAr: `مستند إثبات الغرض (${kyc?.intentProofType || 'عام'})`,
            url: String(kyc.intentProofImagePath),
            status: kycStatus,
          });
        }
        if (u.specialCaseDocUrl) {
          docs.push({
            category: 'SUPPLEMENTARY_RECORD',
            labelAr: `مستند داخلي تكميلي (${u.specialCaseType || 'حالة خاصة'})`,
            url: String(u.specialCaseDocUrl),
            status: u.specialCaseStatus || null,
          });
        }
        return docs;
      })(),
    };
  }

  /**
   * البحث الموحد الشامل للإدارة (مستخدمون، حجوزات، عقود، محاضر شرطة ونزاعات)
   */
  async globalLookup(query: string) {
    const res = await this.adminRepository.globalAdminLookup(query);
    return {
      query: res.query,
      users: (res.users || []).map((u: any) => ({
        id: u.id,
        fullName: u.fullName,
        phone: u.phoneNumber,
        email: u.email,
        role: u.role,
        isActive: u.isActive,
        isKycVerified: u.isKycVerified,
        nationalIdMasked: u.kycVerification?.nationalIdMasked || u.nationalIdMasked || 'غير مسجل',
        availableWalletBalance: Number(u.availableWalletBalance ?? 0),
      })),
      properties: (res.properties || []).map((p: any) => ({
        id: p.id,
        titleAr: p.title || p.titleAr || 'وحدة سكنية',
        governorateAr: p.governorate || '',
        safeZoneNameAr: p.safeZoneName || '',
        hostId: p.hostId || p.host?.id || '',
        hostName: p.host?.fullName || 'المالك',
        pricePerNightEgp: Number(p.nightlyPrice ?? p.pricePerNightEgp ?? 0),
        moderationStatus: p.moderationStatus || (p.isApproved ? 'APPROVED' : 'PENDING'),
        isActive: p.isActive !== false,
      })),
      bookings: (res.bookings || []).map((b: any) => ({
        id: b.id,
        propertyId: b.propertyId,
        propertyTitleAr: b.property?.title || 'وحدة سكنية',
        guestId: b.guestId,
        guestName: b.guest?.fullName || 'المستأجر',
        hostId: b.property?.hostId || '',
        hostName: b.property?.host?.fullName || 'المالك',
        status: b.status,
        checkInDate: b.checkInDate instanceof Date ? b.checkInDate.toISOString().slice(0, 10) : String(b.checkInDate || '').slice(0, 10),
        checkOutDate: b.checkOutDate instanceof Date ? b.checkOutDate.toISOString().slice(0, 10) : String(b.checkOutDate || '').slice(0, 10),
        contractPdfUrl: `/api/v1/contracts/${encodeURIComponent(b.id)}/download`,
      })),
      disputes: (res.disputes || []).map((d: any) => {
        const bId = d.bookingId || d.booking?.id || '';
        return {
          id: d.id,
          bookingId: bId,
          referenceNumber: `EG-FORENSIC-${String(bId).slice(0, 8).toUpperCase()}`,
          propertyTitleAr: d.booking?.property?.title || 'وحدة سكنية',
          status: d.status,
          reasonAr: d.description || d.reasonCode || 'نزاع حجز',
          claimedAmountEgp: Number(d.claimedAmount ?? 0),
          policeReportPdfUrl: `/api/v1/disputes/booking/${encodeURIComponent(bId)}/police-report.pdf`,
        };
      }),
      hashVerification: res.hashVerification || null,
    };
  }
}
