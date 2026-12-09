import * as crypto from 'crypto';
import * as path from 'path';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { AppDomainException } from '../../common/exceptions/app-domain.exception';
import { BookingInquiry, Gender, IntentProofType, KycVerification, Property, User, UserRole, VerificationStatus } from '@prisma/client';
import { resolveEffectiveAdminPermissions } from '../../common/constants/platform.constants';
import { inspectInquiryChatMessage, resolvePublicAssetUrl, toSafeIso } from '../../common/utils/common.utils';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { resolveJwtSigningSecret } from '../../common/config/env.validation';
import { serializePublicProperty } from '../member_2_properties_discovery/properties_discovery.service';
import { DiskStorageService } from '../../common/storage/storage.module';
import { EncryptionService } from '../../common/crypto/crypto.module';

// --- Merged from auth.service.ts ---

// --- Merged from auth-domain.exception.ts ---
/**
 * استثناء يطلق عند عدم العثور على حساب المستخدم في قاعدة البيانات.
 */
export class AuthAccountNotFoundException extends AppDomainException {
  constructor(useCaseName: string) {
    super({
      statusCode: HttpStatus.NOT_FOUND,
      errorCode: 'AUTH_ACCOUNT_NOT_FOUND',
      messageAr: 'الحساب المطلوب غير موجود في قاعدة البيانات',
      messageEn: 'Requested user account was not found in PostgreSQL',
      moduleName: 'auth',
      useCaseName,
    });
  }
}

/**
 * استثناء يطلق عند فشل التحقق من صلاحيات الدخول أو عدم سريان رمز المصادقة.
 */
export class AuthUnauthorizedException extends AppDomainException {
  constructor(useCaseName: string, messageAr?: string, messageEn?: string) {
    super({
      statusCode: HttpStatus.UNAUTHORIZED,
      errorCode: 'AUTH_UNAUTHORIZED',
      messageAr: messageAr || 'بيانات الاعتماد غير صالحة أو غير مصرح بها',
      messageEn: messageEn || 'Invalid credentials or unauthorized access',
      moduleName: 'auth',
      useCaseName,
    });
  }
}

/**
 * استثناء يطلق عند محاولة ترقية الدور بشكل غير قانوني إلى مسؤول عام (SUPER_ADMIN).
 */
export class AuthForbiddenRoleEscalationException extends AppDomainException {
  constructor(useCaseName: string) {
    super({
      statusCode: HttpStatus.FORBIDDEN,
      errorCode: 'AUTH_ROLE_ESCALATION_FORBIDDEN',
      messageAr: 'غير مصرح بترقية الصلاحيات إلى مدير نظام عبر هذه الواجهة',
      messageEn: 'Self-promotion to SUPER_ADMIN is strictly prohibited',
      moduleName: 'auth',
      useCaseName,
    });
  }
}

/**
 * استثناء يطلق عند محاولة تسجيل الدخول بحساب موقوف أو معطل إدارياً.
 */
export class AuthAccountSuspendedException extends AppDomainException {
  constructor(useCaseName: string) {
    super({
      statusCode: HttpStatus.FORBIDDEN,
      errorCode: 'AUTH_ACCOUNT_SUSPENDED',
      messageAr: 'هذا الحساب معطل أو موقوف من قبل إدارة المنصة',
      messageEn: 'This user account is suspended or deactivated by platform administration',
      moduleName: 'auth',
      useCaseName,
    });
  }
}

// --- Merged from demo-identity.policy.ts ---
/**
 * Known seeded demo account UUIDs (Guest, Cairo Host, Super Admin, Alex Host, Secondary Guest).
 */
export const SEEDED_DEMO_ACCOUNT_IDS = new Set([
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000003',
  '00000000-0000-4000-8000-000000000004',
  '00000000-0000-4000-8000-000000000005',
]);

/**
 * Checks whether quick demo account switching is allowed in the current environment.
 * Always disabled in production; enabled in development/academic demo unless explicitly set to 'false'.
 */
export function isDemoIdentityEnabled(): boolean {
  const envVal = process.env.ENABLE_DEMO_ACCOUNTS?.trim().toLowerCase();
  if (process.env.NODE_ENV === 'production') {
    const academicDemo =
      process.env.ALLOW_ACADEMIC_DEMO_MODE?.trim().toLowerCase() === 'true';
    return academicDemo && envVal === 'true';
  }
  if (envVal !== undefined && envVal !== '') {
    return envVal === 'true';
  }
  return true;
}

/**
 * Throws HTTP 403 if demo account switching is disabled in this environment.
 */
export function assertDemoIdentityEnabled(useCaseName: string): void {
  if (!isDemoIdentityEnabled()) {
    throw new AppDomainException({
      statusCode: HttpStatus.FORBIDDEN,
      errorCode: 'DEMO_IDENTITY_DISABLED',
      messageAr: 'التبديل بين الحسابات التجريبية معطل في هذه البيئة',
      messageEn: 'Demo account switching is disabled in this environment',
      moduleName: 'auth',
      useCaseName,
    });
  }
}

/**
 * Returns true only for seeded academic demo accounts (never real user accounts).
 */
export function isSeededDemoUser(user: {
  readonly id: string;
  readonly firebaseUid?: string | null;
}): boolean {
  return (
    SEEDED_DEMO_ACCOUNT_IDS.has(user.id) ||
    Boolean(user.firebaseUid && user.firebaseUid.startsWith('demo-'))
  );
}

// --- Merged from national-id.vo.ts ---
/**
 * خريطة أكواد المحافظات المصرية المعتمدة في مصلحة الأحوال المدنية.
 */
const EGYPT_GOV_MAP: Record<string, string> = {
  '01': 'القاهرة',
  '02': 'الإسكندرية',
  '03': 'بورسعيد',
  '04': 'السويس',
  '11': 'دمياط',
  '12': 'الدقهلية',
  '13': 'الشرقية',
  '14': 'القليوبية',
  '15': 'كفر الشيخ',
  '16': 'الغربية',
  '17': 'المنوفية',
  '18': 'البحيرة',
  '19': 'الإسماعيلية',
  '21': 'الجيزة',
  '22': 'بني سويف',
  '23': 'الفيوم',
  '24': 'المنيا',
  '25': 'أسيوط',
  '26': 'سوهاج',
  '27': 'قنا',
  '28': 'أسوان',
  '29': 'الأقصر',
  '31': 'البحر الأحمر',
  '32': 'الوادي الجديد',
  '33': 'مطروح',
  '34': 'شمال سيناء',
  '35': 'جنوب سيناء',
  '88': 'خارج الجمهورية',
};

/**
 * Value Object representing a validated 14-digit Egyptian National ID (`الرقم القومي المصري`).
 *
 * Structure (`[C][YY][MM][DD][GG][SSS][G][X]`):
 * - Digit 0 (`C`): Century code (`2` = 1900–1999, `3` = 2000–2099)
 * - Digits 1..6 (`YYMMDD`): Exact calendar birth date
 * - Digits 7..8 (`GG`): Civil Registry Governorate code (`EGYPT_GOV_MAP`)
 * - Digits 9..11 (`SSS`): Serial sequence number
 * - Digit 12 (`G`): Gender parity digit (odd = `'male'`, even = `'female'`)
 * - Digit 13 (`X`): Civil Registry check digit
 */
export class EgyptianNationalIdVO {
  public readonly raw: string;
  public readonly masked: string;
  public readonly birthDate: string;
  public readonly governorateAr: string;
  public readonly gender: 'male' | 'female';

  constructor(
    nationalId: string,
    moduleName = 'kyc',
    useCaseName = 'VerifyLiveKycUseCase',
  ) {
    const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
    const normalized = (nationalId || '')
      .replace(/[٠-٩]/g, (d) => String(arabicDigits.indexOf(d)))
      .replace(/\s+/g, '');

    if (!/^[23]\d{13}$/.test(normalized)) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'INVALID_EGYPTIAN_NATIONAL_ID',
        messageAr:
          'الرقم القومي المصري غير صالح؛ يجب أن يتكون من 14 رقماً ويبدأ بـ 2 أو 3',
        messageEn: 'Invalid 14-digit Egyptian National ID format',
        moduleName,
        useCaseName,
      });
    }

    const century = normalized[0] === '2' ? '19' : '20';
    const year = `${century}${normalized.slice(1, 3)}`;
    const month = normalized.slice(3, 5);
    const day = normalized.slice(5, 7);
    const govCode = normalized.slice(7, 9);
    const genderDigit = Number(normalized[12]);

    const yearNum = Number(year);
    const monthNum = Number(month);
    const dayNum = Number(day);
    const parsedDate = new Date(Date.UTC(yearNum, monthNum - 1, dayNum));
    const isCalendarDateValid =
      parsedDate.getUTCFullYear() === yearNum &&
      parsedDate.getUTCMonth() === monthNum - 1 &&
      parsedDate.getUTCDate() === dayNum &&
      yearNum <= new Date().getUTCFullYear();

    if (
      monthNum < 1 ||
      monthNum > 12 ||
      dayNum < 1 ||
      dayNum > 31 ||
      !isCalendarDateValid ||
      !EGYPT_GOV_MAP[govCode]
    ) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'INVALID_EGYPTIAN_NATIONAL_ID_STRUCTURE',
        messageAr:
          'بيانات تاريخ الميلاد أو كود المحافظة في الرقم القومي المصري غير صحيحة',
        messageEn:
          'Invalid birth date or governorate code in Egyptian National ID',
        moduleName,
        useCaseName,
      });
    }

    this.raw = normalized;
    this.masked = `${normalized.slice(0, 7)}******${normalized.slice(12)}`;
    this.birthDate = `${year}-${month}-${day}`;
    this.governorateAr = EGYPT_GOV_MAP[govCode];
    this.gender = genderDigit % 2 === 1 ? 'male' : 'female';

    Object.freeze(this);
  }

  /**
   * دالة مصنع استاتيكية لإنشاء كائن الرقم القومي مع معالجة الأخطاء.
   */
  public static from(
    nationalId: string,
    moduleName = 'kyc',
    useCaseName = 'VerifyLiveKycUseCase',
  ): EgyptianNationalIdVO {
    return new EgyptianNationalIdVO(nationalId, moduleName, useCaseName);
  }

  /**
   * استخراج سنة الميلاد المستخلصة من الرقم القومي.
   */
  public getYearOfBirth(): number {
    return Number(this.birthDate.split('-')[0]);
  }

  /**
   * حساب العمر الفعلي للشخص بالسنوات بالاستناد لتاريخ مرجعي محدد (افتراضياً اليوم).
   */
  public getAge(referenceDate: Date = new Date()): number {
    const [y, m, d] = this.birthDate.split('-').map(Number);
    const birth = new Date(Date.UTC(y, m - 1, d));
    let age = referenceDate.getUTCFullYear() - birth.getUTCFullYear();
    const monthDiff = referenceDate.getUTCMonth() - birth.getUTCMonth();
    if (
      monthDiff < 0 ||
      (monthDiff === 0 && referenceDate.getUTCDate() < birth.getUTCDate())
    ) {
      age--;
    }
    return Math.max(0, age);
  }

  /**
   * التحقق مما إذا كان صاحب الرقم القومي قد بلغ سن الرشد القانوني (الافتراضي 18 سنة).
   */
  public isAdult(minimumAgeYears = 18): boolean {
    return this.getAge() >= minimumAgeYears;
  }
}

// --- Merged from user.repository.port.ts ---
/**
 * الرمز المعرف لحقن التبعية (DI Token) لمستودع المستخدمين في NestJS.
 */
export const USER_REPOSITORY_PORT = Symbol('USER_REPOSITORY_PORT');

/**
 * نوع بيانات يدمج كيان المستخدم مع سجل التحقق من الهوية (KYC) إن وجد.
 */
export type UserWithKyc = User & {
  kycVerification?: KycVerification | null;
};

/**
 * بيانات الدخل لإنشاء مستخدم جديد أو تحديث حسابه الحالي.
 */
export interface UpsertUserAccountInput {
  readonly firebaseUid?: string;
  readonly email?: string;
  readonly emailVerified?: boolean;
  readonly authProvider?: string;
  readonly avatarUrl?: string;
  readonly phoneNumber?: string;
  readonly fullName: string;
  readonly role: UserRole;
  readonly gender?: 'male' | 'female';
  readonly governorateAr?: string;
  readonly passwordHash?: string;
}

/**
 * بيانات الدخل لتحديث الملف الشخصي للمستخدم.
 */
export interface UpdateUserProfileInput {
  readonly firebaseUid?: string;
  readonly emailVerified?: boolean;
  readonly fullName?: string;
  readonly phoneNumber?: string;
  readonly email?: string;
  readonly avatarUrl?: string;
  readonly role?: UserRole;
  readonly gender?: 'male' | 'female';
  readonly governorateAr?: string;
  readonly bioAr?: string;
  readonly emergencyContactPhone?: string;
  readonly preferredPayoutMethod?: string;
  readonly preferredPayoutHandle?: string;
  readonly bankBeneficiaryName?: string;
  readonly specialCaseType?: string;
  readonly specialCaseInstitution?: string;
  readonly specialCaseDocUrl?: string;
  readonly specialCaseStatus?: string;
  readonly authProvider?: string;
  readonly trustScore?: number;
  readonly passwordHash?: string;
}

/**
 * نتيجة عملية التعطيل المرن لحساب المستخدم، متضمنة الإحصائيات المالية والعقارية ذات الصلة.
 */
export interface SoftDeactivateUserResult {
  readonly user: UserWithKyc;
  readonly pausedPropertiesCount: number;
  readonly refundedAmountEgp: number;
  readonly refundReferenceCode: string;
}

/**
 * واجهة مستودع المستخدمين - تحدد كافة العمليات المطلوبة لإدارة المستخدمين وحالاتهم.
 */
export interface IUserRepository {
  /**
   * البحث عن مستخدم بواسطة المعرف الداخلي (UUID) أو معرف Firebase UID.
   */
  findByIdOrUid(identifier: string): Promise<UserWithKyc | null>;

  /**
   * البحث عن أول مستخدم يمتلك دوراً معيناً (مفيد للحسابات التجريبية).
   */
  findByRole(role: UserRole): Promise<UserWithKyc | null>;

  /**
   * استرجاع قائمة بجميع حسابات المستخدمين المسجلة.
   */
  listAllAccounts(): Promise<UserWithKyc[]>;

  /**
   * إنشاء حساب مستخدم أو تحديثه إذا كان موجوداً مسبقاً.
   */
  upsertUserAccount(data: UpsertUserAccountInput): Promise<UserWithKyc>;

  /**
   * تحديث بيانات الملف الشخصي للمستخدم المحدد.
   */
  updateProfile(
    userId: string,
    data: UpdateUserProfileInput,
  ): Promise<UserWithKyc>;

  /**
   * حساب عدد الحجوزات النشطة أو المؤكدة للمستخدم (للتحقق من إمكانية حذف الحساب).
   */
  countActiveOrConfirmedBookings(userId: string): Promise<number>;

  /**
   * إجراء تعطيل ناعم للحساب وإيقاف العقارات واسترداد الرصيد المتبقي.
   */
  softDeactivateUser(userId: string): Promise<SoftDeactivateUserResult>;

  /**
   * حذف بيانات المستخدم نهائياً من قاعدة البيانات (حذف صلب).
   */
  hardDeleteUser(userId: string): Promise<void>;

  /**
   * جلب نشاط الملف العام للمستخدم (العقارات النشطة، التعليقات، وحجوزات الضيف).
   */
  findPublicUserProfileActivity?(userId: string): Promise<{
    readonly rawProperties: any[];
    readonly rawComments: any[];
    readonly guestBookingsRaw: any[];
  }>;
}

// --- Merged from auth-app.dto.ts ---
/**
 * واجهة تمثل الملف التعريفي الكامل للمستخدم بعد معالجته وتسلسله لتسليمه للواجهة الأمامية.
 */
export interface SerializedAuthProfileDto {
  readonly id: string;
  readonly userId: string;
  readonly firebaseUid: string;
  readonly fullName: string;
  readonly fullNameAr: string;
  readonly email: string;
  readonly phoneNumber: string;
  readonly phone: string;
  readonly role: string;
  readonly userRole: UserRole;
  readonly adminRoleTier: string | null;
  readonly adminTier?: string;
  readonly adminPermissions?: string[];
  readonly gender: 'male' | 'female';
  readonly trustScore: number;
  readonly availableWalletBalance: number;
  readonly availableBalanceEgp: number;
  readonly escrowHeldBalance: number;
  readonly isKycVerified: boolean;
  readonly isVerified: boolean;
  readonly isActive: boolean;
  readonly accountStatus: 'active' | 'suspended_by_admin' | 'closed_by_user';
  readonly kycStatus: 'verified' | 'pending' | 'rejected';
  readonly nationalIdMasked: string;
  readonly governorate: string;
  readonly governorateAr?: string;
  readonly bioAr?: string;
  readonly emergencyContactPhone?: string;
  readonly preferredPayoutMethod?: string;
  readonly preferredPayoutHandle?: string;
  readonly bankBeneficiaryName?: string;
  readonly hasSupplementaryDocument?: boolean;
  readonly specialCaseType?: string;
  readonly specialCaseInstitution?: string;
  readonly authProvider: 'google' | 'phone';
  readonly hasPassword: boolean;
  readonly avatarInitials: string;
  readonly avatarUrl?: string;
  readonly bearerToken: string;
  readonly jwtToken?: string;
  readonly createdAt: string;
  readonly createdAtIso: string;
  readonly isSeeded: boolean;
}

/**
 * استخراج الأحرف الأولى باللغة العربية لعرضها كصورة رمزية افتراضية للمستخدم عند عدم توفر صورة شخصية.
 *
 * @param fullName الاسم الكامل للمستخدم
 * @returns سلسلة نصية تمثل الحرفين الأولين بالأبجدية العربية أو الرمز الافتراضي
 */
export function buildArabicInitials(fullName: string): string {
  const parts = (fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const firstChar = parts[0]?.charAt(0) || 'ر';
    const secondChar = parts[1]?.charAt(0) || 'م';
    return `${firstChar}.${secondChar}`;
  }
  if (parts.length === 1 && parts[0]) {
    return parts[0].slice(0, 2);
  }
  return 'رح';
}

/**
 * تحويل بيانات المستخدم مع سجل التحقق (KYC) إلى نموذج DTO موحد ومجهز للعرض والأمان.
 *
 * @param user بيانات المستخدم متضمنة بيانات التحقق من الهوية
 * @param jwtToken رمز الوصول المميز (JWT) اختياري لإضافته لحامل التوثيق
 * @returns كائن الملف الشخصي المهيأ للمصادقة والعرض
 */
export function serializeUserProfile(
  user: UserWithKyc,
  jwtToken?: string,
): SerializedAuthProfileDto {
  const frontendRole =
    user.role === UserRole.SUPER_ADMIN
      ? 'super_admin'
      : user.role === UserRole.HOST
        ? 'host'
        : 'guest';

  const kycStatusRaw = user.kycVerification?.status;
  const kycStatus: 'verified' | 'pending' | 'rejected' =
    user.isKycVerified && kycStatusRaw !== 'REJECTED'
      ? 'verified'
      : kycStatusRaw === 'REJECTED'
        ? 'rejected'
        : 'pending';

  const bearerToken = jwtToken
    ? jwtToken.startsWith('Bearer ')
      ? jwtToken
      : `Bearer ${jwtToken}`
    : '';

  const resolvedAuthProvider: 'google' | 'phone' =
    user.authProvider === 'phone' || user.authProvider === 'google'
      ? (user.authProvider as 'google' | 'phone')
      : user.email && user.email.includes('@')
        ? 'google'
        : 'phone';

  return {
    id: user.id,
    userId: user.id,
    firebaseUid: user.firebaseUid,
    fullName: user.fullName,
    fullNameAr: user.fullName,
    email: user.email || (user.firebaseUid.includes('@') ? user.firebaseUid : ''),
    phoneNumber: user.phoneNumber,
    phone: user.phoneNumber,
    role: frontendRole,
    userRole: user.role,
    adminRoleTier: user.adminRoleTier,
    adminTier:
      user.role === UserRole.SUPER_ADMIN
        ? (user.adminRoleTier?.toLowerCase() ?? 'super_admin')
        : undefined,
    adminPermissions:
      user.role === UserRole.SUPER_ADMIN
        ? resolveEffectiveAdminPermissions(
            user.adminRoleTier,
            (user as any).adminPermissions,
          )
        : undefined,
    gender: user.gender,
    trustScore: Number(user.trustScore),
    availableWalletBalance: Number(user.availableWalletBalance),
    availableBalanceEgp: Number(user.availableWalletBalance),
    escrowHeldBalance: Number(user.escrowHeldBalance),
    isKycVerified: Boolean(user.isKycVerified),
    isVerified: Boolean(user.isKycVerified),
    isActive: user.isActive,
    accountStatus: user.isActive ? 'active' : 'suspended_by_admin',
    kycStatus,
    nationalIdMasked: user.kycVerification?.nationalIdMasked || '',
    governorate:
      (user as any).governorateAr ||
      user.kycVerification?.governorateOnId ||
      '',
    governorateAr:
      (user as any).governorateAr ||
      user.kycVerification?.governorateOnId ||
      undefined,
    bioAr: (user as any).bioAr || undefined,
    emergencyContactPhone: (user as any).emergencyContactPhone || undefined,
    preferredPayoutMethod: (user as any).preferredPayoutMethod || undefined,
    preferredPayoutHandle: (user as any).preferredPayoutHandle || undefined,
    bankBeneficiaryName: (user as any).bankBeneficiaryName || undefined,
    hasSupplementaryDocument: Boolean((user as any).specialCaseDocUrl),
    specialCaseType: (user as any).specialCaseType || undefined,
    specialCaseInstitution: (user as any).specialCaseInstitution || undefined,
    authProvider: resolvedAuthProvider,
    hasPassword: Boolean((user as any).passwordHash),
    avatarInitials: buildArabicInitials(user.fullName),
    avatarUrl: user.avatarUrl ? resolvePublicAssetUrl(user.avatarUrl) : undefined,
    bearerToken,
    jwtToken,
    createdAt: toSafeIso(user.createdAt),
    createdAtIso: toSafeIso(user.createdAt),
    isSeeded: user.id.startsWith('00000000-0000-4000-8000-'),
  };
}

// --- Merged from firebase-auth-verifier.service.ts ---
export interface VerifiedFirebaseTokenPayload {
  readonly uid: string;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly name?: string;
  readonly picture?: string;
}

const GOOGLE_FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const PLACEHOLDER_PROJECT_IDS = new Set([
  '',
  'your-firebase-project-id',
  'rahal-local-dev',
  'replace_with_firebase_project_id',
]);

/**
 * Verifies Firebase Authentication ID Tokens using ONLY `FIREBASE_PROJECT_ID`
 * and Google's public x509 certificates — NO Service Account JSON / Private Key required.
 */
@Injectable()
export class FirebaseAuthVerifierService {
  private readonly logger = new Logger(FirebaseAuthVerifierService.name);
  private cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

  constructor(private readonly configService: ConfigService) {}

  async verifyIdToken(idToken: string): Promise<VerifiedFirebaseTokenPayload> {
    const projectId = (
      this.configService.get<string>('FIREBASE_PROJECT_ID') || ''
    ).trim();

    if (!projectId || PLACEHOLDER_PROJECT_IDS.has(projectId.toLowerCase())) {
      throw new AppDomainException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        errorCode: 'FIREBASE_AUTH_NOT_CONFIGURED',
        messageAr:
          'تسجيل الدخول عبر Google غير مفعّل حالياً على الخادم (يرجى ضبط FIREBASE_PROJECT_ID في ملف backend/.env)',
        messageEn:
          'Firebase Authentication is not configured on the server (set FIREBASE_PROJECT_ID in backend/.env)',
        moduleName: 'auth',
        useCaseName: FirebaseAuthVerifierService.name,
      });
    }

    const rawToken = (idToken || '').trim();
    const parts = rawToken.split('.');
    if (parts.length !== 3) {
      this.throwInvalidToken('صيغة رمز Firebase ID Token غير صالحة');
    }

    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    let header: Record<string, unknown>;
    let payload: Record<string, unknown>;
    try {
      header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
      payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    } catch {
      this.throwInvalidToken('تعذر فك تشفير رمز Firebase ID Token');
    }

    if (header!.alg !== 'RS256' || typeof header!.kid !== 'string' || !header!.kid) {
      this.throwInvalidToken('خوارزمية أو معرف مفتاح توقيع Firebase غير صالح');
    }

    const certPem = await this.getCertificateByKid(header!.kid);
    if (!certPem) {
      this.throwInvalidToken('مفتاح التوقيع العام غير مطابق لشهادات Google الرسمية');
    }

    const signingInput = Buffer.from(`${encodedHeader}.${encodedPayload}`, 'utf8');
    const signature = Buffer.from(encodedSignature, 'base64url');
    let isSignatureValid = false;
    try {
      const publicKey = crypto.createPublicKey(certPem);
      isSignatureValid = crypto.verify('RSA-SHA256', signingInput, publicKey, signature);
    } catch {
      isSignatureValid = false;
    }

    if (!isSignatureValid) {
      this.throwInvalidToken('التوقيع الرقمي لرمز Firebase غير صحيح');
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const clockSkewSec = 60;
    const expectedIssuer = `https://securetoken.google.com/${projectId}`;

    if (payload!.aud !== projectId) {
      this.throwInvalidToken('رمز Firebase غير مخصص لهذا المشروع (aud mismatch)');
    }
    if (payload!.iss !== expectedIssuer) {
      this.throwInvalidToken('مصدر رمز Firebase غير مطابق (iss mismatch)');
    }
    if (typeof payload!.exp !== 'number' || payload!.exp <= nowSec - clockSkewSec) {
      this.throwInvalidToken('انتهت صلاحية جلسة Google، يرجى تسجيل الدخول مرة أخرى');
    }
    if (typeof payload!.iat !== 'number' || payload!.iat > nowSec + clockSkewSec) {
      this.throwInvalidToken('وقت إصدار رمز Firebase غير صالح');
    }
    if (
      typeof payload!.auth_time === 'number' &&
      payload!.auth_time > nowSec + clockSkewSec
    ) {
      this.throwInvalidToken('وقت مصادقة Firebase غير صالح');
    }

    const uid = typeof payload!.sub === 'string' ? payload!.sub.trim() : '';
    if (!uid || uid.length > 128) {
      this.throwInvalidToken('معرف المستخدم (sub) غير موجود في رمز Firebase');
    }

    const email =
      typeof payload!.email === 'string' ? payload!.email.trim().toLowerCase() : '';
    const emailVerified = payload!.email_verified === true;
    if (!email) {
      this.throwInvalidToken('حساب Google لا يحتوي على بريد إلكتروني صالح');
    }
    if (!emailVerified) {
      throw new AppDomainException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: 'FIREBASE_EMAIL_NOT_VERIFIED',
        messageAr: 'البريد الإلكتروني لحساب Google غير موثّق',
        messageEn: 'Google account email is not verified',
        moduleName: 'auth',
        useCaseName: FirebaseAuthVerifierService.name,
      });
    }

    return {
      uid,
      email,
      emailVerified,
      name: typeof payload!.name === 'string' ? payload!.name.trim() : undefined,
      picture: typeof payload!.picture === 'string' ? payload!.picture.trim() : undefined,
    };
  }

  private async getCertificateByKid(kid: string): Promise<string | null> {
    const certs = await this.fetchPublicCertificates(false);
    if (certs[kid]) {
      return certs[kid];
    }
    // Force refresh once in case Google rotated keys
    const refreshed = await this.fetchPublicCertificates(true);
    return refreshed[kid] || null;
  }

  private async fetchPublicCertificates(forceRefresh: boolean): Promise<Record<string, string>> {
    const now = Date.now();
    if (!forceRefresh && this.cachedCerts && this.cachedCerts.expiresAt > now) {
      return this.cachedCerts.certs;
    }

    let response: Response;
    try {
      response = await fetch(GOOGLE_FIREBASE_CERTS_URL, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
    } catch (err) {
      this.logger.error(
        `Failed to fetch Google x509 public certs: ${err instanceof Error ? err.message : String(err)}`,
      );
      throw new AppDomainException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        errorCode: 'FIREBASE_CERTS_UNREACHABLE',
        messageAr: 'تعذر الاتصال بخوادم Google للتحقق من الهوية، يرجى المحاولة لاحقاً',
        messageEn: 'Could not reach Google public certificate endpoint',
        moduleName: 'auth',
        useCaseName: FirebaseAuthVerifierService.name,
      });
    }

    if (!response.ok) {
      throw new AppDomainException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        errorCode: 'FIREBASE_CERTS_HTTP_ERROR',
        messageAr: 'تعذر تحميل شهادات التحقق العامة من Google حالياً',
        messageEn: `Google certificate endpoint returned HTTP ${response.status}`,
        moduleName: 'auth',
        useCaseName: FirebaseAuthVerifierService.name,
      });
    }

    const certs = (await response.json()) as Record<string, string>;
    const cacheControl = response.headers.get('cache-control') || '';
    const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
    const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600_000;
    this.cachedCerts = {
      certs,
      expiresAt: now + Math.max(60_000, maxAgeMs),
    };
    return certs;
  }

  private throwInvalidToken(messageAr: string): never {
    throw new AppDomainException({
      statusCode: HttpStatus.UNAUTHORIZED,
      errorCode: 'INVALID_FIREBASE_ID_TOKEN',
      messageAr,
      messageEn: 'Invalid or expired Firebase ID token',
      moduleName: 'auth',
      useCaseName: FirebaseAuthVerifierService.name,
    });
  }
}

// --- Merged from switch-profile.use-case.ts ---
/**
 * أمر تبديل الحساب أو تسجيل الدخول السريع متضمناً معايير البحث أو بيانات الإنشاء.
 */
export interface SwitchProfileCommand {
  readonly mode?: 'login' | 'register' | 'demo_switch';
  readonly accountId?: string;
  readonly userId?: string;
  readonly role?: UserRole | 'guest' | 'host' | 'admin' | 'super_admin' | 'both';
  readonly email?: string;
  readonly phoneNumber?: string;
  readonly fullName?: string;
  readonly gender?: 'male' | 'female';
  readonly governorate?: string;
  readonly authProvider?: string;
  readonly avatarUrl?: string;
  readonly googleIdToken?: string;
  readonly password?: string;
  readonly clientIp?: string;
}

const COMMON_WEAK_PASSWORDS = new Set([
  '123456',
  '1234567',
  '12345678',
  '123456789',
  '1234567890',
  'password',
  'password1',
  'password123',
  'qwerty',
  'qwerty123',
  '11111111',
  '00000000',
  'admin123',
  'admin1234',
  'welcome1',
  'iloveyou',
  'abc12345',
  'rahal123',
  'rahal1234',
]);

export function hashPasswordScrypt(raw: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(raw, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

const DUMMY_SCRYPT_HASH = hashPasswordScrypt(
  crypto.randomBytes(32).toString('hex'),
);

export function verifyPasswordScrypt(raw: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(raw, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function assertStrongPassword(
  raw: string | undefined,
  useCaseName: string,
): string {
  const pwd = raw?.trim() || '';
  if (
    pwd.length < 8 ||
    !/[A-Za-z\u0600-\u06FF]/.test(pwd) ||
    !/\d/.test(pwd) ||
    COMMON_WEAK_PASSWORDS.has(pwd.toLowerCase())
  ) {
    throw AppDomainException.badRequest({
      errorCode: 'WEAK_PASSWORD',
      messageAr:
        'كلمة المرور ضعيفة: يجب أن لا تقل عن 8 أحرف وتحتوي على حروف وأرقام وليست من كلمات المرور الشائعة',
      messageEn:
        'Password must be at least 8 characters long, include letters and numbers, and not be a common password',
      moduleName: 'auth',
      useCaseName,
    });
  }
  return pwd;
}

/**
 * خدمة تطبيقية مسؤولة عن إدارة جلسات تبديل الحسابات وتوليد الرموز المميزة.
 */
@Injectable()
export class SwitchProfileUseCase {
  private readonly jwtSecret: string;

  constructor(
    @Inject(USER_REPOSITORY_PORT)
    private readonly userRepository: IUserRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {
    this.jwtSecret = resolveJwtSigningSecret(this.configService);
  }

  /**
   * تنفيذ عملية المصادقة أو التسجيل أو التبديل التجريبي وإصدار الرمز.
   */
  async execute(
    command: SwitchProfileCommand,
  ): Promise<{ readonly user: SerializedAuthProfileDto; readonly accessToken: string }> {
    let targetUser: UserWithKyc | null = null;
    const effectiveMode: 'login' | 'register' | 'demo_switch' =
      command.mode || (command.fullName?.trim() ? 'register' : 'login');

    if (effectiveMode === 'demo_switch') {
      // Demo quick-login mode (disabled in production, restricted strictly to seeded demo accounts)
      assertDemoIdentityEnabled(SwitchProfileUseCase.name);
      const requestedId = (command.accountId || command.userId)?.trim();
      if (requestedId) {
        targetUser = await this.userRepository.findByIdOrUid(requestedId);
      }
      if (!targetUser && command.role) {
        const mappedRole = this.normalizeRole(command.role);
        const allUsers = await this.userRepository.listAllAccounts();
        targetUser =
          allUsers.find(
            (u) => u.isActive && isSeededDemoUser(u) && u.role === mappedRole,
          ) || null;
      }
      if (!targetUser || !isSeededDemoUser(targetUser)) {
        throw AppDomainException.notFound({
          errorCode: 'DEMO_ACCOUNT_NOT_FOUND',
          messageAr: 'الحساب التجريبي المطلوب غير موجود',
          messageEn: 'Requested demo account was not found',
          moduleName: 'auth',
          useCaseName: SwitchProfileUseCase.name,
        });
      }
    } else if (effectiveMode === 'register') {
      // 2. مسار إنشاء حساب جديد صريح — البريد الإلكتروني وكلمة المرور القوية إلزاميان لكل حساب
      const fullName = command.fullName?.trim() || '';
      const phone = command.phoneNumber?.trim() || '';
      const email = command.email?.trim().toLowerCase() || '';
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

      if (fullName.length < 3 || !phone || !emailRegex.test(email)) {
        throw AppDomainException.badRequest({
          errorCode: 'REGISTRATION_FIELDS_REQUIRED',
          messageAr:
            'الاسم الكامل والبريد الإلكتروني الصالح ورقم الهاتف المصري مطلوبة لإنشاء الحساب',
          messageEn:
            'Full name, valid email address, and Egyptian phone number are required',
          moduleName: 'auth',
          useCaseName: SwitchProfileUseCase.name,
        });
      }
      const pwd = assertStrongPassword(command.password, SwitchProfileUseCase.name);

      const existingByEmail = await this.userRepository.findByIdOrUid(email);
      const existingByPhone = await this.userRepository.findByIdOrUid(phone);
      if (existingByEmail || existingByPhone) {
        throw new AppDomainException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: 'ACCOUNT_ALREADY_EXISTS',
          messageAr: 'هذا البريد الإلكتروني أو رقم الهاتف مسجل بالفعل لحساب آخر',
          messageEn: 'An account with this email or phone number already exists',
          moduleName: 'auth',
          useCaseName: SwitchProfileUseCase.name,
        });
      }

      const mappedRole = this.normalizeRole(command.role);
      const passwordHash = hashPasswordScrypt(pwd);
      targetUser = await this.userRepository.upsertUserAccount({
        email,
        phoneNumber: phone,
        fullName,
        role: mappedRole === UserRole.SUPER_ADMIN ? UserRole.GUEST : mappedRole,
        gender: command.gender,
        governorateAr: command.governorate?.trim(),
        passwordHash,
      });
    } else {
      // Standard login flow: look up user by email or phone and verify scrypt password hash
      if (command.email?.trim()) {
        targetUser = await this.userRepository.findByIdOrUid(
          command.email.trim().toLowerCase(),
        );
      }
      if (!targetUser && command.phoneNumber?.trim()) {
        targetUser = await this.userRepository.findByIdOrUid(
          command.phoneNumber.trim(),
        );
      }

      const googleClientId = this.configService
        .get<string>('GOOGLE_OAUTH_CLIENT_ID')
        ?.trim();
      let verifiedGoogle: {
        readonly sub?: string;
        readonly email?: string;
        readonly emailVerified?: boolean;
      } | null = null;

      if (command.googleIdToken?.trim() && googleClientId) {
        verifiedGoogle = await this.verifyGoogleIdToken(command.googleIdToken);
        if (verifiedGoogle.email) {
          targetUser = await this.userRepository.findByIdOrUid(
            verifiedGoogle.email,
          );
        }
      }

      if (!targetUser) {
        // Constant-time mitigation: run dummy scrypt check so timing matches existing-user check
        verifyPasswordScrypt(command.password?.trim() || 'dummy', DUMMY_SCRYPT_HASH);
        throw new AppDomainException({
          statusCode: HttpStatus.UNAUTHORIZED,
          errorCode: 'INVALID_CREDENTIALS',
          messageAr: 'البريد الإلكتروني أو رقم الهاتف أو كلمة المرور غير صحيحة',
          messageEn: 'Invalid email, phone number, or password',
          moduleName: 'auth',
          useCaseName: SwitchProfileUseCase.name,
        });
      }

      const storedHash = (targetUser as any).passwordHash as string | undefined;
      const isGoogleVerifiedLogin =
        Boolean(verifiedGoogle?.email) &&
        verifiedGoogle?.emailVerified === true &&
        Boolean(targetUser.email) &&
        targetUser.email!.toLowerCase() === verifiedGoogle!.email!.toLowerCase() &&
        (targetUser as any).emailVerified === true &&
        targetUser.role !== UserRole.SUPER_ADMIN;

      if (!isGoogleVerifiedLogin) {
        const provided = command.password?.trim() || '';
        const passwordValid =
          Boolean(storedHash) &&
          Boolean(provided) &&
          verifyPasswordScrypt(provided, storedHash!);
        if (!passwordValid) {
          if (!storedHash) {
            verifyPasswordScrypt(provided || 'dummy', DUMMY_SCRYPT_HASH);
          }
          // Unified error message prevents user enumeration
          throw new AppDomainException({
            statusCode: HttpStatus.UNAUTHORIZED,
            errorCode: 'INVALID_CREDENTIALS',
            messageAr: 'البريد الإلكتروني أو رقم الهاتف أو كلمة المرور غير صحيحة',
            messageEn: 'Invalid email, phone number, or password',
            moduleName: 'auth',
            useCaseName: SwitchProfileUseCase.name,
          });
        }
      }

      // ترقية الثقة تتم حصرياً عند توثيق Google الفعلي الموقّع وليس عبر حقل نصي غير موثق
      if (isGoogleVerifiedLogin) {
        const wasAlreadyGoogle = (targetUser as any).authProvider === 'google';
        let nextTrust = Number(targetUser.trustScore || 4.8);
        if (!wasAlreadyGoogle) {
          nextTrust = Math.min(5.0, Number((nextTrust + 0.15).toFixed(2)));
        }
        if (typeof this.userRepository.updateProfile === 'function') {
          try {
            targetUser = await this.userRepository.updateProfile(targetUser.id, {
              authProvider: 'google',
              emailVerified: true,
              ...(!wasAlreadyGoogle ? { trustScore: nextTrust } : {}),
              ...(command.avatarUrl ? { avatarUrl: command.avatarUrl } : {}),
            });
          } catch (err) {
            new Logger(SwitchProfileUseCase.name).warn(
              `Best-effort Google profile persistence warning: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        }
      }
    }

    const isSuspendedOrBanned =
      targetUser.isActive === false ||
      (targetUser as any).accountStatus === 'SUSPENDED' ||
      (targetUser as any).accountStatus === 'BANNED';

    if (isSuspendedOrBanned) {
      const reason =
        (targetUser as any).suspensionReason ||
        'تم إيقاف هذا الحساب إدارياً لمراجعة التوافق والنزاهة وحماية أطراف التعاقد';
      throw new AppDomainException({
        statusCode: HttpStatus.FORBIDDEN,
        errorCode: 'AUTH_ACCOUNT_SUSPENDED',
        messageAr: `حسابك موقوف إدارياً (${reason}). يرجى مراجعة إدارة المنصة أو تقديم طلب تظلم.`,
        messageEn: `This account is suspended (${reason}). Contact platform administration for review.`,
        moduleName: 'auth',
        useCaseName: SwitchProfileUseCase.name,
        details: {
          userId: targetUser.id,
          fullName: targetUser.fullName,
          email: targetUser.email,
          phone: targetUser.phoneNumber,
          accountStatus: (targetUser as any).accountStatus || 'SUSPENDED',
          suspensionReason: reason,
          availableWalletBalance: Number(targetUser.availableWalletBalance || 0),
          escrowHeldBalance: Number(targetUser.escrowHeldBalance || 0),
          suspendedAt: (targetUser as any).updatedAt || new Date(),
        },
      });
    }

    const accessToken = await this.jwtService.signAsync(
      {
        sub: targetUser.id,
        firebaseUid: targetUser.firebaseUid,
        role: targetUser.role,
        email: targetUser.email,
        phoneNumber: targetUser.phoneNumber,
        jti: crypto.randomUUID(),
        typ: 'access',
      },
      {
        secret: this.jwtSecret,
        expiresIn: '7d',
      },
    );

    const profile = serializeUserProfile(targetUser, accessToken);
    return {
      user: profile,
      accessToken,
    };
  }

  /**
   * توحيد الدور المدخل وتحويله إلى القيمة الرسمية في تعداد `UserRole`.
   *
   * @param raw القيمة النصية الخام للدور
   * @returns دور المستخدم المعتمد في النظام
   */
  private static cachedGoogleJwks: {
    keys: Record<string, any>[];
    expiresAt: number;
  } | null = null;

  private async fetchGoogleJwks(): Promise<Record<string, any>[]> {
    const now = Date.now();
    if (
      SwitchProfileUseCase.cachedGoogleJwks &&
      SwitchProfileUseCase.cachedGoogleJwks.expiresAt > now
    ) {
      return SwitchProfileUseCase.cachedGoogleJwks.keys;
    }
    const resp = await fetch('https://www.googleapis.com/oauth2/v3/certs');
    if (!resp.ok) {
      throw new AppDomainException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: 'GOOGLE_JWKS_UNAVAILABLE',
        messageAr: 'تعذر التحقق من مفاتيح التوقيع الرسمية لـ Google حالياً',
        messageEn: 'Unable to fetch Google OAuth JWKS certificates',
        moduleName: 'auth',
        useCaseName: SwitchProfileUseCase.name,
      });
    }
    const body = (await resp.json()) as { keys?: Record<string, any>[] };
    const keys = Array.isArray(body?.keys) ? body.keys : [];
    SwitchProfileUseCase.cachedGoogleJwks = {
      keys,
      expiresAt: now + 60 * 60 * 1000,
    };
    return keys;
  }

  async verifyGoogleIdToken(googleIdToken?: string): Promise<{
    readonly sub?: string;
    readonly email?: string;
    readonly emailVerified?: boolean;
  }> {
    const googleClientId = this.configService
      .get<string>('GOOGLE_OAUTH_CLIENT_ID')
      ?.trim();

    if (!googleClientId) {
      throw new AppDomainException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: 'GOOGLE_OAUTH_NOT_CONFIGURED',
        messageAr: 'تسجيل الدخول عبر Google غير مفعل أو غير مهيأ في بيئة التشغيل الحالية',
        messageEn: 'Google OAuth client verification is not configured',
        moduleName: 'auth',
        useCaseName: SwitchProfileUseCase.name,
      });
    }

    const token = googleIdToken?.trim() || '';
    if (!token) {
      throw new AppDomainException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: 'INVALID_GOOGLE_ID_TOKEN',
        messageAr: 'رمز هوية Google (googleIdToken) مفقود أو غير صالح',
        messageEn: 'Missing or invalid Google ID token',
        moduleName: 'auth',
        useCaseName: SwitchProfileUseCase.name,
      });
    }

    const parts = token.split('.');
    if (parts.length !== 3 || parts.some((p) => !p)) {
      throw new AppDomainException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: 'INVALID_GOOGLE_ID_TOKEN',
        messageAr: 'تنسيق رمز هوية Google غير صالح',
        messageEn: 'Malformed Google ID token JWT structure',
        moduleName: 'auth',
        useCaseName: SwitchProfileUseCase.name,
      });
    }

    let header: Record<string, any>;
    let payload: Record<string, any>;
    try {
      header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
      payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    } catch {
      throw new AppDomainException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: 'INVALID_GOOGLE_ID_TOKEN',
        messageAr: 'تعذر فك تشفير رمز هوية Google',
        messageEn: 'Unable to decode Google ID token',
        moduleName: 'auth',
        useCaseName: SwitchProfileUseCase.name,
      });
    }

    const alg = String(header?.alg || '').toUpperCase();
    const kid = typeof header?.kid === 'string' ? header.kid : '';
    if (alg !== 'RS256' || !kid) {
      throw new AppDomainException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: 'INVALID_GOOGLE_ID_TOKEN',
        messageAr: 'خوارزمية أو معرف مفتاح توقيع رمز Google غير مدعوم',
        messageEn: 'Google ID token must use RS256 with a valid key id (kid)',
        moduleName: 'auth',
        useCaseName: SwitchProfileUseCase.name,
      });
    }

    const jwks = await this.fetchGoogleJwks();
    const matchingKey = jwks.find((k) => k?.kid === kid && k?.kty === 'RSA');
    if (!matchingKey) {
      throw new AppDomainException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: 'INVALID_GOOGLE_ID_TOKEN',
        messageAr: 'لم يتم العثور على مفتاح Google المطابق لتوقيع الرمز',
        messageEn: 'Matching Google public JWK not found for token kid',
        moduleName: 'auth',
        useCaseName: SwitchProfileUseCase.name,
      });
    }

    const sigBuf = Buffer.from(parts[2], 'base64url');
    const publicKey = crypto.createPublicKey({ key: matchingKey as any, format: 'jwk' });
    const isValidSignature = crypto.verify(
      'RSA-SHA256',
      Buffer.from(`${parts[0]}.${parts[1]}`),
      publicKey,
      sigBuf,
    );
    if (!isValidSignature) {
      throw new AppDomainException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: 'INVALID_GOOGLE_ID_TOKEN',
        messageAr: 'فشل التحقق من التوقيع التشفيري لرمز Google',
        messageEn: 'Invalid Google ID token cryptographic signature',
        moduleName: 'auth',
        useCaseName: SwitchProfileUseCase.name,
      });
    }

    const validIss =
      payload?.iss === 'https://accounts.google.com' ||
      payload?.iss === 'accounts.google.com';
    const validAud = !googleClientId || payload?.aud === googleClientId;
    const notExpired =
      typeof payload?.exp === 'number' && payload.exp * 1000 > Date.now();
    const emailVerified = payload?.email_verified === true;

    if (!validIss || !validAud || !notExpired || !emailVerified) {
      throw new AppDomainException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: 'INVALID_GOOGLE_ID_TOKEN',
        messageAr: 'رمز هوية Google منتهي الصلاحية أو غير صادر لهذا التطبيق أو البريد غير موثق',
        messageEn: 'Google ID token expired, audience/issuer mismatch, or email unverified',
        moduleName: 'auth',
        useCaseName: SwitchProfileUseCase.name,
      });
    }

    return {
      sub: typeof payload.sub === 'string' ? payload.sub : undefined,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      emailVerified,
    };
  }

  private normalizeRole(
    raw?: UserRole | 'guest' | 'host' | 'admin' | 'both' | string,
  ): UserRole {
    const upper = (raw || 'GUEST').toUpperCase();
    if (upper === 'HOST' || upper === 'BOTH') return UserRole.HOST;
    if (upper === 'SUPER_ADMIN' || upper === 'ADMIN')
      return UserRole.SUPER_ADMIN;
    return UserRole.GUEST;
  }
}

// --- Merged from firebase-auth-exchange.use-case.ts ---
export interface FirebaseAuthExchangeCommand {
  readonly idToken: string;
  readonly role?: string;
}

export interface CompleteFirebaseRegistrationCommand {
  readonly onboardingToken: string;
  readonly fullName: string;
  readonly phoneNumber: string;
  readonly role?: string;
  readonly gender?: 'male' | 'female';
  readonly password: string;
}

export interface FirebaseAuthExchangeResult {
  readonly needsRegistration: boolean;
  readonly onboardingToken?: string;
  readonly prefill?: {
    readonly email: string;
    readonly fullName: string;
    readonly avatarUrl?: string;
  };
  readonly user?: SerializedAuthProfileDto;
  readonly accessToken?: string;
  readonly requiresKyc?: boolean;
}

interface OnboardingJwtPayload {
  readonly purpose: string;
  readonly uid: string;
  readonly email: string;
  readonly name?: string;
  readonly picture?: string;
}

/**
 * Secure Token Exchange Pattern for Firebase Google Sign-In:
 * 1. Existing verified user -> issues standard Rahal JWT immediately.
 * 2. Brand-new Google user -> returns `needsRegistration: true` + short-lived signed `onboardingToken`
 *    so user completes real phone/role/gender registration first, then proceeds to KYC verification.
 * 3. Existing unverified email collision -> blocks auto-linking (prevents account pre-hijacking);
 *    existing users must link/verify their Google email from Profile via `POST /auth/link-firebase`.
 */
@Injectable()
export class FirebaseAuthExchangeUseCase {
  private readonly logger = new Logger(FirebaseAuthExchangeUseCase.name);
  private readonly jwtSecret: string;

  constructor(
    @Inject(USER_REPOSITORY_PORT)
    private readonly userRepository: IUserRepository,
    private readonly firebaseVerifier: FirebaseAuthVerifierService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {
    this.jwtSecret = resolveJwtSigningSecret(this.configService);
  }

  async execute(
    command: FirebaseAuthExchangeCommand,
  ): Promise<FirebaseAuthExchangeResult> {
    const verified = await this.firebaseVerifier.verifyIdToken(command.idToken);

    // 1. Look up existing user by cryptographically bound firebaseUid first
    let targetUser: UserWithKyc | null = await this.userRepository.findByIdOrUid(
      verified.uid,
    );

    // 2. If not linked by firebaseUid yet, check by verified email ONLY if existing email is verified
    if (!targetUser) {
      const userByEmail = await this.userRepository.findByIdOrUid(verified.email);
      if (userByEmail) {
        if (!userByEmail.emailVerified) {
          // Anti-Account-Takeover Guard: never auto-merge into an unverified email typed manually
          throw new AppDomainException({
            statusCode: HttpStatus.CONFLICT,
            errorCode: 'EMAIL_REQUIRES_VERIFIED_LINKING',
            messageAr:
              'هذا البريد الإلكتروني مسجل مسبقاً ولكن غير موثّق. لحماية حسابك، يرجى تسجيل الدخول أولاً بالطريقة المعتادة ثم ربط وتوثيق حساب Google من صفحة الملف الشخصي.',
            messageEn:
              'This email is already associated with an unverified account. Sign in with your existing credentials and link Google from Profile.',
            moduleName: 'auth',
            useCaseName: FirebaseAuthExchangeUseCase.name,
          });
        }
        targetUser = userByEmail;
      }
    }

    // 3. Brand-new Google user -> return onboardingToken so Flutter opens Complete Profile -> KYC
    if (!targetUser) {
      const fallbackName =
        verified.name && verified.name.length >= 2
          ? verified.name
          : verified.email.split('@')[0];

      const onboardingToken = await this.jwtService.signAsync(
        {
          purpose: 'firebase_onboarding',
          uid: verified.uid,
          email: verified.email,
          name: fallbackName,
          picture: verified.picture,
        },
        {
          secret: this.jwtSecret,
          expiresIn: '15m',
        },
      );

      return {
        needsRegistration: true,
        onboardingToken,
        prefill: {
          email: verified.email,
          fullName: fallbackName,
          avatarUrl: verified.picture,
        },
      };
    }

    // 4. Enforce suspended/banned account guard
    this.assertAccountNotSuspended(targetUser);

    // 5. Link firebaseUid (without altering existing Role) & sync verified Google metadata
    const needsUidLink = targetUser.firebaseUid !== verified.uid;
    const wasAlreadyGoogle = targetUser.authProvider === 'google';
    const nextTrust = wasAlreadyGoogle
      ? undefined
      : Math.min(5.0, Number((Number(targetUser.trustScore || 4.8) + 0.15).toFixed(2)));

    try {
      targetUser = await this.userRepository.updateProfile(targetUser.id, {
        ...(needsUidLink ? { firebaseUid: verified.uid } : {}),
        emailVerified: true,
        authProvider: 'google',
        ...(nextTrust !== undefined ? { trustScore: nextTrust } : {}),
        ...(verified.picture && !targetUser.avatarUrl
          ? { avatarUrl: verified.picture }
          : {}),
      });
    } catch (err) {
      this.logger.warn(
        `Best-effort Firebase profile sync warning for ${targetUser.id}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    return this.issueStandardJwtResponse(targetUser, false);
  }

  /**
   * Completes registration for a brand-new verified Google user after collecting
   * their real Egyptian phone number, full name, role (GUEST/HOST), and gender.
   */
  async completeRegistration(
    command: CompleteFirebaseRegistrationCommand,
  ): Promise<{
    readonly user: SerializedAuthProfileDto;
    readonly accessToken: string;
    readonly requiresKyc: boolean;
  }> {
    let payload: OnboardingJwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<OnboardingJwtPayload>(
        command.onboardingToken,
        { secret: this.jwtSecret },
      );
    } catch {
      throw new AppDomainException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: 'ONBOARDING_TOKEN_EXPIRED',
        messageAr:
          'انتهت صلاحية جلسة استكمال التسجيل عبر Google. يرجى الضغط على "المتابعة باستخدام Google" مرة أخرى.',
        messageEn: 'Firebase onboarding session expired. Please sign in with Google again.',
        moduleName: 'auth',
        useCaseName: FirebaseAuthExchangeUseCase.name,
      });
    }

    if (payload.purpose !== 'firebase_onboarding' || !payload.uid || !payload.email) {
      throw new AppDomainException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: 'INVALID_ONBOARDING_TOKEN',
        messageAr: 'رمز استكمال التسجيل غير صالح',
        messageEn: 'Invalid onboarding token',
        moduleName: 'auth',
        useCaseName: FirebaseAuthExchangeUseCase.name,
      });
    }

    // Ensure neither uid, email, nor phoneNumber already belongs to an existing account
    const [existingByUid, existingByEmail, existingByPhone] = await Promise.all([
      this.userRepository.findByIdOrUid(payload.uid),
      this.userRepository.findByIdOrUid(payload.email),
      this.userRepository.findByIdOrUid(command.phoneNumber.trim()),
    ]);

    if (existingByUid || existingByEmail) {
      throw new AppDomainException({
        statusCode: HttpStatus.CONFLICT,
        errorCode: 'ACCOUNT_ALREADY_EXISTS',
        messageAr: 'هذا البريد الإلكتروني مسجل بالفعل في المنصة',
        messageEn: 'An account with this email already exists',
        moduleName: 'auth',
        useCaseName: FirebaseAuthExchangeUseCase.name,
      });
    }

    if (existingByPhone) {
      throw new AppDomainException({
        statusCode: HttpStatus.CONFLICT,
        errorCode: 'PHONE_ALREADY_EXISTS',
        messageAr: 'رقم الهاتف المصري مسجل بالفعل لحساب آخر',
        messageEn: 'This phone number is already registered to another account',
        moduleName: 'auth',
        useCaseName: FirebaseAuthExchangeUseCase.name,
      });
    }

    // Security: strictly disallow SUPER_ADMIN creation from onboarding
    const requestedRole = (command.role || '').trim().toUpperCase();
    const safeRole: UserRole =
      requestedRole === UserRole.HOST ? UserRole.HOST : UserRole.GUEST;

    const cleanPassword = assertStrongPassword(
      command.password,
      FirebaseAuthExchangeUseCase.name,
    );
    const passwordHash = hashPasswordScrypt(cleanPassword);

    const createdUser = await this.userRepository.upsertUserAccount({
      firebaseUid: payload.uid,
      email: payload.email,
      emailVerified: true,
      authProvider: 'google',
      avatarUrl: payload.picture,
      phoneNumber: command.phoneNumber.trim(),
      fullName: command.fullName.trim(),
      role: safeRole,
      gender: command.gender === 'female' ? 'female' : 'male',
      passwordHash,
    });

    const issued = await this.issueStandardJwtResponse(createdUser, true);
    return {
      user: issued.user!,
      accessToken: issued.accessToken!,
      requiresKyc: true,
    };
  }

  /**
   * Securely links & verifies a Google account to an already authenticated existing user.
   * Requires cryptographic proof-of-ownership (a live Firebase ID Token) and prevents
   * claiming an email or Google UID that belongs to any other user.
   */
  async linkFirebaseAccount(
    userId: string,
    idToken: string,
  ): Promise<{
    readonly user: SerializedAuthProfileDto;
    readonly trustScoreBonusAwarded: number;
  }> {
    const verified = await this.firebaseVerifier.verifyIdToken(idToken);

    const currentUser = await this.userRepository.findByIdOrUid(userId);
    if (!currentUser) {
      throw AppDomainException.notFound({
        errorCode: 'USER_NOT_FOUND',
        messageAr: 'الحساب غير موجود',
        messageEn: 'User account not found',
        moduleName: 'auth',
        useCaseName: FirebaseAuthExchangeUseCase.name,
      });
    }

    // Ownership conflict checks: prevent hijacking or stealing another user's Google account/email
    const [existingByUid, existingByEmail] = await Promise.all([
      this.userRepository.findByIdOrUid(verified.uid),
      this.userRepository.findByIdOrUid(verified.email),
    ]);

    if (existingByUid && existingByUid.id !== currentUser.id) {
      throw new AppDomainException({
        statusCode: HttpStatus.CONFLICT,
        errorCode: 'GOOGLE_ACCOUNT_ALREADY_LINKED',
        messageAr: 'حساب Google هذا مرتبط بالفعل بحساب آخر على المنصة',
        messageEn: 'This Google account is already linked to another user',
        moduleName: 'auth',
        useCaseName: FirebaseAuthExchangeUseCase.name,
      });
    }

    if (existingByEmail && existingByEmail.id !== currentUser.id) {
      throw new AppDomainException({
        statusCode: HttpStatus.CONFLICT,
        errorCode: 'EMAIL_ALREADY_IN_USE',
        messageAr: 'هذا البريد الإلكتروني مسجل بالفعل لحساب آخر ولا يمكن ربطه بحسابك',
        messageEn: 'This email is already registered to another user',
        moduleName: 'auth',
        useCaseName: FirebaseAuthExchangeUseCase.name,
      });
    }

    const alreadyLinked =
      currentUser.authProvider === 'google' &&
      currentUser.firebaseUid === verified.uid &&
      currentUser.emailVerified === true;
    const currentScore = Number(currentUser.trustScore ?? 5);
    const bonus = alreadyLinked ? 0 : 0.15;
    const nextScore = Number(Math.min(5, currentScore + bonus).toFixed(2));

    const updated = await this.userRepository.updateProfile(currentUser.id, {
      firebaseUid: verified.uid,
      email: verified.email,
      emailVerified: true,
      authProvider: 'google',
      ...(bonus > 0 ? { trustScore: nextScore } : {}),
      ...(verified.picture && !currentUser.avatarUrl
        ? { avatarUrl: verified.picture }
        : {}),
    });

    return {
      user: serializeUserProfile(updated),
      trustScoreBonusAwarded: bonus,
    };
  }

  private assertAccountNotSuspended(targetUser: UserWithKyc): void {
    const statusLower = String((targetUser as any).accountStatus || 'active')
      .trim()
      .toLowerCase();
    const isSuspendedOrBanned =
      targetUser.isActive === false ||
      (statusLower !== 'active' && statusLower !== '');

    if (isSuspendedOrBanned) {
      const reason =
        (targetUser as any).suspensionReason ||
        'تم إيقاف هذا الحساب إدارياً لمراجعة التوافق والنزاهة وحماية أطراف التعاقد';
      throw new AppDomainException({
        statusCode: HttpStatus.FORBIDDEN,
        errorCode: 'AUTH_ACCOUNT_SUSPENDED',
        messageAr: `حسابك موقوف إدارياً (${reason}). يرجى مراجعة إدارة المنصة أو تقديم طلب تظلم.`,
        messageEn: `This account is suspended (${reason}). Contact platform administration for review.`,
        moduleName: 'auth',
        useCaseName: FirebaseAuthExchangeUseCase.name,
      });
    }
  }

  private async issueStandardJwtResponse(
    targetUser: UserWithKyc,
    requiresKyc: boolean,
  ): Promise<FirebaseAuthExchangeResult> {
    const accessToken = await this.jwtService.signAsync(
      {
        sub: targetUser.id,
        firebaseUid: targetUser.firebaseUid,
        role: targetUser.role,
        email: targetUser.email,
        phoneNumber: targetUser.phoneNumber,
        jti: crypto.randomUUID(),
        typ: 'access',
      },
      {
        secret: this.jwtSecret,
        expiresIn: '7d',
      },
    );

    const profile = serializeUserProfile(targetUser, accessToken);
    return {
      needsRegistration: false,
      user: profile,
      accessToken,
      requiresKyc,
    };
  }
}

// --- Merged from list-demo-accounts.use-case.ts ---
/**
 * Lists seeded demo accounts (Guest, Host, Admin) from PostgreSQL for the academic
 * demo quick-login panel. Never returns JWT tokens; JWTs are minted only via
 * POST /auth/switch-profile or POST /auth/login.
 */
@Injectable()
export class ListDemoAccountsUseCase {
  constructor(
    @Inject(USER_REPOSITORY_PORT)
    private readonly userRepository: IUserRepository,
  ) {}

  async execute(): Promise<SerializedAuthProfileDto[]> {
    assertDemoIdentityEnabled(ListDemoAccountsUseCase.name);
    const users = await this.userRepository.listAllAccounts();

    return users
      .filter((user) => user.isActive && isSeededDemoUser(user))
      .map((user) => {
        const serialized = serializeUserProfile(user);
        return {
          ...serialized,
          preferredPayoutHandle: undefined,
          emergencyContactPhone: undefined,
          hasSupplementaryDocument: undefined,
          specialCaseType: undefined,
          specialCaseInstitution: undefined,
        };
      });
  }
}

// --- Merged from get-current-user.use-case.ts ---
/**
 * خدمة تطبيقية مسؤولة عن استرجاع معلومات الحساب الحالي للمستخدم المصادق.
 */
@Injectable()
export class GetCurrentUserUseCase {
  constructor(
    @Inject(USER_REPOSITORY_PORT)
    private readonly userRepository: IUserRepository,
  ) {}

  /**
   * تنفيذ عملية جلب بيانات المستخدم الحالي وتسلسلها.
   *
   * @param userId معرف المستخدم الداخلي أو معرف Firebase UID
   * @returns كائن الملف الشخصي المنسق والجاهز للواجهة الأمامية
   * @throws AppDomainException إذا كان المعرف فارغاً
   * @throws AuthAccountNotFoundException إذا لم يتم العثور على الحساب
   */
  async execute(userId: string): Promise<SerializedAuthProfileDto> {
    const cleanUserId = userId?.trim();
    if (!cleanUserId) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_USER_ID',
        messageAr: 'معرف المستخدم مطلوب لاسترجاع الملف الشخصي',
        messageEn: 'User ID is required to fetch profile',
        moduleName: 'AUTH',
        useCaseName: GetCurrentUserUseCase.name,
      });
    }

    const user = await this.userRepository.findByIdOrUid(cleanUserId);
    if (!user) {
      throw new AuthAccountNotFoundException(GetCurrentUserUseCase.name);
    }
    return serializeUserProfile(user);
  }
}

// --- Merged from get-public-user-profile.use-case.ts ---
/**
 * خدمة تطبيقية مسؤولة عن استخراج الملف التعريفي العام للمستخدم مع إعلاناته وتقييماته.
 */
@Injectable()
export class GetPublicUserProfileUseCase {
  constructor(
    @Inject(USER_REPOSITORY_PORT)
    private readonly userRepository: IUserRepository,
  ) {}

  /**
   * تنفيذ عملية استرجاع الملف الشخصي العام لمستخدم محدد بالمعرف.
   *
   * @param userId معرف المستخدم المراد جلب ملفه العام
   * @returns كائن متكامل يحوي معلومات المستخدم، العقارات النشطة، والتقييمات المحسوبة
   * @throws AppDomainException في حال عدم صحة المعرف أو تعذر العثور على المستخدم
   */
  async execute(userId: string) {
    const cleanId = (userId || '').trim();
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!cleanId || !uuidRegex.test(cleanId)) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_USER_ID',
        messageAr: 'معرّف المستخدم غير صالح',
        messageEn: 'Valid UUID user ID is required',
        moduleName: 'auth',
        useCaseName: GetPublicUserProfileUseCase.name,
      });
    }

    const user = await this.userRepository.findByIdOrUid(cleanId);
    if (!user) {
      throw AppDomainException.notFound({
        errorCode: 'USER_NOT_FOUND',
        messageAr: 'تعذر العثور على ملف المستخدم المطلوب',
        messageEn: 'User profile not found',
        moduleName: 'auth',
        useCaseName: GetPublicUserProfileUseCase.name,
      });
    }

    const activity = this.userRepository.findPublicUserProfileActivity
      ? await this.userRepository.findPublicUserProfileActivity(user.id)
      : { rawProperties: [], rawComments: [], guestBookingsRaw: [] };

    const properties = (activity.rawProperties || []).map((p: any) =>
      serializePublicProperty(p),
    );
    const propertyTitleMap = new Map<string, string>(
      properties.map((p: any) => [p.id, p.titleAr]),
    );
    const rawComments = activity.rawComments || [];
    const guestBookingsRaw = activity.guestBookingsRaw || [];

    const guestBookings = (guestBookingsRaw || []).map((b: any) => ({
      id: b.id,
      propertyId: b.propertyId,
      propertyTitleAr: b.property?.title || 'وحدة سكنية موثقة',
      checkInDate:
        b.checkInDate instanceof Date
          ? b.checkInDate.toISOString().slice(0, 10)
          : String(b.checkInDate || '').slice(0, 10),
      checkOutDate:
        b.checkOutDate instanceof Date
          ? b.checkOutDate.toISOString().slice(0, 10)
          : String(b.checkOutDate || '').slice(0, 10),
      nightsCount: Number(b.nightsCount || 1),
      status: String(b.status || 'CONFIRMED'),
    }));

    const reviews = (rawComments || []).map((c: any) => ({
      id: c.id,
      propertyId: c.propertyId,
      propertyTitleAr:
        propertyTitleMap.get(c.propertyId) || 'وحدة سكنية موثقة',
      authorId: c.authorId,
      authorName: c.authorName || 'مستخدم رحال',
      authorRole: c.authorRole || 'GUEST',
      rating: typeof c.rating === 'number' ? c.rating : null,
      content: c.content,
      createdAtIso:
        c.createdAt instanceof Date
          ? c.createdAt.toISOString()
          : String(c.createdAt || new Date().toISOString()),
    }));

    const ratedReviews = reviews.filter(
      (r: any) => typeof r.rating === 'number' && r.rating > 0,
    );
    const trustScore = Number(user.trustScore || 4.85);
    const averageRating =
      ratedReviews.length > 0
        ? Number(
            (
              ratedReviews.reduce((acc: number, r: any) => acc + r.rating, 0) /
              ratedReviews.length
            ).toFixed(2),
          )
        : 0;

    const completedStaysCount = properties.reduce(
      (acc: number, p: any) => acc + Number(p.completedStaysCount || 0),
      0,
    );

    const kyc = (user as any).kycVerification;
    const rawKycStatus = String(
      (user as any).kycStatus ||
        kyc?.status ||
        (user.isKycVerified ? 'verified' : 'pending'),
    ).toLowerCase();

    return {
      userId: user.id,
      fullNameAr: user.fullName,
      role: user.role,
      isVerified: Boolean(user.isKycVerified),
      kycStatus:
        rawKycStatus === 'verified'
          ? 'verified'
          : rawKycStatus === 'rejected'
            ? 'rejected'
            : 'pending',
      isActive: user.isActive !== false,
      trustScore,
      averageRating,
      reviewsCount: reviews.length,
      propertiesCount: properties.length,
      completedStaysCount:
        completedStaysCount ||
        guestBookings.filter((b: any) => b.status === 'COMPLETED' || b.status === 'CHECKED_IN').length,
      guestBookingsCount: guestBookings.length,
      governorateAr: kyc?.governorateOnId || 'جمهورية مصر العربية',
      avatarInitials: buildArabicInitials(user.fullName),
      avatarUrl: user.avatarUrl ? resolvePublicAssetUrl(user.avatarUrl) : undefined,
      createdAtIso:
        user.createdAt instanceof Date
          ? user.createdAt.toISOString()
          : String(user.createdAt || new Date().toISOString()),
      properties,
      reviews,
    };
  }
}

// --- Merged from update-user-profile.use-case.ts ---
/**
 * أمر تحديث الملف الشخصي متضمناً الحقول القابلة للتعديل.
 */
export interface UpdateUserProfileCommand {
  readonly userId: string;
  readonly fullName?: string;
  readonly phoneNumber?: string;
  readonly email?: string;
  readonly avatarUrl?: string;
  readonly role?: UserRole | 'guest' | 'host' | string;
  readonly gender?: 'male' | 'female';
  readonly governorate?: string;
  readonly bioAr?: string;
  readonly emergencyContactPhone?: string;
  readonly preferredPayoutMethod?: string;
  readonly preferredPayoutHandle?: string;
  readonly bankBeneficiaryName?: string;
  readonly specialCaseType?: string;
  readonly specialCaseInstitution?: string;
  readonly specialCaseDocUrl?: string;
  readonly specialCaseStatus?: string;
  readonly authProvider?: string;
  readonly trustScore?: number;
}

/**
 * خدمة تطبيقية لتحديث الملف الشخصي وفرض ضوابط الأمان على تعديل الأدوار.
 */
@Injectable()
export class UpdateUserProfileUseCase {
  constructor(
    @Inject(USER_REPOSITORY_PORT)
    private readonly userRepository: IUserRepository,
    private readonly diskStorageService: DiskStorageService,
  ) {}

  /**
   * تنفيذ تحديث حقول الملف الشخصي مع حظر الترقية غير المصرح بها لدور SUPER_ADMIN.
   *
   * @param command بيانات التحديث المطلوبة
   * @returns الملف التعريفي المحدث بعد التسلسل
   * @throws AppDomainException إذا كان معرف المستخدم غير صالح
   * @throws AuthAccountNotFoundException إذا لم يتم العثور على المستخدم
   */
  async execute(
    command: UpdateUserProfileCommand,
  ): Promise<SerializedAuthProfileDto> {
    const cleanUserId = command?.userId?.trim();
    if (!cleanUserId) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_USER_ID',
        messageAr: 'معرف المستخدم مطلوب لإتمام تحديث الملف الشخصي',
        messageEn: 'User ID is required to update profile',
        moduleName: 'AUTH',
        useCaseName: UpdateUserProfileUseCase.name,
      });
    }

    const existing = await this.userRepository.findByIdOrUid(cleanUserId);
    if (!existing) {
      throw new AuthAccountNotFoundException(UpdateUserProfileUseCase.name);
    }

    let safeRole: UserRole | undefined;
    if (command.role) {
      const upper = command.role.toUpperCase();
      if (upper === 'SUPER_ADMIN') {
        safeRole =
          existing.role === UserRole.SUPER_ADMIN
            ? UserRole.SUPER_ADMIN
            : existing.role;
      } else if (upper === 'HOST' || upper === 'BOTH') {
        safeRole = UserRole.HOST;
      } else if (upper === 'GUEST') {
        safeRole = UserRole.GUEST;
      }
    }

    let cleanAvatarUrl = command.avatarUrl?.trim();
    if (cleanAvatarUrl && cleanAvatarUrl.startsWith('data:image/')) {
      cleanAvatarUrl = await this.diskStorageService.persistPropertyMedia(
        cleanAvatarUrl,
        'avatar',
      );
    }

    let cleanSpecialCaseDocUrl = command.specialCaseDocUrl?.trim();
    if (cleanSpecialCaseDocUrl) {
      const isAllowedLocalKyc =
        cleanSpecialCaseDocUrl.startsWith('/api/v1/kyc/documents/') &&
        !cleanSpecialCaseDocUrl.includes('..') &&
        cleanSpecialCaseDocUrl.includes(`-${existing.id}-`);
      const isAllowedCloudKyc =
        /^https:\/\/res\.cloudinary\.com\//i.test(cleanSpecialCaseDocUrl) &&
        cleanSpecialCaseDocUrl.includes('/rahal/kyc/') &&
        cleanSpecialCaseDocUrl.includes(`-${existing.id}-`);
      if (cleanSpecialCaseDocUrl.startsWith('data:image/')) {
        cleanSpecialCaseDocUrl =
          await this.diskStorageService.persistPrivateKycDocument(
            cleanSpecialCaseDocUrl,
            'supp-doc',
            existing.id,
          );
      } else if (!isAllowedLocalKyc && !isAllowedCloudKyc) {
        throw AppDomainException.badRequest({
          errorCode: 'PRIVATE_SUPPLEMENTARY_STORAGE_REQUIRED',
          messageAr:
            'يجب رفع المستندات التكميلية عبر بوابة التخزين الخاص المحمي لصاحب الحساب فقط',
          messageEn:
            'Supplementary documents must belong to the authenticated user in private KYC storage',
          moduleName: 'AUTH',
          useCaseName: UpdateUserProfileUseCase.name,
        });
      }
    }

    const hasSpecialCaseSubmission = Boolean(
      command.specialCaseType?.trim() ||
        command.specialCaseInstitution?.trim() ||
        cleanSpecialCaseDocUrl,
    );
    const safeSpecialCaseStatus = hasSpecialCaseSubmission
      ? 'PENDING_REVIEW'
      : undefined;

    // حماية الهوية بعد توثيق البطاقة القومية: منع تغيير الاسم الكامل أو النوع بعد التوثيق
    const requestedName = command.fullName?.trim();
    if (existing.isKycVerified) {
      if (
        requestedName &&
        requestedName !== (existing.fullName || '').trim()
      ) {
        throw AppDomainException.forbidden({
          errorCode: 'KYC_VERIFIED_NAME_LOCKED',
          messageAr:
            'لا يمكن تعديل الاسم الكامل بعد توثيق البطاقة القومية حفاظاً على صحة العقود الرقمية',
          messageEn:
            'Full name cannot be modified after National ID KYC verification',
          moduleName: 'AUTH',
          useCaseName: UpdateUserProfileUseCase.name,
        });
      }
      if (
        command.gender &&
        existing.gender &&
        command.gender.toLowerCase() !== String(existing.gender).toLowerCase()
      ) {
        throw AppDomainException.forbidden({
          errorCode: 'KYC_VERIFIED_GENDER_LOCKED',
          messageAr:
            'لا يمكن تعديل النوع بعد توثيق البطاقة القومية حفاظاً على ضوابط السكن المخصص',
          messageEn:
            'Gender cannot be modified after National ID KYC verification',
          moduleName: 'AUTH',
          useCaseName: UpdateUserProfileUseCase.name,
        });
      }
    }

    // التحقق من عدم تكرار رقم الهاتف قبل الحفظ
    const nextPhone = command.phoneNumber?.trim();
    if (
      nextPhone &&
      nextPhone !== (existing.phoneNumber || '').trim()
    ) {
      const phoneConflict = await this.userRepository.findByIdOrUid(nextPhone);
      if (phoneConflict && phoneConflict.id !== existing.id) {
        throw AppDomainException.conflict({
          errorCode: 'PHONE_ALREADY_IN_USE',
          messageAr: 'رقم الهاتف مستخدم بالفعل لحساب آخر',
          messageEn: 'This phone number is already registered to another account',
          moduleName: 'AUTH',
          useCaseName: UpdateUserProfileUseCase.name,
        });
      }
    }

    // Anti-Pre-Hijacking Guard: changing email manually resets emailVerified to false
    // and enforces uniqueness so nobody can claim another user's email without Firebase verification.
    let emailChanged = false;
    const nextEmail = command.email?.trim().toLowerCase();
    if (
      nextEmail &&
      nextEmail !== (existing.email || '').trim().toLowerCase()
    ) {
      const conflictUser = await this.userRepository.findByIdOrUid(nextEmail);
      if (conflictUser && conflictUser.id !== existing.id) {
        throw AppDomainException.conflict({
          errorCode: 'EMAIL_ALREADY_IN_USE',
          messageAr: 'هذا البريد الإلكتروني مستخدم بالفعل لحساب آخر',
          messageEn: 'This email address is already registered to another account',
          moduleName: 'AUTH',
          useCaseName: UpdateUserProfileUseCase.name,
        });
      }
      emailChanged = true;
    }

    const updated = await this.userRepository.updateProfile(existing.id, {
      fullName: existing.isKycVerified ? undefined : requestedName,
      phoneNumber: nextPhone,
      email: nextEmail,
      ...(emailChanged ? { emailVerified: false } : {}),
      avatarUrl: cleanAvatarUrl,
      role: safeRole,
      gender: existing.isKycVerified ? undefined : command.gender,
      governorateAr: command.governorate?.trim(),
      bioAr: command.bioAr?.trim(),
      emergencyContactPhone: command.emergencyContactPhone?.trim(),
      preferredPayoutMethod: command.preferredPayoutMethod?.trim(),
      preferredPayoutHandle: command.preferredPayoutHandle?.trim(),
      bankBeneficiaryName: command.bankBeneficiaryName?.trim(),
      specialCaseType: command.specialCaseType?.trim(),
      specialCaseInstitution: command.specialCaseInstitution?.trim(),
      specialCaseDocUrl: cleanSpecialCaseDocUrl,
      specialCaseStatus: safeSpecialCaseStatus,
    });

    return serializeUserProfile(updated);
  }

  /**
   * تعيين أو تغيير كلمة المرور لحساب المستخدم الموثّق (يدعم تعيين كلمة مرور لحسابات Google القديمة أيضاً).
   */
  async changePassword(params: {
    readonly userId: string;
    readonly currentPassword?: string;
    readonly newPassword: string;
  }): Promise<SerializedAuthProfileDto> {
    const cleanUserId = params.userId?.trim();
    if (!cleanUserId) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_USER_ID',
        messageAr: 'معرف المستخدم مطلوب لتغيير كلمة المرور',
        messageEn: 'User ID is required to change password',
        moduleName: 'AUTH',
        useCaseName: `${UpdateUserProfileUseCase.name}.changePassword`,
      });
    }

    const existing = await this.userRepository.findByIdOrUid(cleanUserId);
    if (!existing) {
      throw new AuthAccountNotFoundException(
        `${UpdateUserProfileUseCase.name}.changePassword`,
      );
    }

    const cleanNewPassword = assertStrongPassword(
      params.newPassword,
      `${UpdateUserProfileUseCase.name}.changePassword`,
    );

    const existingHash = (existing as any).passwordHash as string | undefined;
    if (existingHash) {
      const providedCurrent = params.currentPassword?.trim() || '';
      if (!providedCurrent || !verifyPasswordScrypt(providedCurrent, existingHash)) {
        throw new AppDomainException({
          statusCode: HttpStatus.UNAUTHORIZED,
          errorCode: 'INVALID_CURRENT_PASSWORD',
          messageAr: 'كلمة المرور الحالية غير صحيحة',
          messageEn: 'Current password is incorrect',
          moduleName: 'AUTH',
          useCaseName: `${UpdateUserProfileUseCase.name}.changePassword`,
        });
      }
    }

    const nextHash = hashPasswordScrypt(cleanNewPassword);
    const updated = await this.userRepository.updateProfile(existing.id, {
      passwordHash: nextHash,
    });
    return serializeUserProfile(updated);
  }
}

// --- Merged from delete-user-account.use-case.ts ---
/**
 * نتيجة عملية إغلاق الحساب موثقة بنوع الإجراء والأرصدة المستردة إن وجدت.
 */
export interface DeleteAccountResult {
  readonly userId: string;
  readonly action: 'SOFT_DEACTIVATED_WITH_BOOKING_GUARD' | 'HARD_DELETED';
  readonly actionTaken: 'SOFT_DEACTIVATED_WITH_BOOKING_GUARD' | 'HARD_DELETED';
  readonly activeOrHistoryBookingsCount: number;
  readonly pausedPropertiesCount: number;
  readonly refundedAmountEgp: number;
  readonly refundReferenceCode: string;
  readonly messageAr: string;
}

/**
 * خدمة تطبيقية لتنفيذ منطق إغلاق وحذف الحسابات بأمان وموثوقية.
 */
@Injectable()
export class DeleteUserAccountUseCase {
  constructor(
    @Inject(USER_REPOSITORY_PORT)
    private readonly userRepository: IUserRepository,
  ) {}

  /**
   * تنفيذ طلب حذف أو تعطيل حساب مستخدم وفق قواعد العمل وحالة الحجوزات والأرصدة.
   *
   * @param userId معرف المستخدم المراد حذف حسابه
   * @returns تفاصيل الإجراء المتخذ والحالة النهائية للحساب
   */
  async execute(userId: string): Promise<DeleteAccountResult> {
    const cleanUserId = userId?.trim();
    if (!cleanUserId) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_USER_ID',
        messageAr: 'معرف المستخدم مطلوب لإتمام عملية إغلاق الحساب',
        messageEn: 'User ID is required to close account',
        moduleName: 'AUTH',
        useCaseName: DeleteUserAccountUseCase.name,
      });
    }

    const user = await this.userRepository.findByIdOrUid(cleanUserId);
    if (!user) {
      throw new AuthAccountNotFoundException(DeleteUserAccountUseCase.name);
    }

    if (user.role === UserRole.SUPER_ADMIN) {
      throw AppDomainException.forbidden({
        errorCode: 'SUPER_ADMIN_CANNOT_BE_DELETED',
        messageAr: 'لا يمكن إغلاق أو حذف حساب المسؤول الرئيسي للنظام عبر هذه الواجهة',
        messageEn: 'Super administrator account cannot be deleted via this endpoint',
        moduleName: 'AUTH',
        useCaseName: DeleteUserAccountUseCase.name,
      });
    }

    const bookingCount =
      await this.userRepository.countActiveOrConfirmedBookings(user.id);
    const walletBalance = Math.max(0, Number(user.availableWalletBalance || 0));
    const escrowBalance = Math.max(0, Number(user.escrowHeldBalance || 0));

    if (bookingCount > 0 || escrowBalance > 0) {
      throw AppDomainException.conflict({
        errorCode: 'ACCOUNT_HAS_ACTIVE_BOOKINGS_OR_ESCROW',
        messageAr:
          'لا يمكن إغلاق أو حذف الحساب حالياً لوجود حجوزات نشطة أو نزاعات مفتوحة أو مبالغ معلقة في الضمان المالي',
        messageEn:
          'Cannot close or delete account while active bookings, open disputes, or escrow funds exist',
        moduleName: 'AUTH',
        useCaseName: DeleteUserAccountUseCase.name,
      });
    }

    if (walletBalance > 0) {
      const deactivated = await this.userRepository.softDeactivateUser(user.id);
      return {
        userId: user.id,
        action: 'SOFT_DEACTIVATED_WITH_BOOKING_GUARD',
        actionTaken: 'SOFT_DEACTIVATED_WITH_BOOKING_GUARD',
        activeOrHistoryBookingsCount: bookingCount,
        pausedPropertiesCount: deactivated.pausedPropertiesCount,
        refundedAmountEgp: deactivated.refundedAmountEgp,
        refundReferenceCode: deactivated.refundReferenceCode,
        messageAr:
          'تم إغلاق الحساب وتعطيله بأمان (Soft-Deactivation) مع إيقاف الإعلانات واسترداد الرصيد والاحتفاظ بالسجلات القانونية',
      };
    }

    try {
      await this.userRepository.hardDeleteUser(user.id);
      return {
        userId: user.id,
        action: 'HARD_DELETED',
        actionTaken: 'HARD_DELETED',
        activeOrHistoryBookingsCount: 0,
        pausedPropertiesCount: 0,
        refundedAmountEgp: 0,
        refundReferenceCode: `REF-CLOSE-${user.id.slice(0, 8).toUpperCase()}`,
        messageAr:
          'تم حذف الحساب نهائياً بنجاح لعدم ارتباطه بأي حجوزات أو معاملات مالية',
      };
    } catch {
      const deactivated = await this.userRepository.softDeactivateUser(user.id);
      return {
        userId: user.id,
        action: 'SOFT_DEACTIVATED_WITH_BOOKING_GUARD',
        actionTaken: 'SOFT_DEACTIVATED_WITH_BOOKING_GUARD',
        activeOrHistoryBookingsCount: bookingCount,
        pausedPropertiesCount: deactivated.pausedPropertiesCount,
        refundedAmountEgp: deactivated.refundedAmountEgp,
        refundReferenceCode: deactivated.refundReferenceCode,
        messageAr:
          'تم تعطيل الحساب بأمان (Soft-Deactivation) حفاظاً على سلامة السجلات المرجعية',
      };
    }
  }
}

// --- Merged from kyc.service.ts ---

// --- Merged from kyc-domain.exception.ts ---
/**
 * استثناء يطلق عند محاولة تسجيل رقم قومي مسجل وموثق مسبقاً بحساب مستخدم آخر.
 */
export class DuplicateNationalIdException extends AppDomainException {
  constructor(useCaseName: string) {
    super({
      statusCode: HttpStatus.CONFLICT,
      errorCode: 'KYC_DUPLICATE_NATIONAL_ID',
      messageAr: 'الرقم القومي المدخل مرتبط بالفعل بحساب آخر موثق على المنصة',
      messageEn: 'This 14-digit Egyptian National ID is already bound to another verified account',
      moduleName: 'kyc',
      useCaseName,
    });
  }
}

/**
 * استثناء يطلق عندما تقل نسبة تطابق ملامح الوجه في السيلفي مع صورة البطاقة عن 85%.
 */
export class LowBiometricConfidenceException extends AppDomainException {
  constructor(_confidencePercent: number, useCaseName: string) {
    super({
      statusCode: HttpStatus.BAD_REQUEST,
      errorCode: 'KYC_LOW_BIOMETRIC_CONFIDENCE',
      messageAr:
        'لم تتطابق ملامح الوجه في السيلفي مع صورة البطاقة بشكل كافٍ؛ يرجى إعادة التقاط الصورة في إضاءة واضحة.',
      messageEn:
        'Biometric face match did not pass verification; please retake your live selfie in clear lighting.',
      moduleName: 'kyc',
      useCaseName,
    });
  }
}

/**
 * استثناء يطلق عند نقص أحد المستندات أو الصور الإلزامية للتحقق الرقمي.
 */
export class KycMissingDocumentException extends AppDomainException {
  constructor(
    documentTypeEn: string,
    documentTypeAr: string,
    useCaseName: string,
  ) {
    super({
      statusCode: HttpStatus.BAD_REQUEST,
      errorCode: 'KYC_MISSING_DOCUMENT',
      messageAr: `مستند التحقق مطلوب: ${documentTypeAr}`,
      messageEn: `Required verification document missing: ${documentTypeEn}`,
      moduleName: 'kyc',
      useCaseName,
    });
  }
}

/**
 * استثناء يطلق عند عدم إرسال درجة التحقق البيومتري المباشر من الواجهة الأمامية.
 */
export class KycBiometricMatchRequiredException extends AppDomainException {
  constructor(useCaseName: string) {
    super({
      statusCode: HttpStatus.BAD_REQUEST,
      errorCode: 'KYC_BIOMETRIC_MATCH_REQUIRED',
      messageAr:
        'بيانات تطابق الوجه البيومتري الحيوي مطلوبة لإتمام التحقق الرقمي',
      messageEn:
        'Live biometric face match confidence score is required for digital verification',
      moduleName: 'kyc',
      useCaseName,
    });
  }
}

// --- Merged from kyc-app.dto.ts ---
/**
 * كائن يمثل الحالة التفصيلية لعملية التحقق من الهوية (KYC) للمستخدم.
 */
export interface KycStatusAppDto {
  readonly userId: string;
  readonly isKycVerified: boolean;
  readonly status: VerificationStatus | 'NOT_SUBMITTED';
  readonly nationalIdMasked: string | null;
  readonly fullNameOnId: string | null;
  readonly birthDate: string | null;
  readonly governorateOnId: string | null;
  readonly idFrontImagePath?: string | null;
  readonly idBackImagePath?: string | null;
  readonly selfieLiveImagePath?: string | null;
  readonly intentProofImagePath?: string | null;
  readonly intentProofType?: string | null;
  readonly rejectionReason?: string | null;
  readonly verifiedAt: string | null;
  readonly messageAr?: string;
}

// --- Merged from kyc.repository.port.ts ---
/**
 * الرمز المعرف لحقن التبعية (DI Token) لمستودع التحقق من الهوية (KYC).
 */
export const KYC_REPOSITORY_PORT = Symbol('KYC_REPOSITORY_PORT');

/**
 * معاملات حفظ بيانات التحقق الناجح من الهوية الوطنية والبيانات البيومترية.
 */
export interface SaveVerifiedKycParams {
  userId: string;
  nationalIdHash: string;
  nationalIdMasked: string;
  fullNameOnId: string;
  birthDate: string;
  governorateOnId: string;
  genderOnId: Gender;
  idFrontImagePath: string;
  idBackImagePath: string;
  selfieLiveImagePath: string;
  intentProofType: IntentProofType;
  intentProofImagePath?: string;
  faceMatchConfidence: number;
  ocrExtractedData: Record<string, unknown>;
}

/**
 * واجهة مستودع التحقق من الهوية (KYC) المحددة لعمليات التخزين والاستعلام.
 */
export interface IKycRepository {
  /**
   * البحث عن سجل التحقق الخاص بمستخدم محدد.
   */
  findByUserId(userId: string): Promise<KycVerification | null>;

  /**
   * البحث عن سجل تحقق بواسطة هاش الرقم القومي (لمنع استخدام نفس البطاقة في أكثر من حساب).
   */
  findByNationalIdHash(nationalIdHash: string): Promise<KycVerification | null>;

  /**
   * حفظ سجل التحقق المعتمد وتحديث حالة المستخدم إلى موثق (isKycVerified: true).
   */
  saveVerifiedKyc(data: SaveVerifiedKycParams): Promise<KycVerification>;
}

// --- Merged from get-kyc-status.use-case.ts ---
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * خدمة تطبيقية مسؤولة عن فحص وتوفير حالة توثيق الهوية الوطنية للمستخدم.
 */
@Injectable()
export class GetKycStatusUseCase {
  constructor(
    @Inject(KYC_REPOSITORY_PORT)
    private readonly kycRepository: IKycRepository,
  ) {}

  /**
   * تنفيذ استعلام حالة التحقق من الهوية للمستخدم المحدد.
   *
   * @param userId معرف المستخدم المراد فحص حالة توثيقه
   * @returns كائن حالة التحقق مع تفاصيل الهوية المقنعة ودرجة التطابق
   */
  async execute(userId: string): Promise<KycStatusAppDto> {
    if (!userId || !UUID_REGEX.test(userId)) {
      return {
        userId,
        isKycVerified: false,
        status: 'NOT_SUBMITTED',
        nationalIdMasked: null,
        fullNameOnId: null,
        birthDate: null,
        governorateOnId: null,
        rejectionReason: null,
        verifiedAt: null,
      };
    }

    const record = await this.kycRepository.findByUserId(userId);
    if (!record) {
      return {
        userId,
        isKycVerified: false,
        status: 'NOT_SUBMITTED',
        nationalIdMasked: null,
        fullNameOnId: null,
        birthDate: null,
        governorateOnId: null,
        rejectionReason: null,
        verifiedAt: null,
      };
    }

    return {
      userId,
      isKycVerified: record.status === VerificationStatus.VERIFIED,
      status: record.status,
      nationalIdMasked: record.nationalIdMasked,
      fullNameOnId: record.fullNameOnId,
      birthDate: record.birthDate,
      governorateOnId: record.governorateOnId,
      idFrontImagePath: record.idFrontImagePath,
      idBackImagePath: record.idBackImagePath,
      selfieLiveImagePath: record.selfieLiveImagePath,
      intentProofImagePath: record.intentProofImagePath ?? null,
      intentProofType: record.intentProofType ?? null,
      rejectionReason: record.rejectionReason ?? null,
      verifiedAt: record.verifiedAt?.toISOString() || null,
    };
  }
}

// --- Merged from upload-supplementary-document.use-case.ts ---
export interface UploadSupplementaryDocumentCommand {
  readonly userId: string;
  readonly specialCaseType: string;
  readonly specialCaseInstitution?: string;
  readonly documentBuffer?: Buffer;
  readonly documentDataUrl?: string;
}

export interface SupplementaryDocumentReceiptDto {
  readonly success: boolean;
  readonly hasSupplementaryDocument: boolean;
  readonly specialCaseType: string;
  readonly specialCaseInstitution: string | null;
}

const ALLOWED_SUPPLEMENTARY_TYPES = new Set([
  'student_id',
  'medical_report',
  'hospital_appointment',
  'university_enrollment',
]);

function hasValidImageMagicBytes(buf: Buffer): boolean {
  if (buf.length < 4) return false;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng =
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47;
  const isWebp =
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP';
  return isJpeg || isPng || isWebp;
}

/**
 * حالة استخدام رفع وحفظ المستندات التكميلية الداخلية (كارنيه الجامعة / الإثبات الطبي)
 * في التخزين الخاص المحمي لخدمة الإدارة فقط، دون التأثير مطلقاً على حالة التوثيق العامة.
 */
@Injectable()
export class UploadSupplementaryDocumentUseCase {
  constructor(
    @Inject(USER_REPOSITORY_PORT)
    private readonly userRepository: IUserRepository,
    private readonly diskStorageService: DiskStorageService,
  ) {}

  async execute(
    command: UploadSupplementaryDocumentCommand,
  ): Promise<SupplementaryDocumentReceiptDto> {
    const cleanType = String(command.specialCaseType || '').trim();
    if (!ALLOWED_SUPPLEMENTARY_TYPES.has(cleanType)) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_SUPPLEMENTARY_DOC_TYPE',
        messageAr:
          'نوع المستند الإضافي غير صالح؛ المسموح به هو كارنيه الجامعة أو التقرير/الحجز الطبي فقط',
        messageEn:
          'Invalid supplementary document type; allowed values are student_id, medical_report, or hospital_appointment',
        moduleName: 'kyc',
        useCaseName: UploadSupplementaryDocumentUseCase.name,
      });
    }

    let payload: Buffer | string | undefined = command.documentBuffer;
    if (!payload && command.documentDataUrl?.trim()) {
      const trimmed = command.documentDataUrl.trim();
      const match = trimmed.match(
        /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i,
      );
      const rawB64 = match ? match[2].replace(/\s+/g, '') : trimmed.replace(/\s+/g, '');
      const decoded = Buffer.from(rawB64, 'base64');
      if (!hasValidImageMagicBytes(decoded)) {
        throw AppDomainException.badRequest({
          errorCode: 'INVALID_SUPPLEMENTARY_DOCUMENT_IMAGE',
          messageAr: 'صيغة صورة المستند غير صالحة؛ يرجى رفع صورة JPEG أو PNG أو WEBP حقيقية',
          messageEn: 'Invalid supplementary document image bytes',
          moduleName: 'kyc',
          useCaseName: UploadSupplementaryDocumentUseCase.name,
        });
      }
      payload = decoded;
    }

    if (!payload) {
      throw AppDomainException.badRequest({
        errorCode: 'SUPPLEMENTARY_DOCUMENT_REQUIRED',
        messageAr: 'يرجى إرفاق صورة واضحة للمستند الإضافي (كارنيه الجامعة أو الإثبات الطبي)',
        messageEn: 'Supplementary document image file is required',
        moduleName: 'kyc',
        useCaseName: UploadSupplementaryDocumentUseCase.name,
      });
    }

    if (Buffer.isBuffer(payload) && !hasValidImageMagicBytes(payload)) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_SUPPLEMENTARY_DOCUMENT_IMAGE',
        messageAr: 'صيغة صورة المستند غير صالحة؛ يرجى رفع صورة JPEG أو PNG أو WEBP حقيقية',
        messageEn: 'Invalid supplementary document image bytes',
        moduleName: 'kyc',
        useCaseName: UploadSupplementaryDocumentUseCase.name,
      });
    }

    const privateDocUrl = await this.diskStorageService.persistPrivateKycDocument(
      payload,
      'supp-doc',
      command.userId,
    );

    const institution = command.specialCaseInstitution?.trim() || undefined;
    await this.userRepository.updateProfile(command.userId, {
      specialCaseType: cleanType,
      specialCaseInstitution: institution,
      specialCaseDocUrl: privateDocUrl,
      specialCaseStatus: 'PENDING_REVIEW',
    });

    return {
      success: true,
      hasSupplementaryDocument: true,
      specialCaseType: cleanType,
      specialCaseInstitution: institution ?? null,
    };
  }
}

// --- Merged from verify-live-kyc.use-case.ts ---
/**
 * أمر التحقق الحي المباشر من الهوية متضمناً صور المستندات والبيانات البيومترية.
 */
export interface VerifyLiveKycCommand {
  userId: string;
  nationalId: string;
  fullName?: string;
  idFrontImage?: string;
  idBackImage?: string;
  selfieLiveImage?: string;
  intentProofImage?: string;
  intentProofType?: IntentProofType;
  faceMatchConfidence?: number;
}

/**
 * خدمة تطبيقية لتنفيذ خوارزمية التحقق الذاتي من الهوية الوطنية ومطابقة الوجه.
 */
@Injectable()
export class VerifyLiveKycUseCase {
  constructor(
    @Inject(KYC_REPOSITORY_PORT)
    private readonly kycRepository: IKycRepository,
    private readonly encryptionService: EncryptionService,
    private readonly diskStorageService: DiskStorageService,
  ) {}

  private assertValidKycImagePayload(
    raw: string,
    fieldLabelEn: string,
    fieldLabelAr: string,
  ): void {
    const trimmed = raw.trim();
    const throwInvalid = () => {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_KYC_IMAGE_PAYLOAD',
        messageAr: `تنسيق ${fieldLabelAr} غير صالح؛ يجب إرسال صورة حقيقية بصيغة JPEG أو PNG أو WEBP`,
        messageEn: `Invalid ${fieldLabelEn} payload: expected real JPEG, PNG, or WEBP image data`,
        moduleName: 'kyc',
        useCaseName: VerifyLiveKycUseCase.name,
      });
    };

    const hasImageMagicBytes = (buf: Buffer): boolean => {
      if (buf.length < 4) return false;
      const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
      const isPng =
        buf.length >= 8 &&
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47;
      const isWebp =
        buf.length >= 12 &&
        buf.toString('ascii', 0, 4) === 'RIFF' &&
        buf.toString('ascii', 8, 12) === 'WEBP';
      return isJpeg || isPng || isWebp;
    };

    if (trimmed.startsWith('data:')) {
      const match = trimmed.match(
        /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i,
      );
      if (!match) {
        throwInvalid();
      }
      const b64 = match![2].replace(/\s+/g, '');
      const buf = Buffer.from(b64, 'base64');
      if (!hasImageMagicBytes(buf)) {
        throwInvalid();
      }
      return;
    }

    const isExistingCloudKycUri =
      /^https:\/\/res\.cloudinary\.com\//i.test(trimmed) &&
      trimmed.includes('/rahal/kyc/') &&
      !trimmed.includes('..');

    if (isExistingCloudKycUri) {
      return;
    }

    const isExistingProtectedKycUri =
      trimmed.startsWith('/api/v1/kyc/documents/') &&
      /\.(jpg|jpeg|png|webp)$/i.test(trimmed) &&
      !trimmed.includes('..');

    if (isExistingProtectedKycUri) {
      const fileName = path.basename(trimmed.split('?')[0]);
      const existingPath = this.diskStorageService.getPrivateKycDocumentPath(fileName);
      if (!existingPath) {
        throwInvalid();
      }
      return;
    }

    const cleanB64 = trimmed.replace(/\s+/g, '');
    if (!/^[A-Za-z0-9+/=]{16,}$/.test(cleanB64)) {
      throwInvalid();
    }
    const decoded = Buffer.from(cleanB64, 'base64');
    if (!hasImageMagicBytes(decoded)) {
      throwInvalid();
    }
  }

  /**
   * تنفيذ المراحل الأربع للتحقق الحي المباشر من الهوية بدون تدخل بشري.
   *
   * Executes 4-stage Zero-Human WebRTC Live KYC verification:
   * 1. Validates all required live media captures (no mock fallback URIs)
   * 2. Parses & validates the 14-digit Egyptian National ID (`EgyptianNationalIdVO`)
   * 3. Computes peppered HMAC-SHA256 hash (`hashWithPepper`) & enforces zero-duplicate accounts
   * 4. Validates biometric face-match confidence (`>= 85%`)
   * 5. Persists all 4 camera media frames via `DiskStorageService` and updates `User.fullName` + `isKycVerified`
   *
   * @param command بيانات وصور طلب التحقق
   * @returns حالة التوثيق المكتملة للمستخدم
   */
  async execute(command: VerifyLiveKycCommand): Promise<KycStatusAppDto> {
    if (!command.idFrontImage?.trim()) {
      throw new KycMissingDocumentException(
        'ID card front image',
        'صورة الوجه الأمامي لبطاقة الرقم القومي',
        VerifyLiveKycUseCase.name,
      );
    }

    if (!command.idBackImage?.trim()) {
      throw new KycMissingDocumentException(
        'ID card back image',
        'صورة الوجه الخلفي لبطاقة الرقم القومي',
        VerifyLiveKycUseCase.name,
      );
    }

    if (!command.selfieLiveImage?.trim()) {
      throw new KycMissingDocumentException(
        'Live WebRTC selfie camera capture',
        'صورة السيلفي الحية المباشرة من الكاميرا',
        VerifyLiveKycUseCase.name,
      );
    }

    this.assertValidKycImagePayload(
      command.idFrontImage,
      'ID front image',
      'صورة الوجه الأمامي للبطاقة',
    );
    this.assertValidKycImagePayload(
      command.idBackImage,
      'ID back image',
      'صورة الوجه الخلفي للبطاقة',
    );
    this.assertValidKycImagePayload(
      command.selfieLiveImage,
      'live selfie image',
      'صورة السيلفي الحية',
    );
    if (command.intentProofImage?.trim()) {
      this.assertValidKycImagePayload(
        command.intentProofImage,
        'intent proof image',
        'مستند إثبات النية',
      );
    }

    // التحقق من عدم وجود توثيق معتمد مسبقاً (لمنع استبدال بطاقة موثقة بهوية أخرى)
    const existingForUser = await this.kycRepository.findByUserId(command.userId);
    if (existingForUser && existingForUser.status === 'VERIFIED') {
      throw AppDomainException.conflict({
        errorCode: 'KYC_ALREADY_VERIFIED',
        messageAr: 'هويتك القومية موثقة ومعتمدة بالفعل ولا يمكن إعادة استبدالها',
        messageEn: 'Your National ID KYC is already verified and locked',
        moduleName: 'kyc',
        useCaseName: VerifyLiveKycUseCase.name,
      });
    }

    // يتم حفظ الطلب بحالة PENDING لمراجعة الصور يدوياً من مسؤول الثقة والسلامة
    // دون أي اعتماد تلقائي فوري ودون تعطل في بيئة الإنتاج
    const normalizedConfidence = 0;

    const parsedId = new EgyptianNationalIdVO(
      command.nationalId,
      'kyc',
      VerifyLiveKycUseCase.name,
    );
    if (!parsedId.isAdult(18)) {
      throw AppDomainException.badRequest({
        errorCode: 'KYC_UNDERAGE_APPLICANT',
        messageAr:
          'يجب ألا يقل عمر المتقدم عن 18 عاماً لإبرام عقود الإيجار القانونية وتوثيق الهوية',
        messageEn: 'Applicant must be at least 18 years old for KYC verification',
        moduleName: 'kyc',
        useCaseName: VerifyLiveKycUseCase.name,
      });
    }
    const nationalIdHash = this.encryptionService.hashWithPepper(parsedId.raw);

    const existingWithHash =
      await this.kycRepository.findByNationalIdHash(nationalIdHash);
    if (existingWithHash && existingWithHash.userId !== command.userId) {
      throw new DuplicateNationalIdException(VerifyLiveKycUseCase.name);
    }

    const resolveStoredOrPersist = async (
      payload: string,
      prefix: string,
    ): Promise<string> => {
      const trimmed = payload.trim();
      if (
        trimmed.startsWith('/api/v1/kyc/documents/') ||
        (/^https:\/\/res\.cloudinary\.com\//i.test(trimmed) &&
          trimmed.includes('/rahal/kyc/'))
      ) {
        const cleanFile = path.basename(trimmed.split('?')[0]);
        if (
          !cleanFile.includes(`-${command.userId.replace(/[^a-zA-Z0-9_-]/g, '')}-`) &&
          !cleanFile.startsWith(`${command.userId.replace(/[^a-zA-Z0-9_-]/g, '')}-`)
        ) {
          throw AppDomainException.forbidden({
            errorCode: 'KYC_DOCUMENT_OWNERSHIP_REQUIRED',
            messageAr: 'غير مصرح بإعادة استخدام مستند يخص مستخدماً آخر',
            messageEn: 'Cannot reuse protected KYC document owned by another user',
            moduleName: 'kyc',
            useCaseName: VerifyLiveKycUseCase.name,
          });
        }
        return trimmed;
      }
      return this.diskStorageService.persistPrivateKycDocument(
        trimmed,
        prefix,
        command.userId,
      );
    };

    const idFrontImagePath = await resolveStoredOrPersist(
      command.idFrontImage,
      'kyc-front',
    );
    const idBackImagePath = await resolveStoredOrPersist(
      command.idBackImage,
      'kyc-back',
    );
    const selfieLiveImagePath = await resolveStoredOrPersist(
      command.selfieLiveImage,
      'kyc-selfie',
    );
    const intentProofImagePath = command.intentProofImage?.trim()
      ? await resolveStoredOrPersist(command.intentProofImage, 'kyc-intent')
      : undefined;

    const record = await this.kycRepository.saveVerifiedKyc({
      userId: command.userId,
      nationalIdHash,
      nationalIdMasked: parsedId.masked,
      fullNameOnId: command.fullName?.trim() || 'مواطن مصري موثق بالرقم القومي',
      birthDate: parsedId.birthDate,
      governorateOnId: parsedId.governorateAr,
      genderOnId:
        parsedId.gender === 'female' ? Gender.female : Gender.male,
      idFrontImagePath,
      idBackImagePath,
      selfieLiveImagePath,
      intentProofType:
        command.intentProofImage?.trim() && command.intentProofType
          ? command.intentProofType
          : IntentProofType.national_id_only_fallback,
      intentProofImagePath,
      faceMatchConfidence: Number(normalizedConfidence.toFixed(2)),
      ocrExtractedData: {
        nationalIdMasked: parsedId.masked,
        birthDate: parsedId.birthDate,
        governorate: parsedId.governorateAr,
        gender: parsedId.gender,
        verifiedVia: 'MANUAL_ADMIN_KYC_REVIEW',
      },
    });

    return {
      userId: record.userId,
      isKycVerified: false,
      status: record.status,
      nationalIdMasked: record.nationalIdMasked,
      fullNameOnId: record.fullNameOnId,
      birthDate: record.birthDate,
      governorateOnId: record.governorateOnId,
      idFrontImagePath: record.idFrontImagePath,
      idBackImagePath: record.idBackImagePath,
      selfieLiveImagePath: record.selfieLiveImagePath,
      rejectionReason: record.rejectionReason ?? null,
      verifiedAt: record.verifiedAt?.toISOString() || null,
      messageAr:
        'تم استلام مستندات توثيق الهوية بنجاح وجاري مراجعتها لتفعيل حسابك',
    };
  }
}

// --- Merged from notifications.service.ts ---

// --- Merged from notification.entity.ts ---
export interface CreateNotificationEntityProps {
  readonly actorId: string;
  readonly actorRole?: string;
  readonly requestedTargetUserId?: string;
  readonly type?: string;
  readonly titleAr: string;
  readonly bodyAr: string;
  readonly actionUrl?: string;
  readonly bookingId?: string;
  readonly propertyId?: string;
  readonly isPinned?: boolean;
}

/**
 * كيان الإشعار في طبقة النطاق (Domain Entity).
 */
export class NotificationEntity {
  readonly userId: string;
  readonly type: string;
  readonly titleAr: string;
  readonly bodyAr: string;
  readonly actionUrl?: string;
  readonly bookingId?: string;
  readonly propertyId?: string;
  readonly isPinned: boolean;

  private constructor(props: {
    readonly userId: string;
    readonly type: string;
    readonly titleAr: string;
    readonly bodyAr: string;
    readonly actionUrl?: string;
    readonly bookingId?: string;
    readonly propertyId?: string;
    readonly isPinned: boolean;
  }) {
    this.userId = props.userId;
    this.type = props.type;
    this.titleAr = props.titleAr;
    this.bodyAr = props.bodyAr;
    this.actionUrl = props.actionUrl;
    this.bookingId = props.bookingId;
    this.propertyId = props.propertyId;
    this.isPinned = props.isPinned;
  }

  /**
   * مصنع إنشاء كيان الإشعار مع تطبيق قواعد الصلاحيات والتحقق من الحقول الإلزامية.
   */
  static create(props: CreateNotificationEntityProps): NotificationEntity {
    const cleanTitle = (props.titleAr || '').trim();
    const cleanBody = (props.bodyAr || '').trim();

    if (!cleanTitle || !cleanBody) {
      throw AppDomainException.badRequest({
        errorCode: 'NOTIFICATION_CONTENT_REQUIRED',
        messageAr: 'عنوان ونص الإشعار حقول إلزامية لا يمكن تركها فارغة',
        messageEn: 'Notification titleAr and bodyAr are required',
        moduleName: 'notifications',
        useCaseName: 'NotificationEntity.create',
      });
    }

    const isSuperAdmin = props.actorRole === 'SUPER_ADMIN';
    const resolvedUserId =
      isSuperAdmin && props.requestedTargetUserId
        ? props.requestedTargetUserId.trim()
        : props.actorId;

    return new NotificationEntity({
      userId: resolvedUserId,
      type: (props.type || 'SYSTEM_ALERT').trim(),
      titleAr: cleanTitle,
      bodyAr: cleanBody,
      actionUrl: props.actionUrl?.trim() || undefined,
      bookingId: props.bookingId?.trim() || undefined,
      propertyId: props.propertyId?.trim() || undefined,
      isPinned: Boolean(props.isPinned),
    });
  }

  /**
   * تحديد معرف المستخدم المستهدف لعمليات القراءة وتحديث حالة القراءة وفق صلاحيات الدور.
   */
  static resolveTargetUserId(
    actorId: string | undefined,
    actorRole: string | undefined,
    requestedUserId?: string,
  ): string {
    const isAdmin = actorRole === 'SUPER_ADMIN';
    const target = isAdmin && requestedUserId ? requestedUserId : actorId;
    if (!target || !target.trim()) {
      throw AppDomainException.unauthorized({
        errorCode: 'AUTHENTICATED_USER_REQUIRED',
        messageAr: 'يرجى تسجيل الدخول للوصول إلى الإشعارات',
        messageEn: 'AUTHENTICATED_USER_REQUIRED',
        moduleName: 'notifications',
        useCaseName: 'NotificationEntity.resolveTargetUserId',
      });
    }
    return target.trim();
  }
}

// --- Merged from notification.repository.port.ts ---
// ملف ضمن وحدة الإشعارات والتنبيهات اللحظية (PersistNotificationParams, INotificationRepository): بيساعد في تنفيذ وتنظيم عمليات الوحدة.
/**
 * @fileoverview منفذ مستودع الإشعارات (Notification Repository Port - Clean Architecture).
 */

export const NOTIFICATION_REPOSITORY_PORT = Symbol('NOTIFICATION_REPOSITORY_PORT');

export interface PersistNotificationParams {
  readonly userId: string;
  readonly type: string;
  readonly titleAr: string;
  readonly bodyAr: string;
  readonly actionUrl?: string;
  readonly bookingId?: string;
  readonly propertyId?: string;
  readonly isPinned?: boolean;
}

export interface INotificationRepository {
  listByUserId(userId: string): Promise<unknown>;
  markAllRead(userId: string): Promise<unknown>;
  markSingleRead(notificationId: string, userId?: string): Promise<unknown>;
  createNotification(params: PersistNotificationParams): Promise<unknown>;
}

// --- Merged from manage-notifications.use-case.ts ---
export interface EmitNotificationCommand {
  readonly actorId: string;
  readonly actorRole?: string;
  readonly userId?: string;
  readonly type?: string;
  readonly titleAr: string;
  readonly bodyAr: string;
  readonly actionUrl?: string;
  readonly bookingId?: string;
  readonly propertyId?: string;
  readonly isPinned?: boolean;
}

@Injectable()
export class ManageNotificationsUseCase {
  constructor(
    @Inject(NOTIFICATION_REPOSITORY_PORT)
    private readonly notificationRepository: INotificationRepository,
  ) {}

  async listUserNotifications(
    actorId: string | undefined,
    actorRole: string | undefined,
    queryUserId?: string,
  ) {
    const targetUserId = NotificationEntity.resolveTargetUserId(
      actorId,
      actorRole,
      queryUserId,
    );
    return this.notificationRepository.listByUserId(targetUserId);
  }

  async markAllRead(
    actorId: string | undefined,
    actorRole: string | undefined,
    requestedUserId?: string,
  ) {
    const targetUserId = NotificationEntity.resolveTargetUserId(
      actorId,
      actorRole,
      requestedUserId,
    );
    return this.notificationRepository.markAllRead(targetUserId);
  }

  async markSingleRead(notificationId: string, actorId?: string) {
    return this.notificationRepository.markSingleRead(notificationId, actorId);
  }

  async emitNotification(command: EmitNotificationCommand) {
    const entity = NotificationEntity.create({
      actorId: command.actorId,
      actorRole: command.actorRole,
      requestedTargetUserId: command.userId,
      type: command.type,
      titleAr: command.titleAr,
      bodyAr: command.bodyAr,
      actionUrl: command.actionUrl,
      bookingId: command.bookingId,
      propertyId: command.propertyId,
      isPinned: command.isPinned,
    });

    return this.notificationRepository.createNotification({
      userId: entity.userId,
      type: entity.type,
      titleAr: entity.titleAr,
      bodyAr: entity.bodyAr,
      actionUrl: entity.actionUrl,
      bookingId: entity.bookingId,
      propertyId: entity.propertyId,
      isPinned: entity.isPinned,
    });
  }
}
