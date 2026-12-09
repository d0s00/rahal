import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiProperty, ApiPropertyOptional, ApiQuery, ApiTags } from '@nestjs/swagger';
import { DisputeResolutionType, User, UserRole } from '@prisma/client';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AdminRoleGuard, JwtAuthGuard, RolesGuard } from '../../common/guards/auth.guards';
import { GetPlatformKpisUseCase, ManagePlatformSettingsUseCase, ManageUserGovernanceUseCase } from './admin_governance.service';
import { Transform, Type } from 'class-transformer';
import { IsArray, IsBoolean, IsDateString, IsEmail, IsEnum, IsIn, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, Min, ValidateIf, ValidateNested } from 'class-validator';
import { resolveEffectiveAdminPermissions } from '../../common/constants/platform.constants';
import { AppDomainException } from '../../common/exceptions/app-domain.exception';

// --- Merged from admin.dto.ts ---
/**
 * كائن نقل البيانات لإنشاء أو ترقية حساب موظف إداري جديد
 */
export class CreateAdminStaffDto {
  @ApiPropertyOptional({
    description:
      'Optional UUID of an existing registered user to promote to Admin Staff',
    example: '00000000-0000-4000-8000-000000000002',
  })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ example: 'أحمد محمود' })
  @IsOptional()
  @IsString()
  fullName?: string;

  @ApiPropertyOptional({ example: 'أحمد محمود' })
  @IsOptional()
  @IsString()
  fullNameAr?: string;

  @ApiPropertyOptional({ example: 'staff.governance@rahal.eg' })
  @IsOptional()
  @IsEmail({}, { message: 'Invalid email address format' })
  email?: string;

  @ApiPropertyOptional({ example: '+201012345678' })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string'
      ? value
          .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
          .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
          .replace(/[\s().-]+/g, '')
      : value,
  )
  @Matches(/^(?:\+?20|0020|0)?1[0125]\d{8}$/, {
    message: 'Invalid Egyptian mobile number format (+2010/011/012/015...)',
  })
  phoneNumber?: string;

  @ApiPropertyOptional({ example: '+201012345678' })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string'
      ? value
          .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
          .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
          .replace(/[\s().-]+/g, '')
      : value,
  )
  @IsString()
  phone?: string;

  @ApiPropertyOptional({
    enum: [
      'super_admin',
      'finance_admin',
      'trust_safety_admin',
      'ops_moderator',
    ],
  })
  @IsOptional()
  @IsIn([
    'super_admin',
    'finance_admin',
    'trust_safety_admin',
    'ops_moderator',
    'SUPER_ADMIN',
    'FINANCE_ADMIN',
    'TRUST_SAFETY_ADMIN',
    'OPS_MODERATOR',
  ])
  adminRoleTier?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  adminTier?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['manage_users', 'manage_properties', 'manage_disputes'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  adminPermissions?: string[];

  @ApiPropertyOptional({ example: 'Promoted to handle trust and verification' })
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional({ example: 'StrongP@ssword123' })
  @IsOptional()
  @IsString()
  password?: string;
}

/**
 * كائن نقل البيانات لتحديث حوكمة وحالة المستخدم ونقاط ثقته
 */
export class UpdateUserGovernanceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isKycVerified?: boolean;

  @ApiPropertyOptional({ enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional({
    enum: [
      'super_admin',
      'finance_admin',
      'trust_safety_admin',
      'ops_moderator',
    ],
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  adminRoleTier?: string | null;

  @ApiPropertyOptional({
    enum: [
      'super_admin',
      'finance_admin',
      'trust_safety_admin',
      'ops_moderator',
    ],
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  adminTier?: string | null;

  @ApiPropertyOptional({
    type: [String],
    example: ['manage_users', 'manage_properties', 'manage_disputes'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  adminPermissions?: string[];

  @ApiPropertyOptional({ minimum: 1.0, maximum: 5.0, example: 4.85 })
  @IsOptional()
  @IsNumber()
  @Min(1.0, { message: 'Trust score cannot be lower than 1.00' })
  @Max(5.0, { message: 'Trust score cannot exceed 5.00' })
  trustScore?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'SUSPENDED', 'BANNED', 'closed_by_user'] })
  @IsOptional()
  @IsString()
  accountStatus?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  suspensionReason?: string;

  @ApiPropertyOptional({ enum: ['verified', 'pending', 'rejected'] })
  @IsOptional()
  @IsString()
  kycStatus?: 'verified' | 'pending' | 'rejected';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  kycRejectionReason?: string;

  @ApiPropertyOptional({ enum: ['PENDING_REVIEW', 'APPROVED', 'REJECTED'] })
  @IsOptional()
  @IsString()
  specialCaseStatus?: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
}

/**
 * كائن نقل البيانات لمراجعة واعتماد أو تعليق العقارات السكنية
 */
export class ModeratePropertyDto {
  @ApiPropertyOptional({ enum: ['approve', 'pause', 'reject'] })
  @IsOptional()
  @IsIn(['approve', 'pause', 'reject'])
  action?: 'approve' | 'pause' | 'reject';

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isApproved?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  moderationStatus?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  moderationNotes?: string;
}

function normalizeDisputeResolutionType(
  raw: unknown,
): DisputeResolutionType | string | undefined {
  if (raw === null || raw === undefined) return undefined;
  const cleaned = String(raw).trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (!cleaned) return undefined;
  if (
    cleaned === 'FULL_REFUND_TO_GUEST' ||
    cleaned === 'REFUND_TO_GUEST' ||
    cleaned === 'REJECTED_REFUND_GUEST'
  ) {
    return DisputeResolutionType.FULL_REFUND_TO_GUEST;
  }
  if (
    cleaned === 'RELEASE_TO_HOST' ||
    cleaned === 'PAY_HOST_DAMAGES' ||
    cleaned === 'APPROVED_HOST_AWARD'
  ) {
    return DisputeResolutionType.RELEASE_TO_HOST;
  }
  if (
    cleaned === 'SPLIT_50_50' ||
    cleaned === 'SPLIT_MEDIATION' ||
    cleaned === 'PARTIAL_SETTLEMENT'
  ) {
    return DisputeResolutionType.SPLIT_50_50;
  }
  return cleaned;
}

function normalizeDisputeResolutionAction(
  raw: unknown,
): 'refund_to_guest' | 'pay_host_damages' | 'split_mediation' | string | undefined {
  if (raw === null || raw === undefined) return undefined;
  const cleaned = String(raw).trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!cleaned) return undefined;
  if (
    cleaned === 'refund_to_guest' ||
    cleaned === 'full_refund_to_guest' ||
    cleaned === 'rejected_refund_guest'
  ) {
    return 'refund_to_guest';
  }
  if (
    cleaned === 'pay_host_damages' ||
    cleaned === 'release_to_host' ||
    cleaned === 'approved_host_award'
  ) {
    return 'pay_host_damages';
  }
  if (
    cleaned === 'split_mediation' ||
    cleaned === 'split_50_50' ||
    cleaned === 'partial_settlement'
  ) {
    return 'split_mediation';
  }
  return cleaned;
}

/**
 * كائن نقل البيانات لإصدار الحكم التحكيمي لفض النزاع وتسوية الأموال
 */
export class ResolveDisputeDto {
  @ApiPropertyOptional({ enum: DisputeResolutionType })
  @IsOptional()
  @Transform(({ value }) => normalizeDisputeResolutionType(value))
  @IsEnum(DisputeResolutionType)
  resolutionType?: DisputeResolutionType;

  @ApiPropertyOptional({
    enum: ['refund_to_guest', 'pay_host_damages', 'split_mediation'],
  })
  @IsOptional()
  @Transform(({ value }) => normalizeDisputeResolutionAction(value))
  @IsIn(['refund_to_guest', 'pay_host_damages', 'split_mediation'])
  resolutionAction?: 'refund_to_guest' | 'pay_host_damages' | 'split_mediation';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  adminNotes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  resolutionNotes?: string;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0, { message: 'Award amount cannot be negative' })
  hostAwardAmountEgp?: number;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0, { message: 'Refund amount cannot be negative' })
  guestRefundAmountEgp?: number;
}

/**
 * كائن نقل البيانات لاعتماد أو رفض طلب سحب مستحقات المضيف
 */
export class DecidePayoutDto {
  @ApiPropertyOptional({ enum: ['APPROVE', 'REJECT', 'approve', 'reject'] })
  @IsOptional()
  @IsIn(['APPROVE', 'REJECT', 'approve', 'reject'])
  decision?: 'APPROVE' | 'REJECT' | 'approve' | 'reject';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  adminNotes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  rejectionReason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  transactionRef?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  receiptUrl?: string;
}

/**
 * كائن نقل البيانات للفصل في مطالبة التأمين المالي المحتجز
 */
export class ResolveDepositClaimDto {
  @ApiPropertyOptional({
    enum: [
      'APPROVED_HOST_AWARD',
      'PARTIAL_SETTLEMENT',
      'REJECTED_REFUND_GUEST',
    ],
  })
  @IsOptional()
  @IsIn([
    'APPROVED_HOST_AWARD',
    'PARTIAL_SETTLEMENT',
    'REJECTED_REFUND_GUEST',
  ])
  decision?:
    | 'APPROVED_HOST_AWARD'
    | 'PARTIAL_SETTLEMENT'
    | 'REJECTED_REFUND_GUEST';

  @ApiPropertyOptional({
    enum: [
      'APPROVED_HOST_AWARD',
      'PARTIAL_SETTLEMENT',
      'REJECTED_REFUND_GUEST',
    ],
  })
  @IsOptional()
  @IsIn([
    'APPROVED_HOST_AWARD',
    'PARTIAL_SETTLEMENT',
    'REJECTED_REFUND_GUEST',
  ])
  resolution?:
    | 'APPROVED_HOST_AWARD'
    | 'PARTIAL_SETTLEMENT'
    | 'REJECTED_REFUND_GUEST';

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  resolvedAmountEgp?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  awardedAmountEgp?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  approvedHostAmountEgp?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  refundedGuestAmountEgp?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  adminNotes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  resolutionNotes?: string;
}

/**
 * كائن نقل البيانات لتحديث السياسات والإعدادات المالية والتعاقدية للمنصة
 */
export class UpdateFinancialConfigDto {
  @ApiPropertyOptional({ enum: ['PERCENTAGE', 'FIXED', 'FIXED_PER_NIGHT', 'DAILY_FIXED'] })
  @IsOptional()
  @IsIn(['PERCENTAGE', 'FIXED', 'FIXED_PER_NIGHT', 'DAILY_FIXED'])
  commissionType?: 'PERCENTAGE' | 'FIXED' | 'FIXED_PER_NIGHT' | 'DAILY_FIXED';

  @ApiPropertyOptional({ example: 8.0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  commissionValue?: number;

  @ApiPropertyOptional({ enum: ['HOST_DEFINED', 'FIXED_GLOBAL', 'PERCENTAGE_OF_RENT'] })
  @IsOptional()
  @IsIn(['HOST_DEFINED', 'FIXED_GLOBAL', 'PERCENTAGE_OF_RENT'])
  securityDepositMode?: 'HOST_DEFINED' | 'FIXED_GLOBAL' | 'PERCENTAGE_OF_RENT';

  @ApiPropertyOptional({ example: 500.0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  defaultSecurityDepositValue?: number;

  @ApiPropertyOptional({ example: 0.0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  minSecurityDepositEgp?: number;

  @ApiPropertyOptional({ example: 50000.0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  maxSecurityDepositEgp?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  csrDiscountEnabled?: boolean;

  @ApiPropertyOptional({ enum: ['PERCENTAGE', 'FIXED'] })
  @IsOptional()
  @IsIn(['PERCENTAGE', 'FIXED'])
  csrCommissionDiscountType?: 'PERCENTAGE' | 'FIXED';

  @ApiPropertyOptional({ example: 35.0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  csrCommissionDiscountValue?: number;

  @ApiPropertyOptional({ example: 100.0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  minPayoutAmountEgp?: number;

  @ApiPropertyOptional({ example: 250000.0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  maxPayoutAmountEgp?: number;

  @ApiPropertyOptional({ example: 15.0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  hostDefaultPenaltyPercent?: number;

  @ApiPropertyOptional({ example: 100.0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  hostDefaultMinPenaltyEgp?: number;

  @ApiPropertyOptional({ example: 'عقد إيجار إلكتروني محدد المدة (قانون رقم ٤ لسنة ١٩٩٦) — منصة رحال' })
  @IsOptional()
  @IsString()
  contractTitleAr?: string;

  @ApiPropertyOptional({ example: 'قانون رقم ٤ لسنة ١٩٩٦ وقانون التوقيع الإلكتروني رقم ١٥ لسنة ٢٠٠٤' })
  @IsOptional()
  @IsString()
  contractLawReferenceAr?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  contractPreambleAr?: string;

  @ApiPropertyOptional({ type: [Object] })
  @IsOptional()
  contractClauses?: Array<{ clauseNumber: string; titleAr: string; bodyAr: string }>;

  @ApiPropertyOptional({ example: 'rahal.payments@instapay' })
  @IsOptional()
  @IsString()
  defaultInstapayHandle?: string;

  @ApiPropertyOptional({ example: '01004829148' })
  @IsOptional()
  @IsString()
  defaultVodafoneCashPhone?: string;

  @ApiPropertyOptional({ example: '01201234567' })
  @IsOptional()
  @IsString()
  defaultOrangeCashPhone?: string;

  @ApiPropertyOptional({ example: '01101234567' })
  @IsOptional()
  @IsString()
  defaultEtisalatCashPhone?: string;

  @ApiPropertyOptional({ example: '01501234567' })
  @IsOptional()
  @IsString()
  defaultWePayPhone?: string;

  @ApiPropertyOptional({ example: 120 })
  @IsOptional()
  @IsNumber()
  @Min(10)
  inspectionWindowMinutes?: number;

  @ApiPropertyOptional({ example: 30 })
  @IsOptional()
  @IsNumber()
  @Min(5)
  hostApprovalTimeoutMinutes?: number;
}

/**
 * كائن نقل البيانات لإنشاء كود خصم ترويجي جديد
 */
export class CreatePromoCouponDto {
  @ApiProperty({ example: 'RAHAL50' })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]+$/, { message: 'Coupon code must be alphanumeric' })
  code!: string;

  @ApiProperty({ example: 'خصم 50% من عمولة المنصة' })
  @IsString()
  descriptionAr!: string;

  @ApiProperty({ enum: ['PERCENTAGE', 'FIXED'], default: 'PERCENTAGE' })
  @IsIn(['PERCENTAGE', 'FIXED'])
  discountType!: 'PERCENTAGE' | 'FIXED';

  @ApiProperty({ example: 50.0 })
  @IsNumber()
  @Min(0)
  discountValue!: number;

  @ApiPropertyOptional({ example: 1000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  maxUses?: number;

  @ApiPropertyOptional({ example: '2026-11-06T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  validFrom?: string;

  @ApiPropertyOptional({ example: '2027-11-06T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  validUntil?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/**
 * كائن نقل البيانات لتعديل بيانات وصلاحية كود الخصم
 */
export class UpdatePromoCouponDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  descriptionAr?: string;

  @ApiPropertyOptional({ enum: ['PERCENTAGE', 'FIXED'] })
  @IsOptional()
  @IsIn(['PERCENTAGE', 'FIXED'])
  discountType?: 'PERCENTAGE' | 'FIXED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  discountValue?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  maxUses?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  validFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  validUntil?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export type AdminBroadcastAudience =
  | 'ALL'
  | 'ALL_USERS'
  | 'GUEST'
  | 'GUESTS_ONLY'
  | 'HOST'
  | 'HOSTS_ONLY'
  | 'SINGLE_USER'
  | 'CUSTOM_GROUP'
  | 'VERIFIED_USERS'
  | 'UNVERIFIED_USERS'
  | 'SPECIAL_CASE_USERS'
  | 'STAFF';

/**
 * كائن نقل البيانات لبث إشعار عام للجمهور المستهدف أو مجموعة محددة أو مستخدم واحد
 */
export class AdminBroadcastNotificationDto {
  @ApiPropertyOptional({
    enum: [
      'ALL',
      'ALL_USERS',
      'GUEST',
      'GUESTS_ONLY',
      'HOST',
      'HOSTS_ONLY',
      'SINGLE_USER',
      'CUSTOM_GROUP',
      'VERIFIED_USERS',
      'UNVERIFIED_USERS',
      'SPECIAL_CASE_USERS',
      'STAFF',
    ],
    default: 'ALL',
  })
  @IsOptional()
  @IsIn([
    'ALL',
    'ALL_USERS',
    'GUEST',
    'GUESTS_ONLY',
    'HOST',
    'HOSTS_ONLY',
    'SINGLE_USER',
    'CUSTOM_GROUP',
    'VERIFIED_USERS',
    'UNVERIFIED_USERS',
    'SPECIAL_CASE_USERS',
    'STAFF',
  ])
  targetAudience?: AdminBroadcastAudience;

  @ApiPropertyOptional({
    description: 'Target User UUID when targetAudience is SINGLE_USER',
  })
  @IsOptional()
  @IsString()
  targetUserId?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'List of target User IDs when targetAudience is CUSTOM_GROUP',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetUserIds?: string[];

  @ApiProperty({ example: 'تحديث هام بشأن سياسات الحجز والإيداع' })
  @IsString()
  titleAr: string;

  @ApiProperty({
    example:
      'نود إحاطة جميع مستخدمي رحال بأنه تم تفعيل نظام الضمان اللحظي واسترداد التأمين التلقائي.',
  })
  @IsString()
  bodyAr: string;

  @ApiPropertyOptional({ example: '/wallet' })
  @IsOptional()
  @IsString()
  actionUrl?: string;

  @ApiPropertyOptional({ example: 'ADMIN_BROADCAST' })
  @IsOptional()
  @IsString()
  type?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isPinned?: boolean;
}

/**
 * كائن نقل البيانات لإرسال إشعار إداري مباشر لمستخدم محدد
 */
export class AdminDirectNotificationDto {
  @ApiProperty({ example: '00000000-0000-4000-8000-000000000001' })
  @IsString()
  targetUserId: string;

  @ApiProperty({ example: 'استكمال بيانات توثيق الهوية KYC' })
  @IsString()
  titleAr: string;

  @ApiProperty({
    example:
      'يرجى مراجعة صورة الرقم القومي المرفقة وإعادة التقاطها لوضوح البيانات.',
  })
  @IsString()
  bodyAr: string;

  @ApiPropertyOptional({ example: '/kyc' })
  @IsOptional()
  @IsString()
  actionUrl?: string;

  @ApiPropertyOptional({ example: 'ADMIN_DIRECT_MESSAGE' })
  @IsOptional()
  @IsString()
  type?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isPinned?: boolean;
}

export class ContractClauseInputDto {
  @ApiProperty({ example: 'البند الأول' })
  @IsString()
  clauseNumber: string;

  @ApiProperty({ example: 'نطاق التطبيق وعدم الأثر الرجعي' })
  @IsString()
  titleAr: string;

  @ApiProperty({ example: 'تسري بنود هذا الإصدار على العقود الجديدة فقط اعتباراً من تاريخ السريان.' })
  @IsString()
  bodyAr: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isMandatory?: boolean;
}

export class CreateContractVersionDto {
  @ApiProperty({ example: 'عقد الإيجار الإلكتروني الموحد — الإصدار الثاني' })
  @IsString()
  title: string;

  @ApiPropertyOptional({ example: 'قانون رقم ٤ لسنة ١٩٩٦ وقانون التوقيع الإلكتروني رقم ١٥ لسنة ٢٠٠٤' })
  @IsOptional()
  @IsString()
  lawReferenceAr?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  preambleAr?: string;

  @ApiProperty({ type: [ContractClauseInputDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ContractClauseInputDto)
  content: ContractClauseInputDto[];

  @ApiProperty({ example: '2027-01-01T00:00:00.000Z' })
  @IsDateString()
  effectiveFrom: string;

  @ApiPropertyOptional({ example: '2028-01-01T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  effectiveTo?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  publishImmediately?: boolean;
}

export class UpdateContractVersionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  lawReferenceAr?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  preambleAr?: string;

  @ApiPropertyOptional({ type: [ContractClauseInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ContractClauseInputDto)
  content?: ContractClauseInputDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  effectiveFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  effectiveTo?: string | null;
}

/**
 * كائن نقل البيانات لاتخاذ إجراء إداري على تنبيهات ومخالفات الشات
 */
export class FlaggedInquiryActionDto {
  @ApiProperty({
    enum: [
      'REVIEWED',
      'DISMISSED',
      'WARN_USER',
      'SUSPEND_USER',
      'SUSPEND_LISTING',
    ],
  })
  @IsIn([
    'REVIEWED',
    'DISMISSED',
    'WARN_USER',
    'SUSPEND_USER',
    'SUSPEND_LISTING',
  ])
  action!:
    | 'REVIEWED'
    | 'DISMISSED'
    | 'WARN_USER'
    | 'SUSPEND_USER'
    | 'SUSPEND_LISTING';

  @ApiPropertyOptional({ example: 'تم إرسال تحذير رسمي للمستخدم' })
  @IsOptional()
  @IsString()
  notes?: string;
}

// --- Merged from admin.controller.ts (Platform Governance: KPIs, Users, Staff, Config, Coupons & Broadcasts) ---
@ApiTags('Super Admin Control Center')
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard, AdminRoleGuard)
@Roles(UserRole.SUPER_ADMIN)
@ApiBearerAuth('firebase-jwt')
export class AdminController {
  constructor(
    private readonly getPlatformKpisUseCase: GetPlatformKpisUseCase,
    private readonly manageUserGovernanceUseCase: ManageUserGovernanceUseCase,
    private readonly managePlatformSettingsUseCase: ManagePlatformSettingsUseCase,
  ) {}


  /**
   * جلب مؤشرات الأداء الحيوية والإحصاءات الشاملة للمنصة
   */
  @Get('kpis')
  @ApiOperation({
    summary:
      'Get real-time platform KPIs, active escrow volume, revenue, and open disputes',
  })
  async getKpis() {
    return this.getPlatformKpisUseCase.execute();
  }



  /**
   * استرجاع قائمة المستخدمين مع بيانات التحقق ونقاط الثقة وأرصدة المحافظ
   */
  @Get('users')
  @ApiQuery({ name: 'search', required: false, description: 'Filter users by name, email, phone, or UUID' })
  @ApiQuery({ name: 'q', required: false, description: 'Alias for search' })
  @ApiOperation({
    summary:
      'List all users with KYC status, trust score, and wallet balances',
  })
  async listUsers(
    @Query('search') search?: string,
    @Query('q') q?: string,
  ) {
    return this.manageUserGovernanceUseCase.listUsers(search || q);
  }



  /**
   * استرجاع الملف الشامل ٣٦٠ درجة للمستخدم وسجل الهوية والعقارات والحجوزات والنزاعات (حصري للإدارة)
   */
  @Get('users/:id/dossier')
  @ApiOperation({
    summary: 'Get comprehensive 360° admin user dossier (identity, KYC media, wallet, properties, bookings, disputes, audit logs)',
  })
  async getUserDossier(@Param('id') id: string) {
    return this.manageUserGovernanceUseCase.getUserDossier(id);
  }



  /**
   * البحث الموحد الشامل للإدارة عبر المستخدمين والحجوزات والمحاضر الجنائية والبصمات الرقمية
   */
  @Get('lookup')
  @ApiQuery({ name: 'q', required: false, description: 'Search query (email, phone, UUID, SHA-256 hash, or police ref)' })
  @ApiQuery({ name: 'search', required: false, description: 'Alias for q' })
  @ApiOperation({
    summary: 'Unified admin global lookup across Users, Bookings, Disputes/Police Reports, and SHA-256 Hashes',
  })
  async globalAdminLookup(@Query('q') q?: string, @Query('search') search?: string) {
    return this.manageUserGovernanceUseCase.globalLookup(q || search || '');
  }



  /**
   * استرجاع قائمة حسابات فريق الإدارة والمشرفين
   */
  @Get('staff')
  @ApiOperation({
    summary: 'List all Super Admin & RBAC Governance staff accounts',
  })
  async listStaff() {
    return this.manageUserGovernanceUseCase.listStaff();
  }



  /**
   * إنشاء أو ترقية حساب إداري لموظف وتعيين رتبته الإدارية
   */
  @Post('staff')
  @ApiOperation({
    summary: 'Provision or promote an Admin Staff member with explicit adminRoleTier',
  })
  async createStaff(
    @CurrentUser() admin: User,
    @Body() dto: CreateAdminStaffDto,
  ) {
    const userId = dto.userId?.trim();
    const fullName = (dto.fullName || dto.fullNameAr)?.trim() || '';
    const email = dto.email?.trim() || '';
    const phoneNumber = (dto.phoneNumber || dto.phone)?.trim() || '';
    const tier = (dto.adminRoleTier || dto.adminTier || 'ops_moderator').toLowerCase();

    if (!userId && (!fullName || !email || !phoneNumber)) {
      throw AppDomainException.badRequest({
        errorCode: 'MISSING_STAFF_FIELDS',
        messageAr: 'الاسم الكامل والبريد الإلكتروني ورقم الهاتف مطلوبة لإنشاء حساب المشرف',
        messageEn: 'fullName, email, and phoneNumber are strictly required to provision an admin staff account',
        moduleName: 'admin',
        useCaseName: 'AdminController.createStaff',
      });
    }

    return this.manageUserGovernanceUseCase.createStaff({
      actorId: admin.id,
      actorAdmin: admin,
      ...(userId ? { userId } : {}),
      fullName,
      email,
      phoneNumber,
      adminRoleTier: tier,
      adminPermissions: dto.adminPermissions,
      reason: dto.reason,
      password: dto.password,
    });
  }



  /**
   * تحديث حوكمة المستخدم (تفعيل/تجميد، اعتماد KYC، تعديل الرتبة أو نقاط الثقة)
   */
  @Patch('users/:id/status')
  @ApiOperation({
    summary: 'Ban/suspend, activate, verify KYC, or update role for a user',
  })
  async updateUserStatus(
    @CurrentUser() admin: User,
    @Param('id') id: string,
    @Body() dto: UpdateUserGovernanceDto,
  ) {
    const resolvedTier =
      dto.adminRoleTier !== undefined ? dto.adminRoleTier : dto.adminTier;
    if (
      dto.role !== undefined ||
      resolvedTier !== undefined ||
      dto.adminPermissions !== undefined
    ) {
      this.manageUserGovernanceUseCase.assertCanManageStaff(admin);
    }
    return this.manageUserGovernanceUseCase.updateStatus({
      actorId: admin.id,
      actorAdmin: admin,
      targetUserId: id,
      ...dto,
      ...(resolvedTier !== undefined ? { adminRoleTier: resolvedTier } : {}),
    });
  }



  /**
   * تعديل صلاحيات ورتبة أحد أفراد الطاقم الإداري (Super Admin فقط)
   */
  @Patch('staff/:id/role')
  @ApiOperation({
    summary: 'Update staff member role, tier, or granular admin permissions',
  })
  async updateStaffRole(
    @CurrentUser() admin: User,
    @Param('id') id: string,
    @Body() dto: UpdateUserGovernanceDto,
  ) {
    const resolvedTier =
      dto.adminRoleTier !== undefined ? dto.adminRoleTier : dto.adminTier;
    this.manageUserGovernanceUseCase.assertCanManageStaff(admin);
    return this.manageUserGovernanceUseCase.updateStatus({
      actorId: admin.id,
      actorAdmin: admin,
      targetUserId: id,
      ...dto,
      ...(resolvedTier !== undefined ? { adminRoleTier: resolvedTier } : {}),
    });
  }



  /**
   * تعطيل مؤقت لحساب مستخدم (Soft Deactivation)
   */
  @Delete('users/:id')
  @ApiOperation({
    summary: 'Soft-deactivate user account from Super Admin Control Center',
  })
  async softDeleteUser(@CurrentUser() admin: User, @Param('id') id: string) {
    return this.manageUserGovernanceUseCase.updateStatus({
      actorId: admin.id,
      actorAdmin: admin,
      targetUserId: id,
      isActive: false,
    });
  }



  /**
   * استعراض الإعدادات والسياسات المالية النشطة للمنصة
   */
  @Get('financial-config')
  @ApiOperation({
    summary: 'Get active Platform Financial Configuration and Commission Rules',
  })
  async getFinancialConfig() {
    return this.managePlatformSettingsUseCase.getFinancialConfig();
  }



  /**
   * تحديث السياسات المالية والعمولات ومحددات مبالغ التأمين
   */
  @Put('financial-config')
  @ApiOperation({
    summary: 'Update Platform Financial Configuration (Commission, Deposit, CSR, Penalties)',
  })
  async updateFinancialConfig(
    @CurrentUser() admin: User,
    @Body() dto: UpdateFinancialConfigDto,
  ) {
    return this.managePlatformSettingsUseCase.updateFinancialConfig(admin.id, dto);
  }



  /**
   * استرجاع قائمة أكواد الخصم الترويجية
   */
  @Get('coupons')
  @ApiOperation({ summary: 'List all Promo Coupons with usage and validity stats' })
  async listCoupons() {
    return this.managePlatformSettingsUseCase.listCoupons();
  }



  /**
   * إنشاء كود خصم جديد
   */
  @Post('coupons')
  @ApiOperation({ summary: 'Create a new Promo Coupon funded from platform commission' })
  async createCoupon(
    @CurrentUser() admin: User,
    @Body() dto: CreatePromoCouponDto,
  ) {
    return this.managePlatformSettingsUseCase.createCoupon(admin.id, dto);
  }



  /**
   * تعديل صلاحيات أو حدود استخدام كود الخصم
   */
  @Patch('coupons/:id')
  @ApiOperation({ summary: 'Update Promo Coupon status, limits, or dates' })
  async updateCoupon(
    @CurrentUser() admin: User,
    @Param('id') id: string,
    @Body() dto: UpdatePromoCouponDto,
  ) {
    return this.managePlatformSettingsUseCase.updateCoupon(admin.id, id, dto);
  }



  /**
   * حذف كود الخصم
   */
  @Delete('coupons/:id')
  @ApiOperation({ summary: 'Delete a Promo Coupon' })
  async deleteCoupon(
    @CurrentUser() admin: User,
    @Param('id') id: string,
  ) {
    return this.managePlatformSettingsUseCase.deleteCoupon(admin.id, id);
  }



  /**
   * بث إشعار جماعي للمستخدمين وفق الفئة المستهدفة
   */
  @Post('notifications/broadcast')
  @ApiOperation({
    summary:
      'Broadcast an announcement notification to all platform users, or specific roles (All, Guests, Hosts)',
  })
  async broadcastNotification(
    @CurrentUser() admin: User,
    @Body() dto: AdminBroadcastNotificationDto,
  ) {
    return this.managePlatformSettingsUseCase.broadcastNotification({
      actorId: admin.id,
      targetAudience: dto.targetAudience,
      targetUserId: dto.targetUserId,
      targetUserIds: dto.targetUserIds,
      titleAr: dto.titleAr,
      bodyAr: dto.bodyAr,
      actionUrl: dto.actionUrl,
      type: dto.type,
      isPinned: dto.isPinned,
    });
  }



  /**
   * إرسال إشعار مباشر ومخصص لمستخدم محدد
   */
  @Post('notifications/direct')
  @ApiOperation({
    summary:
      'Send a targeted 1-on-1 direct message / system notification to a specific user',
  })
  async sendDirectNotification(
    @CurrentUser() admin: User,
    @Body() dto: AdminDirectNotificationDto,
  ) {
    return this.managePlatformSettingsUseCase.sendDirectNotification({
      actorId: admin.id,
      targetUserId: dto.targetUserId,
      titleAr: dto.titleAr,
      bodyAr: dto.bodyAr,
      actionUrl: dto.actionUrl,
      type: dto.type,
      isPinned: dto.isPinned,
    });
  }
}
