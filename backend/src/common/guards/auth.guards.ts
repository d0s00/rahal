import { CanActivate, ExecutionContext, HttpStatus, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../infrastructure/prisma/prisma.module';
import { resolveJwtSigningSecret } from '../config/env.validation';
import { AuthenticatedRequest, ROLES_METADATA_KEY } from '../decorators/auth.decorators';
import { AppDomainException } from '../exceptions/app-domain.exception';
import { TokenRevocationService } from '../security/token-revocation.service';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { resolveEffectiveAdminPermissions } from '../constants/platform.constants';

// --- Merged from jwt-auth.guard.ts ---
/**
 * واجهة تمثل حمولة رمز المصادقة JWT المعتمد لمنصة رحال.
 */
export interface RahalJwtPayload {
  readonly sub: string;
  readonly firebaseUid: string;
  readonly role: string;
  readonly email?: string;
  readonly phoneNumber?: string;
  readonly jti?: string;
  readonly typ?: string;
  readonly purpose?: string;
  readonly exp?: number;
}

/**
 * حارس التحقق من هوية المستخدم ورموز JWT (JWT Auth Guard).
 *
 * يقبل حصرياً رموز HS256 JWT الموقّعة والصالحة وغير المُبطلة.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly jwtSecret: string;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    @Optional()
    private readonly tokenRevocationService?: TokenRevocationService,
  ) {
    this.jwtSecret = resolveJwtSigningSecret(this.configService);
  }

  /**
   * التحقق من وجود وصحة رمز Bearer JWT في ترويسة الطلب وتحميل كيان المستخدم.
   *
   * @param context سياق تنفيذ الطلب في NestJS.
   * @returns {Promise<boolean>} وعد بصواب عند نجاح التحقق وصلاحية الحساب.
   * @throws {AppDomainException} في حال غياب التوكن، انتهاء صلاحيته، عدم وجود الحساب، أو تعطيله.
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader =
      (request.headers['authorization'] as string) ||
      (request.headers['Authorization'] as string);

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw AppDomainException.unauthorized({
        errorCode: 'MISSING_JWT_BEARER_TOKEN',
        messageAr: 'يرجى تسجيل الدخول وإرفاق رمز الجلسة (Bearer JWT) للمتابعة',
        messageEn: 'Missing or malformed Authorization Bearer token',
        moduleName: 'auth',
        useCaseName: 'JwtAuthGuard',
      });
    }

    const token = authHeader.slice('Bearer '.length).trim();
    let userIdOrUid: string | null = null;

    try {
      const decoded = await this.jwtService.verifyAsync<RahalJwtPayload>(
        token,
        {
          secret: this.jwtSecret,
          algorithms: ['HS256'],
        },
      );
      // Reject non-access JWTs (e.g., onboarding tokens or check-in QR tokens)
      if (decoded.purpose && decoded.purpose !== 'access') {
        throw new Error('INVALID_TOKEN_PURPOSE');
      }
      if (decoded.typ && decoded.typ !== 'access') {
        throw new Error('INVALID_TOKEN_TYPE');
      }
      // Check server-side revocation list (logout invalidation)
      if (this.tokenRevocationService) {
        const revokeKey = decoded.jti || token;
        const isRevoked = await this.tokenRevocationService.isTokenRevoked(revokeKey);
        if (isRevoked) {
          throw new Error('TOKEN_REVOKED');
        }
      }
      userIdOrUid = decoded.sub || decoded.firebaseUid;
    } catch {
      throw AppDomainException.unauthorized({
        errorCode: 'INVALID_OR_EXPIRED_JWT_TOKEN',
        messageAr: 'انتهت صلاحية رمز الجلسة أو أنه غير صالح؛ يرجى إعادة تسجيل الدخول',
        messageEn: 'Invalid or expired JWT Bearer token',
        moduleName: 'auth',
        useCaseName: 'JwtAuthGuard',
      });
    }

    if (!userIdOrUid) {
      throw AppDomainException.unauthorized({
        errorCode: 'INVALID_JWT_SUBJECT',
        messageAr: 'تعذر التحقق من هوية المستخدم داخل رمز الجلسة',
        messageEn: 'JWT token does not contain a valid user subject',
        moduleName: 'auth',
        useCaseName: 'JwtAuthGuard',
      });
    }

    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        userIdOrUid,
      );

    // Direct PostgreSQL lookup by UUID or Firebase UID
    let user = isUuid
      ? await this.prisma.user.findUnique({ where: { id: userIdOrUid } })
      : await this.prisma.user.findUnique({ where: { firebaseUid: userIdOrUid } });

    if (!user && isUuid) {
      user = await this.prisma.user.findUnique({ where: { firebaseUid: userIdOrUid } });
    }

    if (!user) {
      throw AppDomainException.unauthorized({
        errorCode: 'USER_ACCOUNT_NOT_FOUND',
        messageAr: 'حساب المستخدم المرتبط بهذه الجلسة غير موجود في قاعدة البيانات',
        messageEn: 'Authenticated user record does not exist in PostgreSQL',
        moduleName: 'auth',
        useCaseName: 'JwtAuthGuard',
      });
    }

    const normalizedAccountStatus = String(
      (user as any).accountStatus || 'active',
    )
      .trim()
      .toLowerCase();
    if (
      !user.isActive ||
      (normalizedAccountStatus !== 'active' && normalizedAccountStatus !== '')
    ) {
      throw AppDomainException.forbidden({
        errorCode: 'USER_ACCOUNT_DEACTIVATED',
        messageAr: 'تم إيقاف أو تعطيل هذا الحساب؛ يرجى التواصل مع الإدارة الرقابية',
        messageEn: 'User account is suspended or deactivated',
        moduleName: 'auth',
        useCaseName: 'JwtAuthGuard',
      });
    }

    request.user = user;
    request.firebaseIdentity = {
      firebaseUid: user.firebaseUid,
      phoneNumber: user.phoneNumber,
      email: user.email || undefined,
    };

    return true;
  }
}

// --- Merged from optional-jwt-auth.guard.ts ---
/**
 * حارس مصادقة اختياري (Optional JWT Guard):
 * يقرأ رمز Bearer JWT أو ترويسات الهوية إن وُجدت ويرفق `request.user`،
 * دون رفض الزوار غير المسجلين على نقاط النهاية العامة (مثل تفاصيل العقار).
 */
@Injectable()
export class OptionalJwtAuthGuard extends JwtAuthGuard {
  override async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader =
      (request?.headers?.['authorization'] as string | undefined) ||
      (request?.headers?.['Authorization'] as string | undefined);

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return true;
    }

    try {
      return await super.canActivate(context);
    } catch {
      request.user = undefined;
      return true;
    }
  }
}

// --- Merged from roles.guard.ts ---
/**
 * حارس التحكم في الصلاحيات بناءً على دور المستخدم (Roles Guard).
 *
 * يضمن اقتصار الوصول إلى الموارد على المستخدمين المصرح لهم بأدوار محددة (ضيف، مضيف، مشرف).
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  /**
   * التحقق من صلاحية دور المستخدم في سياق الطلب مقارنة بالأدوار المحددة بالمسار.
   *
   * @param context سياق تنفيذ الطلب في NestJS.
   * @returns {boolean} صواب إذا كان للمستخدم الصلاحية الكافية أو كان مديراً عاماً.
   * @throws {AppDomainException} عند عدم تسجيل الدخول أو عدم كفاية الصلاحية.
   */
  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<readonly UserRole[]>(
      ROLES_METADATA_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request?.user;

    if (!user) {
      throw AppDomainException.unauthorized({
        errorCode: 'AUTHENTICATION_REQUIRED',
        messageAr: 'يجب تسجيل الدخول للوصول إلى هذا المسار',
        messageEn: 'Authentication required before role authorization',
        moduleName: 'auth',
        useCaseName: 'RolesGuard',
      });
    }

    // Super Admin has global architectural clearance across all roles
    if (
      user.role !== UserRole.SUPER_ADMIN &&
      !requiredRoles.includes(user.role)
    ) {
      throw AppDomainException.forbidden({
        errorCode: 'ROLE_ACCESS_DENIED',
        messageAr: `هذا الإجراء يتطلب صلاحية (${requiredRoles.join(' أو ')}) بينما حسابك الحالي (${user.role})`,
        messageEn: `Insufficient role: required [${requiredRoles.join(', ')}], got ${user.role}`,
        moduleName: 'auth',
        useCaseName: 'RolesGuard',
      });
    }

    return true;
  }
}

// --- Merged from admin-role.guard.ts ---
/**
 * حارس حماية بوابات ولوحات التحكم الإدارية (Admin Role Guard).
 *
 * يفحص دور المستخدم المسجل ورتبته الإدارية لمنع وصول أي موظف إلى مسارات تتجاوز صلاحياته المعتمدة.
 */
@Injectable()
export class AdminRoleGuard implements CanActivate {
  /**
   * التحقق من صلاحية المستخدم الحالية ونوع العملية المطلوبة مقارنة برتبته الإدارية.
   *
   * @param context سياق تنفيذ الطلب في NestJS.
   * @returns {boolean} صواب إذا كان المشرف يملك الصلاحية المطلوبة.
   * @throws {AppDomainException} استثناء حظر وصول ثنائي اللغة في حال نقص الصلاحيات.
   */
  canActivate(context: ExecutionContext): boolean {
    // [خطوة 1] استخراج المستخدم والتحقق O(1) من امتلاكه دور SUPER_ADMIN الأساسي كحد أدنى للدخول.
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request?.user;

    if (!user || user.role !== UserRole.SUPER_ADMIN) {
      throw AppDomainException.forbidden({
        errorCode: 'SUPER_ADMIN_ONLY_ENDPOINT',
        messageAr: 'غير مصرح: هذه اللوحة الرقابية مخصصة حصرياً للمدير التنفيذي والرقابي (SUPER_ADMIN)',
        messageEn: 'Access denied: SUPER_ADMIN role is strictly required',
        moduleName: 'admin',
        useCaseName: 'AdminRoleGuard',
      });
    }

    // [خطوة 2] تطبيق مبدأ الثقة الصفرية (Zero-Trust): قراءة الرتبة الإدارية من قاعدة البيانات فقط دون قبول أي ترويسات خارجية.
    // Zero-Trust Privilege Tier Enforcement:
    // Any user holding `UserRole.SUPER_ADMIN` without an explicit sub-tier in `adminRoleTier`
    // defaults to full `'super_admin'` authority. Sub-tier staff (`finance_admin`, `trust_safety_admin`,
    // `ops_moderator`) are strictly bound to their persisted `adminRoleTier` in production.
    const persistedTier = (user as { adminRoleTier?: string | null }).adminRoleTier;
    const tier = String(persistedTier || 'super_admin').toLowerCase();

    const explicitPermissions = Array.isArray(
      (user as { adminPermissions?: unknown }).adminPermissions,
    )
      ? ((user as { adminPermissions?: string[] }).adminPermissions as string[])
      : null;

    const effectiveExplicitPermissions = explicitPermissions;

    // [خطوة 3] بناء مجموعة Set لصلاحيات الموظف الفعالة للبحث السريع بتعقيد O(1) على كل بوابة مسار.
    const effectivePerms = new Set(
      resolveEffectiveAdminPermissions(tier, effectiveExplicitPermissions),
    );
    const effectiveIsRootSuperAdmin =
      tier === 'super_admin' &&
      (!effectiveExplicitPermissions || effectivePerms.has('manage_staff'));

    // [خطوة 4] تحليل مسار الطلب (بدون معاملات الاستعلام Query String) لتطبيق مصفوفة الصلاحيات الموحدة.
    const method = String(request.method || 'GET').toUpperCase();
    const rawUrl = String(request.originalUrl || request.url || '');
    const url = rawUrl.split('?')[0].toLowerCase();

    if (
      (url.includes('/stats') || url.includes('/kpis')) &&
      !effectiveIsRootSuperAdmin &&
      !effectivePerms.has('manage_finances') &&
      !effectivePerms.has('manage_properties') &&
      !effectivePerms.has('manage_users') &&
      !effectivePerms.has('manage_disputes')
    ) {
      throw AppDomainException.forbidden({
        errorCode: 'ADMIN_TIER_FORBIDDEN_KPI_STATS',
        messageAr: 'غير مصرح: عرض إحصائيات المنصة غير مفعل لهذا الحساب',
        messageEn: 'Access denied: admin dashboard KPI permission is required',
        moduleName: 'admin',
        useCaseName: 'AdminRoleGuard',
      });
    }

    if (url.includes('/staff') && !effectivePerms.has('manage_staff')) {
      throw AppDomainException.forbidden({
        errorCode: 'ADMIN_TIER_FORBIDDEN_STAFF_GOVERNANCE',
        messageAr: 'غير مصرح: إدارة الطاقم الرقابي وصلاحياتهم غير مفعلة لهذا الحساب',
        messageEn: 'Access denied: manage_staff permission is required to access admin staff',
        moduleName: 'admin',
        useCaseName: 'AdminRoleGuard',
      });
    }

    if (
      url.includes('/audit-logs') &&
      !effectivePerms.has('view_audit_logs') &&
      !effectivePerms.has('manage_staff')
    ) {
      throw AppDomainException.forbidden({
        errorCode: 'ADMIN_TIER_FORBIDDEN_AUDIT_LOGS',
        messageAr: 'غير مصرح: الاطلاع على سجل الرقابة غير مفعل لهذا الحساب',
        messageEn: 'Access denied: view_audit_logs permission is required',
        moduleName: 'admin',
        useCaseName: 'AdminRoleGuard',
      });
    }

    if (
      url.includes('/financial-config') &&
      !effectivePerms.has('manage_financial_config') &&
      !(method === 'GET' && effectivePerms.has('manage_finances'))
    ) {
      throw AppDomainException.forbidden({
        errorCode: 'ADMIN_TIER_FORBIDDEN_FINANCE',
        messageAr: 'غير مصرح: السياسات المالية والعمولات غير مفعلة لهذا الحساب',
        messageEn: 'Access denied: manage_financial_config permission is required',
        moduleName: 'admin',
        useCaseName: 'AdminRoleGuard',
      });
    }

    if (
      url.includes('/coupons') &&
      !effectivePerms.has('manage_finances') &&
      !effectivePerms.has('manage_financial_config')
    ) {
      throw AppDomainException.forbidden({
        errorCode: 'ADMIN_TIER_FORBIDDEN_FINANCE',
        messageAr: 'غير مصرح: إدارة الكوبونات غير مفعلة لهذا الحساب',
        messageEn: 'Access denied: manage_finances or manage_financial_config permission is required',
        moduleName: 'admin',
        useCaseName: 'AdminRoleGuard',
      });
    }

    if (
      (url.includes('/finances/') ||
        url.includes('/payouts') ||
        (url.includes('/deposits') && !url.includes('/deposits/claims'))) &&
      !effectivePerms.has('manage_finances')
    ) {
      throw AppDomainException.forbidden({
        errorCode: 'ADMIN_TIER_FORBIDDEN_FINANCE',
        messageAr: 'غير مصرح: الخزينة والتحويلات والعمليات المالية غير مفعلة لهذا الحساب',
        messageEn: 'Access denied: manage_finances permission is required',
        moduleName: 'admin',
        useCaseName: 'AdminRoleGuard',
      });
    }

    if (
      url.includes('/deposits/claims') &&
      !effectivePerms.has('manage_finances') &&
      !effectivePerms.has('manage_disputes')
    ) {
      throw AppDomainException.forbidden({
        errorCode: 'ADMIN_TIER_FORBIDDEN_DISPUTE_CLAIMS',
        messageAr: 'غير مصرح: مراجعة مطالبات التأمين غير مفعلة لهذا الحساب',
        messageEn: 'Access denied: manage_disputes or manage_finances permission is required',
        moduleName: 'admin',
        useCaseName: 'AdminRoleGuard',
      });
    }

    if (url.includes('/sandbox/') && !effectiveIsRootSuperAdmin) {
      throw AppDomainException.forbidden({
        errorCode: 'ADMIN_TIER_FORBIDDEN_SANDBOX',
        messageAr: 'غير مصرح: أدوات بيئة الاختبار مسموحة حصرياً للمدير التنفيذي (super_admin)',
        messageEn: 'Access denied: Only super_admin can execute sandbox operations',
        moduleName: 'admin',
        useCaseName: 'AdminRoleGuard',
      });
    }

    if (
      url.includes('/users') &&
      method === 'DELETE' &&
      !effectiveIsRootSuperAdmin &&
      !effectivePerms.has('manage_staff')
    ) {
      throw AppDomainException.forbidden({
        errorCode: 'ADMIN_TIER_FORBIDDEN_DELETE_USER',
        messageAr: 'غير مصرح: أرشفة الحسابات غير مفعلة لهذا الحساب',
        messageEn: 'Access denied: manage_staff permission is required to archive users',
        moduleName: 'admin',
        useCaseName: 'AdminRoleGuard',
      });
    }

    if (
      url.includes('/users') &&
      url.includes('/dossier') &&
      !effectivePerms.has('manage_users') &&
      !effectivePerms.has('manage_staff')
    ) {
      throw AppDomainException.forbidden({
        errorCode: 'ADMIN_TIER_FORBIDDEN_USER_DOSSIER',
        messageAr: 'غير مصرح: الاطلاع على الملف الشامل للمستخدم ووثائقه محصور بصلاحية إدارة المستخدمين',
        messageEn: 'Access denied: manage_users or manage_staff permission is required for user dossiers',
        moduleName: 'admin',
        useCaseName: 'AdminRoleGuard',
      });
    }

    if (
      url.includes('/users') &&
      !effectivePerms.has('manage_users') &&
      !effectivePerms.has('manage_staff') &&
      !(method === 'GET' && effectivePerms.has('manage_notifications'))
    ) {
      throw AppDomainException.forbidden({
        errorCode: 'ADMIN_TIER_FORBIDDEN_USER_GOVERNANCE',
        messageAr: 'غير مصرح: إدارة المستخدمين أو اعتماد الهوية غير مفعلة لهذا الحساب',
        messageEn: 'Access denied: manage_users permission is required',
        moduleName: 'admin',
        useCaseName: 'AdminRoleGuard',
      });
    }

    if (url.includes('/properties') && !effectivePerms.has('manage_properties')) {
      throw AppDomainException.forbidden({
        errorCode: 'ADMIN_TIER_FORBIDDEN_PROPERTY_MODERATION',
        messageAr: 'غير مصرح: الإشراف على العقارات أو تعليقها غير مفعل لهذا الحساب',
        messageEn: 'Access denied: manage_properties permission is required',
        moduleName: 'admin',
        useCaseName: 'AdminRoleGuard',
      });
    }

    if (url.includes('/disputes') && !effectivePerms.has('manage_disputes')) {
      throw AppDomainException.forbidden({
        errorCode: 'ADMIN_TIER_FORBIDDEN_DISPUTE_RESOLUTION',
        messageAr: 'غير مصرح: الفصل في النزاعات غير مفعل لهذا الحساب',
        messageEn: 'Access denied: manage_disputes permission is required',
        moduleName: 'admin',
        useCaseName: 'AdminRoleGuard',
      });
    }

    if (
      url.includes('/inquiries/') &&
      !effectivePerms.has('manage_properties') &&
      !effectivePerms.has('manage_users')
    ) {
      throw AppDomainException.forbidden({
        errorCode: 'ADMIN_TIER_FORBIDDEN_FLAGGED_CHATS',
        messageAr: 'غير مصرح: مراقبة المحادثات المحجوبة غير مفعلة لهذا الحساب',
        messageEn: 'Access denied: manage_properties or manage_users permission is required',
        moduleName: 'admin',
        useCaseName: 'AdminRoleGuard',
      });
    }

    if (url.includes('/notifications/') && !effectivePerms.has('manage_notifications')) {
      throw AppDomainException.forbidden({
        errorCode: 'ADMIN_TIER_FORBIDDEN_NOTIFICATIONS',
        messageAr: 'غير مصرح: إرسال الإشعارات غير مفعل لهذا الحساب',
        messageEn: 'Access denied: manage_notifications permission is required',
        moduleName: 'admin',
        useCaseName: 'AdminRoleGuard',
      });
    }

    // [خطوة 5] قفل تعديل أو نشر إصدارات العقود القانونية على المدير التنفيذي أو صلاحية manage_staff فقط.
    if (
      url.includes('/contracts/versions') &&
      method !== 'GET' &&
      !effectiveIsRootSuperAdmin &&
      !effectivePerms.has('manage_staff')
    ) {
      throw AppDomainException.forbidden({
        errorCode: 'ADMIN_TIER_FORBIDDEN_CONTRACT_GOVERNANCE',
        messageAr: 'غير مصرح: تعديل أو نشر إصدارات العقود القانونية محصور بالمدير التنفيذي أو الحوكمة القانونية',
        messageEn: 'Access denied: super_admin or manage_staff permission is required to mutate contract versions',
        moduleName: 'admin',
        useCaseName: 'AdminRoleGuard',
      });
    }

    if (
      url.includes('/contracts') &&
      !effectivePerms.has('manage_disputes') &&
      !effectivePerms.has('manage_finances') &&
      !effectivePerms.has('manage_staff')
    ) {
      throw AppDomainException.forbidden({
        errorCode: 'ADMIN_TIER_FORBIDDEN_CONTRACTS',
        messageAr: 'غير مصرح: الاطلاع على العقود الرقمية غير مفعل لهذا الحساب',
        messageEn: 'Access denied: manage_disputes or manage_finances permission is required',
        moduleName: 'admin',
        useCaseName: 'AdminRoleGuard',
      });
    }

    if (
      url.includes('/lookup') &&
      !effectivePerms.has('manage_users') &&
      !effectivePerms.has('manage_disputes') &&
      !effectivePerms.has('manage_staff')
    ) {
      throw AppDomainException.forbidden({
        errorCode: 'ADMIN_TIER_FORBIDDEN_LOOKUP',
        messageAr: 'غير مصرح: البحث الجنائي الشامل غير مفعل لهذا الحساب',
        messageEn: 'Access denied: manage_users or manage_disputes permission is required',
        moduleName: 'admin',
        useCaseName: 'AdminRoleGuard',
      });
    }

    // [خطوة 6] اجتياز كافة بوابات الصلاحيات الدقيقة والسماح بمرور الطلب إلى وحدة التحكم.
    return true;
  }
}

// --- Merged from verified-user.guard.ts ---
/**
 * حارس التحقق من اكتمال التوثيق الرسمي للهوية (Verified User Guard).
 *
 * يمنع المستخدمين غير الموثقين من تنفيذ الإجراءات المحمية في المنصة.
 */
@Injectable()
export class VerifiedUserGuard implements CanActivate {
  /**
   * فحص حالة توثيق الهوية الوطنية للمستخدم الحالي والسماح بالمرور فقط في حال اكتمال التوثيق.
   *
   * @param context سياق تنفيذ الطلب في NestJS.
   * @returns {boolean} صواب إذا كان المستخدم موثقاً ونشطاً.
   * @throws {AppDomainException} في حال عدم تسجيل الدخول، تعطيل الحساب، أو عدم اكتمال التوثيق.
   */
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request?.user;

    if (!user) {
      throw AppDomainException.unauthorized({
        errorCode: 'AUTHENTICATION_REQUIRED',
        messageAr: 'يرجى تسجيل الدخول للمتابعة',
        messageEn: 'User authentication required',
        moduleName: 'kyc',
        useCaseName: 'VerifiedUserGuard',
      });
    }

    if (!user.isActive) {
      throw AppDomainException.forbidden({
        errorCode: 'USER_ACCOUNT_DEACTIVATED',
        messageAr: 'الحساب موقوف حالياً ولا يمكنه إجراء هذه العملية',
        messageEn: 'Account is deactivated',
        moduleName: 'kyc',
        useCaseName: 'VerifiedUserGuard',
      });
    }

    if (!user.isKycVerified) {
      throw AppDomainException.forbidden({
        errorCode: 'KYC_VERIFICATION_REQUIRED',
        messageAr:
          'يتطلب هذا الإجراء توثيق الهوية بالرقم القومي المصري عبر الكاميرا الحية (/kyc) أولاً',
        messageEn:
          'Live KYC National ID verification is required before performing this action',
        moduleName: 'kyc',
        useCaseName: 'VerifiedUserGuard',
      });
    }

    return true;
  }
}
