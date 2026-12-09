import { Body, Controller, ForbiddenException, Get, Param, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiProperty, ApiPropertyOptional, ApiQuery, ApiTags } from '@nestjs/swagger';
import { User, UserRole } from '@prisma/client';
import { IsArray, IsBoolean, IsEnum, IsIn, IsNumber, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength } from 'class-validator';
import { resolveEffectiveAdminPermissions } from '../../common/constants/platform.constants';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AdminRoleGuard, JwtAuthGuard, RolesGuard, VerifiedUserGuard } from '../../common/guards/auth.guards';
import { FileCheckoutDamageClaimUseCase, GetDigitalContractUseCase, InitiateUnilateralCheckoutUseCase, ListHostInquiriesUseCase, ListPropertyInquiriesUseCase, ManageContractVersionsUseCase, ModeratePropertyUseCase, SendInquiryUseCase, VerifyCheckInUseCase, VerifyCheckoutClearanceUseCase } from './host_contracts_handover.service';
import { Transform } from 'class-transformer';
import { emptyOrNanToUndefined, emptyToUndefined } from '../../common/utils/common.utils';
import { Response } from 'express';
import { buildDigitalContractPdfBuffer } from '../../common/pdf/arabic-pdf-renderer';
import { FileDamageClaimDto, HandshakeVerificationDto } from '../member_3_bookings_engine/bookings_engine.controller';
import { CreateContractVersionDto, ModeratePropertyDto, UpdateContractVersionDto } from '../member_6_admin_governance/admin_governance.controller';

// --- Merged from inquiries.controller.ts ---

// --- Merged from inquiries.dto.ts ---
/**
 * كائن نقل البيانات لطلب إرسال رسالة استفسار أو رد لمحادثة ما قبل الحجز.
 */
export class SendInquiryRequestDto {
  @ApiProperty({
    description: 'Message content for pre-booking inquiries',
    example: 'هل الشقة متاحة لشخصين مع إمكانية الدخول المبكر؟',
  })
  @IsString()
  @MinLength(1)
  readonly messageText!: string;

  @ApiPropertyOptional({
    description: 'Target receiver User UUID (Host ID for guests, or Guest ID for host replies)',
  })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsUUID()
  readonly receiverId?: string;

  @ApiPropertyOptional({
    description: 'Alias for receiverId',
  })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsUUID()
  readonly recipientId?: string;

  @ApiPropertyOptional({
    description: 'Alias for receiverId when host replies to a guest',
  })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsUUID()
  readonly guestId?: string;
}

// --- Merged from inquiries.controller.ts ---
/**
 * وحدة التحكم بدردشة الاستفسارات المطهرة والآمنة قبل الحجز.
 */
@ApiTags('Sanitized Pre-Booking Inquiry Chat')
@Controller('inquiries')
export class InquiriesController {
  constructor(
    private readonly sendInquiryUseCase: SendInquiryUseCase,
    private readonly listPropertyInquiriesUseCase: ListPropertyInquiriesUseCase,
    private readonly listHostInquiriesUseCase: ListHostInquiriesUseCase,
  ) {}

  /**
   * استرجاع كافة رسائل الاستفسارات الواردة للمضيف المصادق حالياً.
   */
  @Get('host/my')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary: 'List all inquiry messages for the authenticated Host',
  })
  async listMyHostInquiries(@CurrentUser() user: User) {
    return this.listHostInquiriesUseCase.execute(user.id);
  }

  /**
   * استرجاع الرسائل المتبادلة حول وحدة سكنية معينة مع عزل خصوصية النزلاء الآخرين.
   */
  @Get(':propertyId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiQuery({
    name: 'guestId',
    required: false,
    description: 'Filter thread for a specific guest UUID (used by Host or Admin)',
  })
  @ApiOperation({ summary: 'List sanitized inquiry messages for a property' })
  async listPropertyInquiries(
    @CurrentUser() user: User,
    @Param('propertyId') propertyId: string,
    @Query('guestId') guestId?: string,
  ) {
    const canAdminViewInquiries =
      user?.role === UserRole.SUPER_ADMIN &&
      resolveEffectiveAdminPermissions(
        (user as any).adminRoleTier,
        (user as any).adminPermissions,
      ).some((p) =>
        ['manage_properties', 'manage_users', 'manage_disputes', 'manage_staff'].includes(p),
      );
    return this.listPropertyInquiriesUseCase.execute(
      propertyId.trim(),
      guestId?.trim(),
      user.id,
      canAdminViewInquiries
        ? UserRole.SUPER_ADMIN
        : user?.role === UserRole.HOST
          ? UserRole.HOST
          : UserRole.GUEST,
    );
  }

  /**
   * إرسال رسالة استفسار جديدة محمية بجدار الحماية من أرقام الهواتف والتواصل الخارجي.
   */
  @Post(':propertyId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Send pre-booking inquiry message protected by Real-Time Egyptian Phone & WhatsApp Regex Firewall',
  })
  async sendInquiry(
    @CurrentUser() user: User,
    @Param('propertyId') propertyId: string,
    @Body() dto: SendInquiryRequestDto,
  ) {
    const rawReceiver = dto.receiverId || dto.recipientId || dto.guestId;
    return this.sendInquiryUseCase.execute({
      propertyId: propertyId.trim(),
      senderId: user.id,
      senderRole: user.role,
      receiverId: rawReceiver?.trim(),
      messageText: dto.messageText,
    });
  }
}

// --- Merged from contracts.controller.ts ---

// --- Merged from contracts.controller.ts ---
/**
 * كائن نقل البيانات (DTO) لإصدار قسيمة المسؤولية المجتمعية.
 */
export class IssueCsrVoucherDto {
  @ApiPropertyOptional({ example: 'صندوق رحال للرعاية الطبية CSR' })
  @IsOptional()
  @IsString()
  readonly partnerOrganizationName?: string;

  @ApiPropertyOptional({ example: 150 })
  @IsOptional()
  @IsNumber()
  @Min(1)
  readonly amountEgp?: number;

  @ApiPropertyOptional({ example: 'مستشفيات قصر العيني ومعهد الأورام' })
  @IsOptional()
  @IsString()
  readonly beneficiaryHospital?: string;
}

/**
 * متحكم العقود الرقمية الخاضعة لأحكام القانون رقم 4 لسنة 1996 وقانون التوقيع الإلكتروني رقم 15 لسنة 2004.
 */
@ApiTags('Digital Contracts (Egyptian Law No. 4/1996)')
@Controller('contracts')
export class ContractsController {
  constructor(
    private readonly getDigitalContractUseCase: GetDigitalContractUseCase,
  ) {}

  /**
   * جلب نموذج العقد القانوني الموحد والمقدمة والبنود القانونية المعتمدة في جمهورية مصر العربية.
   * @returns بيانات النموذج والبنود القانونية.
   */
  @Get('template')
  @ApiOperation({
    summary:
      'Get active Egyptian Legal Rental Contract Template, Law Reference and Clauses',
  })
  async getContractTemplate() {
    return this.getDigitalContractUseCase.getContractTemplate();
  }

  /**
   * جلب بيانات العقد الرقمي لحجز محدد والبصمة التشفيرية والتوقيعات الإلكترونية.
   * @param bookingId معرف الحجز.
   * @returns كائن العقد المسلسل.
   */
  @Get(':bookingId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Get Egyptian Law No. 4/1996 Digital Contract & SHA-256 signature hash for a booking',
  })
  async getContract(
    @CurrentUser() user: User,
    @Param('bookingId') bookingId: string,
  ) {
    return this.getDigitalContractUseCase.execute(bookingId.trim(), user);
  }

  /**
   * تحميل وثيقة العقد الرقمي كملف PDF موثق أو بصيغة JSON عبر المعامل ?format=json.
   * @param bookingId معرف الحجز.
   * @param format صيغة الاستجابة المطلوبة (json أو الافتراضي pdf).
   * @param res كائن استجابة Express لكتابة تيار ملف الـ PDF.
   */
  @Get(':bookingId/download')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiQuery({
    name: 'format',
    required: false,
    enum: ['pdf', 'json'],
    description: 'Download format: binary PDF (default) or JSON preview (?format=json)',
  })
  @ApiOperation({
    summary:
      'Download official verified Digital Contract as real binary PDF (or JSON with ?format=json)',
  })
  async downloadContract(
    @CurrentUser() user: User,
    @Param('bookingId') bookingId: string,
    @Query('format') format: string,
    @Res() res: Response,
  ) {
    const safeBookingId = bookingId.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    const contract = await this.getDigitalContractUseCase.execute(
      bookingId.trim(),
      user,
    );

    if (format === 'json') {
      return res.json({
        ...contract,
        contractId: contract.id,
        presignedDownloadUrl: `/api/v1/contracts/${safeBookingId}/download`,
      });
    }

    const pdfBuffer = await buildDigitalContractPdfBuffer({
      id: contract.id,
      bookingId: contract.bookingId,
      contractVersionNumber: contract.contractVersionNumber,
      contractTitleAr: contract.contractTitleAr,
      contractLawReferenceAr: contract.contractLawReferenceAr,
      contractPreambleAr: contract.contractPreambleAr,
      clauses: contract.clauses,
      ownerRules: contract.ownerRules,
      hostFullNameAr: contract.hostFullNameAr,
      hostPhone: contract.hostPhone,
      hostIsKycVerified: contract.hostIsKycVerified,
      guestFullNameAr: contract.guestFullNameAr,
      guestPhone: contract.guestPhone,
      guestNationalIdMasked: contract.guestNationalIdMasked,
      guestIsKycVerified: contract.guestIsKycVerified,
      occupantRelation: contract.occupantRelation,
      propertyTitleAr: contract.propertyTitleAr,
      propertyExactAddressAr: contract.propertyExactAddressAr,
      governorateAr: contract.governorateAr,
      safeZoneNameAr: contract.safeZoneNameAr,
      roomsBooked: contract.roomsBooked,
      checkInDate: contract.checkInDate,
      checkOutDate: contract.checkOutDate,
      nightsCount: contract.nightsCount,
      grossRentEgp: contract.grossRentEgp,
      platformFeeEgp: contract.platformFeeEgp,
      netHostRentEgp: contract.netHostRentEgp,
      securityDepositEgp: contract.securityDepositEgp,
      isHostSigned: contract.isHostSigned,
      contractHashSha256: contract.contractHashSha256,
      legalTextAr: contract.legalTextAr,
      guestSignatureHash: contract.guestSignatureHash,
      hostSignatureHash: contract.hostSignatureHash,
      signedAt: contract.signedAt,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="rahal-contract-${safeBookingId}.pdf"`,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', pdfBuffer.length);
    res.end(pdfBuffer);
  }

  /**
   * إصدار وتوثيق قسيمة دعم مجتمعي (CSR) معتمدة ضريبياً وربطها بالحجز المحدد.
   * @param user المستخدم الحالي المنفذ للطلب.
   * @param bookingId معرف الحجز.
   * @param dto معلمات جهة الدعم والمستشفى والقيمة.
   * @returns بيانات القسيمة المعتمدة مع رمز التحقق الضريبي.
   */
  @Post(':bookingId/csr-voucher')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Issue and persist a tax-certified CSR Medical/Student Meal Voucher linked to a booking',
  })
  async issueCsrVoucher(
    @CurrentUser() user: User,
    @Param('bookingId') bookingId: string,
    @Body() dto: IssueCsrVoucherDto,
  ) {
    return this.getDigitalContractUseCase.issueCsrVoucher({
      bookingId: bookingId.trim(),
      partnerUserId: user.id,
      actorRole: user.role,
      partnerOrganizationName: dto?.partnerOrganizationName,
      amountEgp: dto?.amountEgp,
      beneficiaryHospital: dto?.beneficiaryHospital,
    });
  }
}

// --- QR/OTP Door Handover & Checkout Damage Claim Controller ---
@ApiTags('Dual-Handshake QR/OTP Check-In & Check-Out')
@Controller('bookings')
export class HandoverController {
  constructor(
    private readonly verifyCheckInUseCase: VerifyCheckInUseCase,
    private readonly verifyCheckoutClearanceUseCase: VerifyCheckoutClearanceUseCase,
    private readonly initiateUnilateralCheckoutUseCase: InitiateUnilateralCheckoutUseCase,
    private readonly fileCheckoutDamageClaimUseCase: FileCheckoutDamageClaimUseCase,
  ) {}

  /**
   * مصافحة الوصول #1 (Check-In Handshake): مسح رمز QR أو كود OTP عند باب العقار -> تحويل صافي الإيجار فورياً لمحفظة المضيف.
   */
  @Post(':id/check-in-handshake')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Handshake #1 (Check-In): Verify Guest QR/OTP at the door -> Instant 100% Net Rent payout to Host wallet',
  })
  async verifyCheckInHandshake(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() dto: HandshakeVerificationDto,
  ) {
    return this.verifyCheckInUseCase.execute({
      bookingId: id,
      actorId: user.id,
      actorRole: user.role,
      checkInOtp:
        dto.checkInOtp ||
        dto.otp ||
        dto.otpCode ||
        dto.codeOrToken ||
        dto.handshakeOtp,
      checkInQrToken:
        dto.checkInQrToken ||
        dto.qrToken ||
        dto.otpCode ||
        dto.codeOrToken ||
        dto.handshakeOtp,
    });
  }


  /**
   * مصافحة المغادرة #2 (Check-Out Clearance): مسح رمز إخلاء الطرف -> استرداد فوري لمبلغ التأمين (100%) لمحفظة الضيف.
   */
  @Post(':id/check-out-handshake')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Handshake #2 (Check-Out Clearance): Guest verifies Owner Check-Out QR/OTP -> Instant 100% Security Deposit refund to Guest',
  })
  async verifyCheckOutHandshake(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() dto: HandshakeVerificationDto,
  ) {
    return this.verifyCheckoutClearanceUseCase.execute({
      bookingId: id,
      actorId: user.id,
      actorRole: user.role,
      checkOutOtp:
        dto.checkOutOtp ||
        dto.otp ||
        dto.otpCode ||
        dto.codeOrToken ||
        dto.handshakeOtp,
      checkOutQrToken:
        dto.checkOutQrToken ||
        dto.qrToken ||
        dto.otpCode ||
        dto.codeOrToken ||
        dto.handshakeOtp,
      isAutomatedEscrowRelease: dto.isAutomatedEscrowRelease === true,
    });
  }


  /**
   * تسجيل الخروج الأحادي الاحتياطي: بدء نافذة فحص مدتها 120 دقيقة قبل التحرير الآلي لمبلغ التأمين.
   */
  @Post(':id/unilateral-checkout')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Fallback Unilateral Check-Out: Starts 120-minute inspection window before auto-releasing deposit',
  })
  async initiateUnilateralCheckout(
    @CurrentUser() user: User,
    @Param('id') id: string,
  ) {
    return this.initiateUnilateralCheckoutUseCase.execute(id, user);
  }


  /**
   * تقديم مطالبة تعويض عن تلفيات العقار عند الخروج مع صور حية بالكاميرا وتجميد الوديعة في الإسكرو.
   */
  @Post(':id/damage-claim')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Host refuses Check-Out QR and uploads live camera damage photos -> Freezes Security Deposit Vault & escalates to Super Admin',
  })
  async fileCheckoutDamageClaim(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() dto: FileDamageClaimDto,
  ) {
    return this.fileCheckoutDamageClaimUseCase.execute({
      bookingId: id,
      hostId: user.id,
      claimedAmount: Number(dto.claimedAmount ?? dto.claimedAmountEgp ?? 1),
      description: dto.description,
      evidenceImages: dto.resolvedEvidenceImages,
    });
  }

}

// --- Admin Listing Moderation & Legal Contract Versions Controller ---
@ApiTags('Super Admin Listing Moderation & Legal Contract Versions')
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard, AdminRoleGuard)
@Roles(UserRole.SUPER_ADMIN)
@ApiBearerAuth('firebase-jwt')
export class AdminContractsModerationController {
  constructor(
    private readonly moderatePropertyUseCase: ModeratePropertyUseCase,
    private readonly manageContractVersionsUseCase: ManageContractVersionsUseCase,
  ) {}

  /**
   * استرجاع كافة العقارات في محافظات مصر لغرض الإشراف والرقابة
   */
  @Get('properties')
  @ApiOperation({
    summary: 'List all properties across Egyptian governorates for moderation',
  })
  async listProperties() {
    return this.moderatePropertyUseCase.listAllProperties();
  }


  /**
   * اتخاذ قرار إشرافي على العقار (اعتماد، إيقاف، رفض) مع حفظ الملاحظات وسجل التدقيق
   */
  @Patch('properties/:id/moderate')
  @ApiOperation({
    summary: 'Approve, pause/unpublish, or flag a property with audit logging',
  })
  async moderateProperty(
    @CurrentUser() admin: User,
    @Param('id') id: string,
    @Body() dto: ModeratePropertyDto,
  ) {
    const isApproved =
      dto.isApproved !== undefined
        ? dto.isApproved
        : dto.action === 'approve'
          ? true
          : dto.action === 'reject'
            ? false
            : undefined;
    const isActive =
      dto.isActive !== undefined
        ? dto.isActive
        : dto.action === 'approve'
          ? true
          : dto.action === 'pause' || dto.action === 'reject'
            ? false
            : undefined;
    const moderationStatus =
      dto.moderationStatus ||
      (dto.action === 'approve'
        ? 'APPROVED'
        : dto.action === 'pause'
          ? 'PAUSED'
          : dto.action === 'reject'
            ? 'REJECTED'
            : undefined);

    return this.moderatePropertyUseCase.moderate({
      actorId: admin.id,
      propertyId: id,
      isApproved,
      isActive,
      moderationStatus,
      moderationNotes: dto.moderationNotes,
    });
  }


  @Get('contracts/versions')
  @ApiOperation({
    summary: 'List all Legal Contract Template Versions (Non-Retroactive Versioning Engine)',
  })
  async listContractVersions() {
    return this.manageContractVersionsUseCase.listVersions();
  }


  @Post('contracts/versions')
  @ApiOperation({
    summary: 'Create a new Legal Contract Version (DRAFT or immediately published with effectiveFrom)',
  })
  async createContractVersion(
    @CurrentUser() admin: User,
    @Body() dto: CreateContractVersionDto,
  ) {
    return this.manageContractVersionsUseCase.createVersion({
      ...dto,
      createdByAdminId: admin.id,
    });
  }


  @Patch('contracts/versions/:id')
  @ApiOperation({
    summary: 'Update a DRAFT/SCHEDULED Legal Contract Version (ACTIVE/ARCHIVED versions are immutable)',
  })
  async updateContractVersion(
    @Param('id') id: string,
    @Body() dto: UpdateContractVersionDto,
  ) {
    return this.manageContractVersionsUseCase.updateVersion({
      id,
      ...dto,
    });
  }


  @Post('contracts/versions/:id/publish')
  @ApiOperation({
    summary: 'Publish or Schedule a Legal Contract Version (applies strictly to new bookings >= effectiveFrom)',
  })
  async publishContractVersion(
    @CurrentUser() admin: User,
    @Param('id') id: string,
  ) {
    return this.manageContractVersionsUseCase.publishVersion(id, admin.id);
  }


  @Post('contracts/versions/:id/archive')
  @ApiOperation({
    summary: 'Archive a Legal Contract Version without affecting existing signed contracts',
  })
  async archiveContractVersion(
    @CurrentUser() admin: User,
    @Param('id') id: string,
  ) {
    return this.manageContractVersionsUseCase.archiveVersion(id, admin.id);
  }

}
