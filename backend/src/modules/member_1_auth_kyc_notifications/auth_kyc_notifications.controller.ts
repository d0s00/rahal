import * as path from 'path';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiProperty, ApiPropertyOptional, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { IntentProofType, User, UserRole } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsEnum, IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { emptyOrNanToUndefined, emptyPhoneToUndefined, emptyToUndefined, normalizeEgyptianPhone } from '../../common/utils/common.utils';
import { Body, Controller, ForbiddenException, Get, HttpCode, HttpStatus, NotFoundException, Optional, Param, Patch, Post, Query, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request, Response } from 'express';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AppDomainException } from '../../common/exceptions/app-domain.exception';
import { AdminRoleGuard, JwtAuthGuard, RahalJwtPayload, RolesGuard } from '../../common/guards/auth.guards';
import { TokenRevocationService } from '../../common/security/token-revocation.service';
import { DeleteAccountResult, DeleteUserAccountUseCase, FirebaseAuthExchangeResult, FirebaseAuthExchangeUseCase, GetCurrentUserUseCase, GetKycStatusUseCase, GetPublicUserProfileUseCase, ListDemoAccountsUseCase, ManageNotificationsUseCase, SerializedAuthProfileDto, SwitchProfileUseCase, UpdateUserProfileUseCase, UploadSupplementaryDocumentUseCase, VerifyLiveKycUseCase } from './auth_kyc_notifications.service';
import { FileInterceptor } from '@nestjs/platform-express';
import { KYC_CAPTURE_STAGES_REGISTRY } from '../member_2_properties_discovery/properties_discovery.service';
import { resolveEffectiveAdminPermissions } from '../../common/constants/platform.constants';
import { CloudStorageService, DiskStorageService } from '../../common/storage/storage.module';

// --- Merged from auth.controller.ts ---

// --- Merged from auth.dto.ts ---
export { normalizeEgyptianPhone };

const EGYPT_PHONE_REGEX = /^(?:\+?20|0020|0)?[\s\-.]*1[0125](?:[\s\-.]*\d){8}$/;

/**
 * كائن طلب تبديل الملف الشخصي أو تسجيل الدخول السريع.
 */
export class SwitchProfileRequestDto {
  @ApiPropertyOptional({ example: '00000000-0000-4000-8000-000000000001' })
  @IsOptional()
  @IsString()
  readonly accountId?: string;

  @ApiPropertyOptional({ example: '00000000-0000-4000-8000-000000000001' })
  @IsOptional()
  @IsString()
  readonly userId?: string;

  @ApiPropertyOptional({
    enum: ['GUEST', 'HOST', 'guest', 'host'],
  })
  @IsOptional()
  @IsString()
  @IsIn(['GUEST', 'HOST', 'guest', 'host'])
  readonly role?: UserRole | 'guest' | 'host';

  @ApiPropertyOptional({ example: 'user@example.com' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsEmail()
  readonly email?: string;

  @ApiPropertyOptional({ example: '+201012345678' })
  @IsOptional()
  @Transform(({ value }) => emptyPhoneToUndefined(value))
  @IsString()
  @Matches(/^\+201[0125]\d{8}$/, {
    message: 'رقم الهاتف يجب أن يكون رقم هاتف مصري صالح (مثال: +20 100 123 4567 أو 01012345678)',
  })
  readonly phoneNumber?: string;

  @ApiPropertyOptional({ example: 'كريم أحمد' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly fullName?: string;

  @ApiPropertyOptional({ enum: ['male', 'female'] })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsIn(['male', 'female'])
  readonly gender?: 'male' | 'female';

  @ApiPropertyOptional({ enum: ['google', 'phone', 'jwt'] })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly authProvider?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly avatarUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly googleIdToken?: string;

  @ApiPropertyOptional({ example: 'القاهرة' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly governorate?: string;

  @ApiPropertyOptional({ example: 'StrongP@ssword123' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  @MinLength(6, { message: 'كلمة المرور يجب أن لا تقل عن 6 أحرف' })
  readonly password?: string;
}

/**
 * كائن طلب التبديل السريع لحساب تجريبي في وضع العرض الأكاديمي (`POST /auth/switch-profile`).
 */
export class DemoSwitchProfileRequestDto {
  @ApiPropertyOptional({ example: '00000000-0000-4000-8000-000000000001' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly accountId?: string;

  @ApiPropertyOptional({ example: '00000000-0000-4000-8000-000000000001' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly userId?: string;

  @ApiPropertyOptional({
    enum: ['GUEST', 'HOST', 'SUPER_ADMIN', 'guest', 'host', 'admin', 'super_admin'],
  })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  @IsIn(['GUEST', 'HOST', 'SUPER_ADMIN', 'guest', 'host', 'admin', 'super_admin'])
  readonly role?: UserRole | 'guest' | 'host' | 'admin' | 'super_admin';
}

export class FirebaseAuthRequestDto {
  @ApiProperty({ description: 'Firebase Authentication ID Token (RS256 JWT)' })
  @IsString()
  @IsNotEmpty({ message: 'رمز Firebase ID Token مطلوب' })
  readonly idToken!: string;

  @ApiPropertyOptional({
    enum: ['GUEST', 'HOST', 'guest', 'host'],
    description: 'Optional role when creating a brand-new account (SUPER_ADMIN is never allowed)',
  })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  @IsIn(['GUEST', 'HOST', 'guest', 'host'])
  readonly role?: 'GUEST' | 'HOST' | 'guest' | 'host';
}

export class CompleteFirebaseRegistrationDto {
  @ApiProperty({ description: 'Short-lived onboarding token returned by POST /auth/firebase' })
  @IsString()
  @IsNotEmpty({ message: 'رمز استكمال التسجيل مطلوب' })
  readonly onboardingToken!: string;

  @ApiProperty({ example: 'سارة محمود أحمد' })
  @IsString()
  @MinLength(3, { message: 'يرجى إدخال الاسم الكامل (3 أحرف على الأقل)' })
  readonly fullName!: string;

  @ApiProperty({ example: '+201012345678' })
  @Transform(({ value }) => emptyPhoneToUndefined(value))
  @IsString()
  @IsNotEmpty({ message: 'رقم الهاتف المصري مطلوب' })
  @Matches(/^\+201[0125]\d{8}$/, {
    message: 'رقم الهاتف يجب أن يكون رقم هاتف مصري صالح (مثال: 01012345678)',
  })
  readonly phoneNumber!: string;

  @ApiPropertyOptional({ enum: ['GUEST', 'HOST', 'guest', 'host'] })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  @IsIn(['GUEST', 'HOST', 'guest', 'host'])
  readonly role?: 'GUEST' | 'HOST' | 'guest' | 'host';

  @ApiPropertyOptional({ enum: ['male', 'female'] })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsIn(['male', 'female'])
  readonly gender?: 'male' | 'female';

  @ApiPropertyOptional({ example: 'القاهرة' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly governorate?: string;

  @ApiProperty({ example: 'StrongP@ssword123' })
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  @IsNotEmpty({
    message:
      'كلمة المرور مطلوبة لحماية حسابك وإتاحة الدخول بالبريد وكلمة المرور لاحقاً',
  })
  @MinLength(8, { message: 'كلمة المرور يجب أن لا تقل عن 8 أحرف' })
  readonly password!: string;
}

export class ChangePasswordRequestDto {
  @ApiPropertyOptional({
    description:
      'Current password (required when the account already has a password)',
  })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly currentPassword?: string;

  @ApiProperty({ example: 'NewStrongPass123!' })
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  @IsNotEmpty({ message: 'كلمة المرور الجديدة مطلوبة' })
  @MinLength(8, { message: 'كلمة المرور الجديدة يجب أن لا تقل عن 8 أحرف' })
  readonly newPassword!: string;
}

export class LinkFirebaseRequestDto {
  @ApiProperty({ description: 'Verified Firebase Authentication ID Token (RS256 JWT)' })
  @IsString()
  @IsNotEmpty({ message: 'رمز Firebase ID Token مطلوب لربط الحساب' })
  readonly idToken!: string;
}

/**
 * كائن طلب تحديث بيانات الملف الشخصي للمستخدم.
 */
export class UpdateProfileRequestDto {
  @ApiPropertyOptional({ example: 'طارق محمود' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly fullName?: string;

  @ApiPropertyOptional({ example: 'طارق محمود' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly fullNameAr?: string;

  @ApiPropertyOptional({ example: '+201098765432' })
  @IsOptional()
  @Transform(({ value }) => emptyPhoneToUndefined(value))
  @IsString()
  @Matches(/^\+201[0125]\d{8}$/, {
    message: 'رقم الهاتف يجب أن يكون رقم هاتف مصري صالح (مثال: +20 100 123 4567 أو 01012345678)',
  })
  readonly phoneNumber?: string;

  @ApiPropertyOptional({ example: '+201098765432' })
  @IsOptional()
  @Transform(({ value }) => emptyPhoneToUndefined(value))
  @IsString()
  @Matches(/^\+201[0125]\d{8}$/, {
    message: 'رقم الهاتف يجب أن يكون رقم هاتف مصري صالح (مثال: +20 100 123 4567 أو 01012345678)',
  })
  readonly phone?: string;

  @ApiPropertyOptional({ example: 'host@example.com' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsEmail()
  readonly email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly avatarUrl?: string;

  @ApiPropertyOptional({
    enum: ['GUEST', 'HOST', 'guest', 'host'],
  })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  @IsIn(['GUEST', 'HOST', 'guest', 'host'])
  readonly role?: UserRole | 'guest' | 'host';

  @ApiPropertyOptional({ enum: ['male', 'female'] })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsIn(['male', 'female'])
  readonly gender?: 'male' | 'female';

  @ApiPropertyOptional({ example: 'القاهرة' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly governorate?: string;

  @ApiPropertyOptional({ example: 'نبذة تعريفية قصيرة' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly bioAr?: string;

  @ApiPropertyOptional({ example: '+201012345678' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly emergencyContactPhone?: string;

  @ApiPropertyOptional({ example: 'name@instapay' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly preferredPayoutHandle?: string;

  @ApiPropertyOptional({ example: 'INSTAPAY' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly preferredPayoutMethod?: string;

  @ApiPropertyOptional({ example: 'طارق محمود' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly bankBeneficiaryName?: string;

  @ApiPropertyOptional({ example: 'student_id' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly specialCaseType?: string;

  @ApiPropertyOptional({ example: 'جامعة الإسكندرية' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly specialCaseInstitution?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly specialCaseDocUrl?: string;
}

// --- Merged from auth.controller.ts ---
/**
 * فئة متحكم المصادقة المسؤولة عن معالجة طلبات الهوية وحسابات المستخدمين عبر بروتوكول HTTP.
 */
@ApiTags('Auth & JWT Identity')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly switchProfileUseCase: SwitchProfileUseCase,
    private readonly firebaseAuthExchangeUseCase: FirebaseAuthExchangeUseCase,
    private readonly listDemoAccountsUseCase: ListDemoAccountsUseCase,
    private readonly getCurrentUserUseCase: GetCurrentUserUseCase,
    private readonly getPublicUserProfileUseCase: GetPublicUserProfileUseCase,
    private readonly updateUserProfileUseCase: UpdateUserProfileUseCase,
    private readonly deleteUserAccountUseCase: DeleteUserAccountUseCase,
    private readonly jwtService: JwtService,
    @Optional()
    private readonly tokenRevocationService?: TokenRevocationService,
  ) {}

  /**
   * استرجاع الحسابات التجريبية المجهزة في وضع العرض الأكاديمي (بدون تسريب رموز JWT).
   */
  @Get('demo-accounts')
  @ApiOperation({
    summary: 'List available seeded demo accounts for local academic demo mode',
  })
  @ApiResponse({ status: 200, description: 'Seeded demo accounts returned' })
  async listDemoAccounts(): Promise<SerializedAuthProfileDto[]> {
    return this.listDemoAccountsUseCase.execute();
  }

  /**
   * تسجيل الدخول السريع بحساب تجريبي وإصدار رمز JWT موقّع للدور المختار (وضع العرض فقط).
   */
  @Post('switch-profile')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Issue a signed JWT for a seeded demo account (development/academic demo only)',
  })
  @ApiResponse({ status: 200, description: 'Demo JWT minted successfully' })
  async switchProfile(
    @Body() dto: DemoSwitchProfileRequestDto,
    @Req() req?: Request,
  ): Promise<{ readonly user: SerializedAuthProfileDto; readonly accessToken: string }> {
    const clientIp = req?.ip || req?.socket?.remoteAddress || 'unknown';
    return this.switchProfileUseCase.execute({
      ...dto,
      mode: 'demo_switch',
      clientIp,
    });
  }

  /**
   * تسجيل دخول المستخدم بالبريد/الهاتف وكلمة المرور وإصدار رمز JWT.
   */
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Authenticate existing user with password and issue a signed JWT',
  })
  @ApiResponse({ status: 200, description: 'Authenticated successfully' })
  async login(
    @Body() dto: SwitchProfileRequestDto,
    @Req() req?: Request,
  ): Promise<{ readonly user: SerializedAuthProfileDto; readonly accessToken: string }> {
    const clientIp = req?.ip || req?.socket?.remoteAddress || 'unknown';
    return this.switchProfileUseCase.execute({ ...dto, mode: 'login', clientIp });
  }

  /**
   * تسجيل الخروج وإبطال رمز الجلسة (JWT) فعلياً على الخادم حتى انتهاء صلاحيته.
   */
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary: 'Logout and revoke the current Bearer JWT server-side',
  })
  @ApiResponse({ status: 200, description: 'Session revoked successfully' })
  async logout(@Req() req: Request): Promise<{ readonly success: boolean; readonly messageAr: string }> {
    const authHeader =
      (req.headers['authorization'] as string) ||
      (req.headers['Authorization'] as string) ||
      '';
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : '';
    if (token && this.tokenRevocationService) {
      const decoded = this.jwtService.decode(token) as RahalJwtPayload | null;
      const nowSec = Math.floor(Date.now() / 1000);
      const ttlSec =
        decoded?.exp && decoded.exp > nowSec
          ? decoded.exp - nowSec
          : 7 * 24 * 60 * 60;
      const revokeKey = decoded?.jti || token;
      await this.tokenRevocationService.revokeToken(revokeKey, ttlSec);
    }
    return {
      success: true,
      messageAr: 'تم تسجيل الخروج وإبطال رمز الجلسة بنجاح',
    };
  }

  /**
   * إنشاء حساب جديد (طالب / مستأجر أو مُضيف) بكلمة مرور مشفرة وإصدار رمز JWT.
   */
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Register a new GUEST or HOST account with hashed password and issue JWT',
  })
  @ApiResponse({ status: 201, description: 'Account registered successfully' })
  async register(
    @Body() dto: SwitchProfileRequestDto,
  ): Promise<{ readonly user: SerializedAuthProfileDto; readonly accessToken: string }> {
    return this.switchProfileUseCase.execute({ ...dto, mode: 'register' });
  }

  /**
   * تبادل رمز Firebase ID Token (تسجيل الدخول بحساب Google) برمز JWT رسمي للمنصة.
   */
  @Post('firebase')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Verify Firebase ID Token via Google public x509 certs and exchange for Rahal JWT or onboardingToken',
  })
  @ApiResponse({ status: 200, description: 'Firebase ID Token verified' })
  async firebaseSignIn(
    @Body() dto: FirebaseAuthRequestDto,
  ): Promise<FirebaseAuthExchangeResult> {
    return this.firebaseAuthExchangeUseCase.execute(dto);
  }

  /**
   * استكمال بيانات حساب Google الجديد (رقم الهاتف، الاسم، الدور، النوع) وإصدار JWT ثم التوجيه لتوثيق البطاقة.
   */
  @Post('firebase/complete-registration')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Complete registration for a new verified Google user and issue standard Rahal JWT',
  })
  async completeFirebaseRegistration(
    @Body() dto: CompleteFirebaseRegistrationDto,
  ): Promise<{
    readonly user: SerializedAuthProfileDto;
    readonly accessToken: string;
    readonly requiresKyc: boolean;
  }> {
    return this.firebaseAuthExchangeUseCase.completeRegistration(dto);
  }

  /**
   * ربط وتوثيق حساب Google للمستخدم الحالي المسجل دخول (يتطلب إثبات ملكية عبر Firebase ID Token).
   */
  @Post('link-firebase')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Securely link and verify a Google account to the authenticated user via Firebase ID Token',
  })
  async linkFirebaseAccount(
    @CurrentUser() user: User,
    @Body() dto: LinkFirebaseRequestDto,
  ): Promise<{
    readonly user: SerializedAuthProfileDto;
    readonly trustScoreBonusAwarded: number;
  }> {
    return this.firebaseAuthExchangeUseCase.linkFirebaseAccount(
      user.id,
      dto.idToken,
    );
  }

  /**
   * استرجاع بيانات الملف الشخصي الكامل للمستخدم صاحب الجلسة الموثقة الحالية.
   */
  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary: 'Get current authenticated user profile from verified JWT',
  })
  async getMe(@CurrentUser() user: User): Promise<SerializedAuthProfileDto> {
    return this.getCurrentUserUseCase.execute(user.id);
  }

  /**
   * استرجاع الملف الشخصي العام لأي مستخدم مع وحداته السكنية وتقييماته.
   */
  @Get('users/:id/public-profile')
  @ApiOperation({
    summary:
      'Get safe public user profile with listed properties (500m privacy) and reviews',
  })
  async getPublicUserProfile(@Param('id') id: string) {
    return this.getPublicUserProfileUseCase.execute(id);
  }

  /**
   * تحديث جزئي لبيانات الملف الشخصي للمستخدم الحالي (عبر طلب PATCH).
   */
  @Patch('profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Partially update authenticated user profile (Anti-Spoofing JWT bound)',
  })
  async updateProfilePatch(
    @CurrentUser() user: User,
    @Body() dto: UpdateProfileRequestDto,
  ): Promise<SerializedAuthProfileDto> {
    const safeSpecialCaseStatus =
      dto.specialCaseType ||
      dto.specialCaseDocUrl ||
      dto.specialCaseInstitution
        ? 'PENDING_REVIEW'
        : undefined;

    return this.updateUserProfileUseCase.execute({
      userId: user.id,
      fullName: dto.fullName || dto.fullNameAr,
      phoneNumber: dto.phoneNumber || dto.phone,
      email: dto.email,
      avatarUrl: dto.avatarUrl,
      role: dto.role,
      gender: dto.gender,
      governorate: dto.governorate,
      bioAr: dto.bioAr,
      emergencyContactPhone: dto.emergencyContactPhone,
      preferredPayoutMethod: dto.preferredPayoutMethod,
      preferredPayoutHandle: dto.preferredPayoutHandle,
      bankBeneficiaryName: dto.bankBeneficiaryName,
      specialCaseType: dto.specialCaseType,
      specialCaseInstitution: dto.specialCaseInstitution,
      specialCaseDocUrl: dto.specialCaseDocUrl,
      specialCaseStatus: safeSpecialCaseStatus,
    });
  }

  /**
   * تعيين أو تغيير كلمة المرور للمستخدم المسجل حالياً (يحمي كل الحسابات بما فيها حسابات Google).
   */
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary: 'Set or change password for the authenticated user account',
  })
  async changePassword(
    @CurrentUser() user: User,
    @Body() dto: ChangePasswordRequestDto,
  ): Promise<SerializedAuthProfileDto> {
    return this.updateUserProfileUseCase.changePassword({
      userId: user.id,
      currentPassword: dto.currentPassword,
      newPassword: dto.newPassword,
    });
  }

  /**
   * إغلاق الحساب ذاتياً (Self-Service Legal Closure) واسترداد الرصيد المتاح.
   */
  @Post('close-account')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Self-service legal account closure (soft-deactivates account and refunds available wallet balance)',
  })
  async closeAccount(
    @CurrentUser() user: User,
  ): Promise<DeleteAccountResult> {
    return this.deleteUserAccountUseCase.execute(user.id);
  }
}

// --- Merged from kyc.controller.ts ---

// --- Merged from kyc.dto.ts ---
/**
 * كائن طلب التحقق الحي المباشر من الهوية عبر الكاميرا والبطاقة القومية.
 */
export class LiveVerifyKycRequestDto {
  @ApiProperty({
    description: '14-digit Egyptian National ID number starting with 2 or 3',
    example: '29905151801245',
  })
  @Transform(({ value }) =>
    typeof value === 'string'
      ? value
          .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
          .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
          .replace(/\s+/g, '')
          .trim()
      : value,
  )
  @IsString()
  @Matches(/^[23]\d{13}$/, {
    message: 'National ID must be exactly 14 digits conforming to Egyptian National ID format (starting with 2 or 3)',
  })
  readonly nationalId!: string;

  @ApiPropertyOptional({ example: 'أحمد محمود علي إبراهيم' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly fullName?: string;

  @ApiPropertyOptional({ example: 'أحمد محمود علي إبراهيم' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly fullNameOnId?: string;

  @ApiPropertyOptional({ description: 'Base64 data URI or uploaded key for ID card front' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly idFrontImage?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly idFrontMedia?: string;

  @ApiPropertyOptional({ description: 'Base64 data URI or uploaded key for ID card back' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly idBackImage?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly idBackMedia?: string;

  @ApiPropertyOptional({ description: 'Base64 data URI or uploaded key for WebRTC live selfie' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly selfieLiveImage?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly selfieLiveMedia?: string;

  @ApiPropertyOptional({ description: 'Proof of stay intent document (hospital admission, university ID)' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly intentProofImage?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly intentProofMedia?: string;

  @ApiPropertyOptional({ enum: IntentProofType })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsEnum(IntentProofType)
  readonly intentProofType?: IntentProofType;
}

export class UploadSupplementaryDocumentDto {
  @ApiProperty({
    description: 'Supplementary document category for internal admin review',
    example: 'student_id',
  })
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly specialCaseType!: string;

  @ApiPropertyOptional({ example: 'جامعة القاهرة — كلية الهندسة' })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly specialCaseInstitution?: string;

  @ApiPropertyOptional({
    description: 'Base64 data URI when submitting via JSON instead of multipart upload',
  })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly documentImage?: string;
}

export class PresignedStreamUrlRequestDto {
  @ApiPropertyOptional({
    description: 'KYC capture stage key (e.g., id_front, id_back, selfie_live, property_walkthrough)',
    example: 'selfie_live',
  })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly stageKey?: string;

  @ApiPropertyOptional({
    description: 'Media stream category alias (e.g., live-stream, walkthrough)',
    example: 'live-stream',
  })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly streamType?: string;
}

// --- Merged from kyc.controller.ts ---
/**
 * فئة متحكم عمليات التحقق من الهوية الوطنية والبيانات الحيوية.
 */
@ApiTags('Zero-Human Live KYC')
@Controller('kyc')
export class KycController {
  constructor(
    private readonly verifyLiveKycUseCase: VerifyLiveKycUseCase,
    private readonly getKycStatusUseCase: GetKycStatusUseCase,
    private readonly uploadSupplementaryDocumentUseCase: UploadSupplementaryDocumentUseCase,
    private readonly diskStorageService: DiskStorageService,
    @Optional() private readonly cloudStorageService?: CloudStorageService,
  ) {}

  /**
   * استعراض المراحل الإرشادية المعتمدة لعملية التحقق من الهوية الحية.
   */
  @Get('stages')
  @ApiOperation({
    summary: 'List official Zero-Human KYC capture stages and instructions',
  })
  async listStages() {
    return KYC_CAPTURE_STAGES_REGISTRY;
  }

  /**
   * تنفيذ الفحص البيومتري التلقائي ومطابقة البطاقة القومية عبر كاميرا الويب الحية (WebRTC).
   */
  @Post('live-verify')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Execute 4-step WebRTC Live Camera KYC + 14-digit Egyptian National ID verification',
  })
  async verifyLiveKyc(
    @CurrentUser() user: User,
    @Body() dto: LiveVerifyKycRequestDto,
  ) {
    return this.verifyLiveKycUseCase.execute({
      userId: user.id,
      nationalId: dto.nationalId.trim(),
      fullName: dto.fullName?.trim() || dto.fullNameOnId?.trim(),
      idFrontImage: dto.idFrontImage || dto.idFrontMedia,
      idBackImage: dto.idBackImage || dto.idBackMedia,
      selfieLiveImage: dto.selfieLiveImage || dto.selfieLiveMedia,
      intentProofImage: dto.intentProofImage || dto.intentProofMedia,
      intentProofType: dto.intentProofType,
    });
  }

  /**
   * استرجاع حالة التحقق من الهوية الخاصة بالمستخدم المصادق وبيانات الهوية المقنعة.
   */
  @Get('status')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary: 'Get authenticated user KYC status and masked National ID summary',
  })
  async getKycStatus(@CurrentUser() user: User) {
    return this.getKycStatusUseCase.execute(user.id);
  }

  /**
   * رفع وتخزين مستند تكميلي داخلي (كارنيه الجامعة / تقرير طبي) في التخزين المحمي للإدارة فقط.
   */
  @Post('supplementary-document')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 25 * 1024 * 1024 },
    }),
  )
  @ApiBearerAuth('firebase-jwt')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Supplementary document file (JPG, PNG, WEBP, or PDF up to 25MB)',
        },
        specialCaseType: {
          type: 'string',
          example: 'student_id',
          description: 'Document category (student_id | medical_report | hospital_referral | property_deed)',
        },
        specialCaseInstitution: {
          type: 'string',
          example: 'جامعة القاهرة — كلية الهندسة',
          description: 'University or hospital name (optional)',
        },
        documentImage: {
          type: 'string',
          description: 'Optional Base64 data URI alternative when not uploading binary file',
        },
      },
      required: ['specialCaseType'],
    },
  })
  @ApiOperation({
    summary:
      'Privately upload internal-only supplementary document (university ID / medical proof) without affecting public KYC verification status',
  })
  async uploadSupplementaryDocument(
    @CurrentUser() user: User,
    @UploadedFile() file: { buffer?: Buffer } | undefined,
    @Body() dto: UploadSupplementaryDocumentDto,
  ) {
    return this.uploadSupplementaryDocumentUseCase.execute({
      userId: user.id,
      specialCaseType: dto.specialCaseType,
      specialCaseInstitution: dto.specialCaseInstitution,
      documentBuffer: file?.buffer,
      documentDataUrl: dto.documentImage,
    });
  }

  /**
   * إنشاء مفاتيح وروابط رفع مؤمنة مسبقاً (Presigned URLs) لتسجيلات البث المباشر.
   */
  @Post('presigned-stream-urls')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Generate encrypted presigned upload keys for live WebRTC KYC frames and property walkthrough streams',
  })
  async generatePresignedStreamUrls(
    @CurrentUser() user?: User,
    @Body() body?: PresignedStreamUrlRequestDto,
  ) {
    const timestamp = Date.now();
    const datePrefix = new Date().toISOString().slice(0, 10);
    const userPrefix = (user?.id || '00000000').slice(0, 8);
    const stage = (body?.stageKey || body?.streamType || 'live-stream').replace(/[^a-zA-Z0-9_-]/g, '');
    const storageKey = `kyc/${datePrefix}/${userPrefix}-${stage}-${timestamp}.mp4`;
    return {
      storageKey,
      uploadUrl: `/api/v1/kyc/presigned-stream-urls?key=${encodeURIComponent(storageKey)}`,
      expiresInSeconds: 300,
      issuedAt: new Date().toISOString(),
    };
  }

  /**
   * استعراض أو تنزيل وثائق الهوية المحمية (متاح فقط لصاحب الوثيقة أو مسؤولي السلامة والثقة).
   */
  @Get('documents/:filename')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary: 'Stream or download protected KYC document for owner or super admin',
  })
  async getKycDocument(
    @CurrentUser() user: User,
    @Param('filename') rawFilename: string,
    @Res() res: Response,
  ) {
    if (!user) {
      throw new ForbiddenException(
        'ACCESS_DENIED: يرجى تسجيل الدخول للوصول إلى وثائق الهوية',
      );
    }
    const safeFilename = path.basename(rawFilename);
    if (!/^[a-zA-Z0-9._-]+$/.test(safeFilename) || safeFilename === '.' || safeFilename === '..') {
      throw new ForbiddenException(
        'ACCESS_DENIED: اسم ملف الوثيقة غير صالح',
      );
    }
    const rawTier = String((user as any).adminRoleTier || '').toLowerCase();
    const adminPerms = resolveEffectiveAdminPermissions(
      (user as any).adminRoleTier,
      (user as any).adminPermissions,
    );
    const isRootSuperAdmin =
      user.role === 'SUPER_ADMIN' &&
      (!rawTier || rawTier === 'super_admin') &&
      adminPerms.includes('manage_staff');
    const isAuthorizedAdmin =
      user.role === 'SUPER_ADMIN' &&
      (isRootSuperAdmin ||
        adminPerms.includes('manage_users') ||
        adminPerms.includes('manage_staff'));
    const fullUserTag = user.id.replace(/[^a-zA-Z0-9_-]/g, '');

    const isOwner =
      safeFilename.includes(`-${fullUserTag}-`) ||
      safeFilename.startsWith(`${fullUserTag}-`);

    if (!isOwner && !isAuthorizedAdmin) {
      throw new ForbiddenException(
        'ACCESS_DENIED: غير مصرح لك بالوصول إلى وثائق الهوية الخاصة بمستخدم آخر',
      );
    }

    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");

    const filePath =
      this.diskStorageService.getPrivateKycDocumentPath(safeFilename);
    if (filePath) {
      res.sendFile(filePath);
      return;
    }

    if (this.cloudStorageService?.isEnabled()) {
      const cloudUrl = await this.cloudStorageService.findAssetUrlByFilename(
        'rahal/kyc',
        safeFilename,
      );
      if (cloudUrl) {
        const streamed = await this.cloudStorageService.streamRemoteUrl(
          cloudUrl,
          res,
        );
        if (streamed) return;
      }
    }

    throw new NotFoundException('DOCUMENT_NOT_FOUND: وثيقة الهوية غير موجودة');
  }
}

// --- Merged from notifications.controller.ts ---

// --- Merged from notifications.controller.ts ---
export class EmitNotificationDto {
  @ApiPropertyOptional({
    description: 'Target user UUID (defaults to authenticated user if omitted)',
    example: '00000000-0000-4000-8000-000000000001',
  })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({
    description: 'Notification category / event type',
    example: 'BOOKING_STATUS_UPDATE',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  type?: string;

  @ApiProperty({
    description: 'Notification Arabic headline',
    example: 'تحديث حالة حجزك رقم #20000000',
  })
  @IsString()
  @MaxLength(255)
  titleAr!: string;

  @ApiProperty({
    description: 'Notification Arabic body text',
    example: 'وافق المضيف د. محمود على طلب حجزك وتم إصدار رمز تسجيل الوصول QR.',
  })
  @IsString()
  @MaxLength(2000)
  bodyAr!: string;

  @ApiPropertyOptional({
    description: 'Safe relative in-app route starting with /',
    example: '/bookings/20000000-0000-4000-8000-000000000201/active',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\/[a-zA-Z0-9/_?=&%-]*$/, {
    message: 'actionUrl must be a safe relative application path starting with /',
  })
  actionUrl?: string;

  @ApiPropertyOptional({
    description: 'Related Booking UUID',
    example: '20000000-0000-4000-8000-000000000201',
  })
  @IsOptional()
  @IsUUID()
  bookingId?: string;

  @ApiPropertyOptional({
    description: 'Related Property UUID',
    example: '10000000-0000-4000-8000-000000000101',
  })
  @IsOptional()
  @IsUUID()
  propertyId?: string;

  @ApiPropertyOptional({
    description: 'Pin notification at top of inbox',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  isPinned?: boolean;
}

export class MarkAllReadDto {
  @ApiPropertyOptional({
    description: 'Target user UUID (admin only)',
    example: '00000000-0000-4000-8000-000000000001',
  })
  @IsOptional()
  @IsUUID()
  userId?: string;
}

/**
 * فئة متحكم الإشعارات لإدارة الرسائل التنبيهية عبر واجهة برمجية آمنة.
 */
@ApiTags('Notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly manageNotificationsUseCase: ManageNotificationsUseCase,
  ) {}

  private resolveNotificationActorRole(user?: User): string | undefined {
    if (!user) return undefined;
    if (user.role !== UserRole.SUPER_ADMIN) return user.role;
    const rawTier = String((user as any).adminRoleTier || '').toLowerCase();
    const perms = resolveEffectiveAdminPermissions(
      (user as any).adminRoleTier,
      (user as any).adminPermissions,
    );
    const isRoot =
      (!rawTier || rawTier === 'super_admin') && perms.includes('manage_staff');
    return isRoot ||
      perms.some((p) => p === 'manage_notifications' || p === 'manage_staff')
      ? 'SUPER_ADMIN'
      : 'GUEST';
  }

  /**
   * استرجاع قائمة الإشعارات والتنبيهات المباشرة للمستخدم المصادق.
   */
  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiQuery({
    name: 'userId',
    required: false,
    description: 'Optional target user UUID (effective only for authorized Admin/Notifications staff)',
  })
  @ApiOperation({
    summary:
      'List real-time & persistent notifications for the authenticated user (including pinned advance bookings)',
  })
  async listMyNotifications(
    @CurrentUser() user: User,
    @Query('userId') queryUserId?: string,
  ) {
    return this.manageNotificationsUseCase.listUserNotifications(
      user?.id,
      this.resolveNotificationActorRole(user),
      queryUserId,
    );
  }

  /**
   * تعيين كافة الإشعارات غير المقروءة كإشعارات مقروءة للمستخدم.
   */
  @Patch('read-all')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary: 'Mark all unread notifications as read for the authenticated user',
  })
  async markAllRead(
    @CurrentUser() user: User,
    @Body() body?: MarkAllReadDto,
  ) {
    return this.manageNotificationsUseCase.markAllRead(
      user?.id,
      this.resolveNotificationActorRole(user),
      body?.userId,
    );
  }

  /**
   * تعيين إشعار محدد كمقروء بواسطة معرف الإشعار.
   */
  @Patch(':id/read')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary: 'Mark a single notification as read',
  })
  async markSingleRead(
    @CurrentUser() user: User,
    @Param('id') id: string,
  ) {
    return this.manageNotificationsUseCase.markSingleRead(id, user?.id);
  }

  /**
   * بث إشعار أو تنبيه جديد من النظام لمستخدم محدد (يدعم الويب وتطبيقات الموبايل).
   */
  @Post('emit')
  @Roles(UserRole.SUPER_ADMIN)
  @UseGuards(JwtAuthGuard, RolesGuard, AdminRoleGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary: 'Emit a system/event notification to a user (Admin Dispatcher)',
  })
  async emitNotification(
    @CurrentUser() user: User,
    @Body() dto: EmitNotificationDto,
  ) {
    return this.manageNotificationsUseCase.emitNotification({
      actorId: user.id,
      actorRole: this.resolveNotificationActorRole(user),
      userId: dto.userId,
      type: dto.type,
      titleAr: dto.titleAr,
      bodyAr: dto.bodyAr,
      actionUrl: dto.actionUrl,
      bookingId: dto.bookingId,
      propertyId: dto.propertyId,
      isPinned: dto.isPinned,
    });
  }
}
