import { Body, Controller, ForbiddenException, Get, Param, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiProperty, ApiPropertyOptional, ApiQuery, ApiTags } from '@nestjs/swagger';
import { User, UserRole } from '@prisma/client';
import { Response } from 'express';
import { IsArray, IsBoolean, IsEnum, IsIn, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { CurrentUser } from '../../common/decorators/auth.decorators';
import { JwtAuthGuard, VerifiedUserGuard } from '../../common/guards/auth.guards';
import { buildDigitalContractPdfBuffer } from '../../common/pdf/arabic-pdf-renderer';
import { AbortBookingTransactionUseCase, AbortReasonScenario, ApproveBookingUseCase, BookingOwnershipException, GetBookingDetailsUseCase, RejectBookingUseCase, ReleaseExpiredSoftLocksUseCase, RequestBookingUseCase, ValidatePromoCouponUseCase } from './bookings_engine.service';
import { Transform } from 'class-transformer';
import { emptyOrNanToUndefined, emptyToUndefined } from '../../common/utils/common.utils';
import { resolveEffectiveAdminPermissions } from '../../common/constants/platform.constants';

// --- Merged from bookings.dto.ts ---
/**
 * كائن نقل البيانات لطلب حجز جديد.
 */
export class RequestBookingDto {
  @ApiProperty()
  @IsString()
  readonly propertyId!: string;

  @ApiProperty({ example: '2026-11-15' })
  @IsString()
  readonly checkInDate!: string;

  @ApiProperty({ example: '2026-11-18' })
  @IsString()
  readonly checkOutDate!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(1)
  readonly companionsCount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly guestPurpose?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly paymentMethod?: string;

  @ApiPropertyOptional({
    description:
      'Request the 35% CSR medical/student discount (applied only if property is CSR-supported and guest is a KYC-verified patient/student)',
  })
  @IsOptional()
  @IsBoolean()
  readonly applyCsrSubsidy?: boolean;

  @ApiPropertyOptional({
    description: 'Promo coupon code for additional discount from platform commission',
    example: 'RAHAL50',
  })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly promoCouponCode?: string;

  @ApiPropertyOptional({
    description: 'Number of rooms to book (for MULTI_ROOM listings)',
    example: 1,
  })
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(1)
  readonly roomsBooked?: number;

  @ApiPropertyOptional({
    description: 'Explicit legal liability acknowledgment for restricted-audience or proxy bookings',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  readonly acceptedLegalLiability?: boolean;

  @ApiPropertyOptional({
    description: 'Occupant relation (e.g., لنفسي, لابنتي, لابني, قريب)',
    example: 'لنفسي',
  })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly occupantRelation?: string;
}

/**
 * كائن نقل البيانات للتحقق من صلاحية قسيمة الخصم الترويجي وحساب قيمتها.
 */
export class ValidateCouponDto {
  @ApiProperty({ example: 'RAHAL50' })
  @IsString()
  readonly code!: string;

  @ApiProperty({ example: '00000000-0000-4000-8000-000000000101' })
  @IsString()
  readonly propertyId!: string;

  @ApiProperty({ example: 3 })
  @IsNumber()
  @Min(1)
  readonly nightsCount!: number;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  readonly applyCsrDiscount?: boolean;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsNumber()
  @Min(1)
  readonly roomsBooked?: number;
}

/**
 * كائن نقل البيانات لرد المضيف على طلب الحجز (قبول أو رفض مع سبب اختياري).
 */
export class HostRespondBookingDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT', 'approve', 'reject'] })
  @IsIn(['APPROVE', 'REJECT', 'approve', 'reject'])
  readonly decision!: 'APPROVE' | 'REJECT' | 'approve' | 'reject';

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly reason?: string;
}

/**
 * كائن نقل البيانات لمصافحة رموز الدخول والخروج (QR / OTP).
 */
export class HandshakeVerificationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly codeOrToken?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly otp?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly otpCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly checkInOtp?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly checkOutOtp?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly qrToken?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly checkInQrToken?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly checkOutQrToken?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly handshakeOtp?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly biometricConfirmed?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly locationVerified?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly isAutomatedEscrowRelease?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly propertyConditionOk?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly claimDamages?: boolean;
}

/**
 * كائن نقل البيانات لإلغاء الحجز وفض التعاقد المالي وفقاً للسيناريو المحدد.
 */
export class AbortBookingDto {
  @ApiProperty({ enum: AbortReasonScenario })
  @IsString()
  readonly scenario!: AbortReasonScenario | string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly notes?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  readonly evidenceImages?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(0)
  readonly nightsStayed?: number;
}

/**
 * كائن نقل البيانات لتقديم مطالبة بتعويض عن تلفيات أو أضرار في العقار عند المغادرة.
 */
export class FileDamageClaimDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(1)
  readonly claimedAmount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(1)
  readonly claimedAmountEgp?: number;

  @ApiProperty()
  @IsString()
  readonly description!: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  readonly evidenceImages?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  readonly evidencePhotos?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  readonly evidencePhotoUrls?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  readonly evidenceImageUrls?: string[];

  /**
   * استخراج قائمة روابط صور الأدلة الموحدة من الحقول المختلفة المتوافقة مع العميل.
   */
  get resolvedEvidenceImages(): string[] {
    const list =
      this.evidenceImages ??
      this.evidencePhotos ??
      this.evidencePhotoUrls ??
      this.evidenceImageUrls ??
      [];
    return Array.isArray(list) ? list : [];
  }
}

/**
 * كائن نقل البيانات لتمديد مدة الإقامة بحجز نشط.
 */
export class ExtendBookingStayDto {
  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(1)
  readonly additionalNights?: number;
}

// --- Merged from bookings.controller.ts (Bookings Engine: Requests, Approvals, Cancellations & Extensions) ---
@ApiTags('Bookings, Soft-Lock & Dual-Handshake Settlement')
@Controller('bookings')
export class BookingsController {
  constructor(
    private readonly requestBookingUseCase: RequestBookingUseCase,
    private readonly approveBookingUseCase: ApproveBookingUseCase,
    private readonly rejectBookingUseCase: RejectBookingUseCase,
    private readonly releaseExpiredSoftLocksUseCase: ReleaseExpiredSoftLocksUseCase,
    private readonly abortBookingTransactionUseCase: AbortBookingTransactionUseCase,
    private readonly getBookingDetailsUseCase: GetBookingDetailsUseCase,
    private readonly validatePromoCouponUseCase: ValidatePromoCouponUseCase,
  ) {}


  private hasAdminBookingAccess(user?: User): boolean {
    if (!user || user.role !== UserRole.SUPER_ADMIN) return false;
    const perms = resolveEffectiveAdminPermissions(
      (user as any).adminRoleTier,
      (user as any).adminPermissions,
    );
    return perms.some((p) =>
      ['manage_users', 'manage_disputes', 'manage_finances', 'manage_staff'].includes(p),
    );
  }


  /**
   * التحقق الفوري من صلاحية كود الخصم الترويجي وحساب تفاصيل التكلفة المستقطعة حصرياً من عمولة المنصة.
   * @param dto معلمات الكوبون والعقار وعدد الليالي.
   * @returns كائن التحقق وتفصيل الحسابات المالية.
   */
  @Post('validate-coupon')
  @ApiOperation({
    summary:
      'Validate a promo coupon and return instant calculation breakdown funded from platform commission',
  })
  async validateCoupon(@Body() dto: ValidateCouponDto) {
    return this.validatePromoCouponUseCase.execute({
      code: dto.code,
      propertyId: dto.propertyId,
      nightsCount: dto.nightsCount,
      applyCsrDiscount: dto.applyCsrDiscount,
    });
  }


  /**
   * تقديم طلب حجز لوحدة سكنية مع فحص الرصيد والتحقق من الهوية (KYC) وقفل التواريخ في PostgreSQL.
   * @param user المستخدم الحالي (الضيف).
   * @param dto بيانات طلب الحجز والتواريخ والمرافقين.
   * @param idempotencyKey مفتاح منع التكرار الاختياري.
   * @returns سجل الحجز المنشأ.
   */
  @Post('request')
  @UseGuards(JwtAuthGuard, VerifiedUserGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Request a booking with Mandatory 402 Balance Check, KYC Guard, and Escrow Hold',
  })
  async requestBooking(
    @CurrentUser() user: User,
    @Body() dto: RequestBookingDto,
  ) {
    return this.requestBookingUseCase.execute({
      propertyId: dto.propertyId,
      guestId: user.id,
      checkInDate: dto.checkInDate,
      checkOutDate: dto.checkOutDate,
      companionsCount: dto.companionsCount,
      guestPurpose: dto.guestPurpose,
      paymentMethod: dto.paymentMethod,
      applyCsrSubsidy: dto.applyCsrSubsidy,
      promoCouponCode: dto.promoCouponCode,
      roomsBooked: dto.roomsBooked,
      acceptedLegalLiability: dto.acceptedLegalLiability,
      occupantRelation: dto.occupantRelation,
    });
  }


  /**
   * استعراض حجوزات الضيف المصادق عليه حالياً (حماية ضد انتحال الهوية).
   */
  @Get('guest/my')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary: 'List bookings for the authenticated Guest (Anti-Spoofing)',
  })
  async listMyGuestBookings(@CurrentUser() user: User) {
    return this.getBookingDetailsUseCase.listGuestBookings(user.id);
  }


  /**
   * استعراض حجوزات المضيف المصادق عليه حالياً (حماية ضد انتحال الهوية).
   */
  @Get('host/my')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary: 'List bookings for the authenticated Host (Anti-Spoofing)',
  })
  async listMyHostBookings(@CurrentUser() user: User) {
    return this.getBookingDetailsUseCase.listHostBookings(user.id);
  }


  /**
   * جلب تفاصيل حجز محدد بالمعرف وصور العقار وتفاصيل المصافحات.
   */
  @Get(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Get booking details, immutable snapshots, QR/OTP handshakes, and confirmed address reveal',
  })
  async getBookingById(@Param('id') id: string, @CurrentUser() user?: User) {
    return this.getBookingDetailsUseCase.getById(id, user);
  }


  /**
   * جلب العنوان المفصل وإحداثيات الموقع الدقيقة بعد تأكيد الحجز فقط.
   */
  @Get(':id/confirmed-details')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Get decrypted exact street address and GPS coordinates after booking confirmation',
  })
  async getConfirmedDetails(
    @Param('id') id: string,
    @CurrentUser() user?: User,
  ) {
    return this.getBookingDetailsUseCase.getById(id, user);
  }


  /**
   * موافقة المضيف على طلب الحجز وتأكيد حجز التواريخ وتوليد رموز QR / OTP للمصافحة.
   */
  @Post(':id/approve')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Host approves booking -> marks dates BOOKED and generates Dual-Handshake QR/OTP tokens',
  })
  async approveBooking(@CurrentUser() user: User, @Param('id') id: string) {
    return this.approveBookingUseCase.execute({
      bookingId: id,
      actorId: user.id,
      actorRole: user.role,
    });
  }


  /**
   * رفض المضيف لطلب الحجز وإلغاء حجز الأموال وتحرير التواريخ في التقويم.
   */
  @Post(':id/reject')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiBody({
    required: false,
    schema: {
      type: 'object',
      properties: {
        reason: {
          type: 'string',
          example: 'تعارض طارئ في جدول صيانة الوحدة خلال التواريخ المطلوبة',
          description: 'Optional rejection reason sent to the guest',
        },
      },
    },
  })
  @ApiOperation({
    summary:
      'Host rejects booking -> voids pre-auth hold and releases PropertyAvailability dates',
  })
  async rejectBooking(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body('reason') reason?: string,
  ) {
    return this.rejectBookingUseCase.execute({
      bookingId: id,
      actorId: user.id,
      actorRole: user.role,
      reason,
    });
  }


  /**
   * محرك إلغاء وفض تعاقد الحجز القائم على تحديد الطرف المخطئ (Fault-Based Abort Engine).
   */
  @Post(':id/abort')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Uber/DiDi Fault-Based Cancel & Abort Transaction Engine (6 scenarios with automated Ledger & TrustScore mutations)',
  })
  async abortBooking(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() dto: AbortBookingDto,
  ) {
    return this.abortBookingTransactionUseCase.execute({
      bookingId: id,
      actorId: user.id,
      actorRole: user.role,
      scenario: dto.scenario,
      notes: dto.notes,
      evidenceImages: dto.evidenceImages,
      nightsStayed: dto.nightsStayed,
    });
  }


  /**
   * فحص يدوي للصيانة وتحرير الأقفال المؤقتة المنتهية الصلاحية (30 دقيقة) على تواريخ التوفر.
   */
  @Post('maintenance/release-expired-locks')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary: 'Release expired 30-minute soft-locks on PropertyAvailability (Admin only)',
  })
  async releaseExpiredLocks(@CurrentUser() user: User) {
    if (!this.hasAdminBookingAccess(user)) {
      throw new ForbiddenException(
        'فقط الإدارة العليا يمكنها تشغيل صيانة الأقفال المؤقتة',
      );
    }
    return this.releaseExpiredSoftLocksUseCase.execute();
  }


  /**
   * تمديد إقامة حجز نشط بعدد ليالٍ إضافية واحتساب التسويات المالية في دفتر الأستاذ.
   */
  @Post(':id/extend')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary: 'Extend active or confirmed booking stay by additional nights and update escrow ledger',
  })
  async extendBookingStay(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() dto: ExtendBookingStayDto,
  ) {
    return this.getBookingDetailsUseCase.extendStay(
      id,
      Number(dto?.additionalNights ?? 1),
      user,
    );
  }
}
