import * as fs from 'fs';
import * as path from 'path';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiProperty, ApiPropertyOptional, ApiQuery, ApiTags } from '@nestjs/swagger';
import { DisputeResolutionType, PayoutMethod, User, UserRole } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsArray, IsBoolean, IsDateString, IsEmail, IsEnum, IsIn, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';
import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, HttpStatus, Inject, Optional, Param, Patch, Post, Put, Query, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { resolveEffectiveAdminPermissions } from '../../common/constants/platform.constants';
import { AppDomainException } from '../../common/exceptions/app-domain.exception';
import { AdminRoleGuard, JwtAuthGuard, RolesGuard, VerifiedUserGuard } from '../../common/guards/auth.guards';
import { CloudStorageService, DiskStorageService } from '../../common/storage/storage.module';
const { memoryStorage } = require('multer') as { memoryStorage: () => any };
import { ApprovePayoutRequestUseCase, DepositWalletUseCase, FileDisputeUseCase, GetBookingLedgerUseCase, GetDisputeByBookingUseCase, GetHostWalletUseCase, LookupCryptographicHashUseCase, ReleaseEscrowUseCase, RequestPayoutUseCase, ResolveDisputeUseCase, UpdateDisputePoliceReportUseCase, VerifyUploadedFileIntegrityUseCase } from './wallet_disputes_verify.service';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { sha256Hex } from '../../common/crypto/crypto.module';
import { buildPoliceReportPdfBuffer } from '../../common/pdf/arabic-pdf-renderer';
import { DecidePayoutDto, FlaggedInquiryActionDto, ResolveDepositClaimDto, ResolveDisputeDto } from '../member_6_admin_governance/admin_governance.controller';

// --- Merged from payments.controller.ts ---

// --- Merged from payments.dto.ts ---
/**
 * كائن نقل البيانات لطلب سحب أرباح المضيف (يدعم InstaPay والمحافظ الإلكترونية)
 */
export class RequestPayoutDto {
  @ApiPropertyOptional({
    description: 'Withdrawal amount in Egyptian Pounds (minimum 100 EGP)',
    example: 1500,
    minimum: 100,
  })
  @IsOptional()
  @IsNumber()
  @Min(1, { message: 'Payout amount must be positive' })
  readonly amountEgp?: number;

  @ApiPropertyOptional({
    description: 'Alias for amountEgp',
    example: 1500,
    minimum: 1,
  })
  @IsOptional()
  @IsNumber()
  @Min(1, { message: 'Payout amount must be positive' })
  readonly amount?: number;

  @ApiPropertyOptional({
    description:
      'Payout processing gateway (INSTAPAY, VODAFONE_CASH, ORANGE_CASH, ETISALAT_CASH, WE_PAY, BANK_TRANSFER)',
    example: PayoutMethod.INSTAPAY,
  })
  @IsOptional()
  @IsIn(
    [
      'INSTAPAY',
      'VODAFONE_CASH',
      'ORANGE_CASH',
      'ETISALAT_CASH',
      'WE_PAY',
      'BANK_TRANSFER',
    ],
    {
      message:
        'Payout method must be a supported gateway (INSTAPAY, VODAFONE_CASH, ORANGE_CASH, ETISALAT_CASH, WE_PAY, BANK_TRANSFER)',
    },
  )
  readonly method?: string;

  @ApiPropertyOptional({
    description: 'Alias for method',
    example: 'INSTAPAY',
  })
  @IsOptional()
  @IsString()
  readonly payoutMethod?: string;

  @ApiPropertyOptional({
    description:
      'Account identifier: InstaPay IPA handle (e.g., name@instapay) or Vodafone Cash mobile wallet number (e.g., 01012345678)',
    example: 'host.handle@instapay',
  })
  @IsOptional()
  @IsString()
  readonly accountIdentifier?: string;

  @ApiPropertyOptional({
    description: 'Alias for accountIdentifier',
    example: 'host.handle@instapay',
  })
  @IsOptional()
  @IsString()
  readonly destinationAddress?: string;

  @ApiPropertyOptional({
    description: 'Alias for accountIdentifier',
    example: 'host.handle@instapay',
  })
  @IsOptional()
  @IsString()
  readonly destinationIdentifier?: string;

  @ApiPropertyOptional({
    description: 'Alias for accountIdentifier',
    example: 'host.handle@instapay',
  })
  @IsOptional()
  @IsString()
  readonly destination?: string;

  /**
   * Safe getter for normalized amount
   */
  get resolvedAmountEgp(): number {
    return Number(this.amountEgp ?? this.amount ?? 0);
  }

  /**
   * Safe getter for normalized payout method
   */
  get resolvedMethod(): PayoutMethod {
    const raw = String(this.method ?? this.payoutMethod ?? '').toUpperCase().trim();
    switch (raw) {
      case 'VODAFONE_CASH':
        return PayoutMethod.VODAFONE_CASH;
      case 'ORANGE_CASH':
        return PayoutMethod.ORANGE_CASH;
      case 'ETISALAT_CASH':
        return PayoutMethod.ETISALAT_CASH;
      case 'WE_PAY':
        return PayoutMethod.WE_PAY;
      case 'BANK_TRANSFER':
        return PayoutMethod.BANK_TRANSFER;
      case 'INSTAPAY':
        return PayoutMethod.INSTAPAY;
      default:
        if (raw.includes('ORANGE')) return PayoutMethod.ORANGE_CASH;
        if (raw.includes('ETISALAT')) return PayoutMethod.ETISALAT_CASH;
        if (raw.includes('WE')) return PayoutMethod.WE_PAY;
        if (raw.includes('BANK')) return PayoutMethod.BANK_TRANSFER;
        if (raw.includes('VODAFONE') || raw.includes('CASH')) {
          return PayoutMethod.VODAFONE_CASH;
        }
        return PayoutMethod.INSTAPAY;
    }
  }

  /**
   * Safe getter for normalized account identifier
   */
  get resolvedAccountIdentifier(): string {
    return String(
      this.accountIdentifier ??
      this.destinationAddress ??
      this.destinationIdentifier ??
      this.destination ??
      '',
    ).trim();
  }
}

/**
 * كائن نقل البيانات لشحن وإيداع رصيد مالي في محفظة المستخدم
 */
export class DepositWalletDto {
  @ApiProperty({
    description: 'Amount to deposit in Egyptian Pounds (50 to 200,000 EGP)',
    example: 1000,
    minimum: 50,
    maximum: 200000,
  })
  @IsNumber()
  @Min(50, { message: 'Minimum deposit amount is 50 EGP' })
  @Max(200000, { message: 'Maximum single deposit amount is 200,000 EGP' })
  readonly amountEgp!: number;

  @ApiPropertyOptional({
    description: 'Payment method used for deposit (INSTAPAY, VODAFONE_CASH, CARD, MEEZA)',
    example: 'INSTAPAY',
  })
  @IsOptional()
  @IsString()
  readonly paymentMethod?: string;

  @ApiPropertyOptional({
    description: 'Reference transaction or phone/account identifier',
    example: '01001234567',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly referenceIdentifier?: string;

  @ApiPropertyOptional({
    description: 'Alias for referenceIdentifier (sender phone or account handle)',
    example: '01001234567',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly senderIdentifier?: string;

  @ApiPropertyOptional({
    description: 'Optional uploaded transfer receipt screenshot URL or data URI',
  })
  @IsOptional()
  @IsString()
  readonly receiptUrl?: string;

  get resolvedMethod(): PayoutMethod {
    const raw = String(this.paymentMethod ?? '').toUpperCase().trim();
    switch (raw) {
      case 'VODAFONE_CASH':
        return PayoutMethod.VODAFONE_CASH;
      case 'ORANGE_CASH':
        return PayoutMethod.ORANGE_CASH;
      case 'ETISALAT_CASH':
        return PayoutMethod.ETISALAT_CASH;
      case 'WE_PAY':
        return PayoutMethod.WE_PAY;
      case 'BANK_TRANSFER':
        return PayoutMethod.BANK_TRANSFER;
      case 'INSTAPAY':
        return PayoutMethod.INSTAPAY;
      default:
        if (raw.includes('ORANGE')) return PayoutMethod.ORANGE_CASH;
        if (raw.includes('ETISALAT')) return PayoutMethod.ETISALAT_CASH;
        if (raw.includes('WE')) return PayoutMethod.WE_PAY;
        if (raw.includes('BANK')) return PayoutMethod.BANK_TRANSFER;
        if (raw.includes('VODAFONE') || raw.includes('WALLET') || raw.includes('CASH')) {
          return PayoutMethod.VODAFONE_CASH;
        }
        return PayoutMethod.INSTAPAY;
    }
  }

  get resolvedSenderIdentifier(): string {
    return String(this.senderIdentifier ?? this.referenceIdentifier ?? '').trim();
  }
}

// --- Merged from payments.controller.ts ---
/**
 * وحدة التحكم في العمليات والقيود المالية والمحافظ
 */
@ApiTags('Double-Entry Financial Ledger & Host Wallet')
@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly getHostWalletUseCase: GetHostWalletUseCase,
    private readonly requestPayoutUseCase: RequestPayoutUseCase,
    private readonly getBookingLedgerUseCase: GetBookingLedgerUseCase,
    @Optional()
    private readonly depositWalletUseCase?: DepositWalletUseCase,
    @Optional()
    private readonly releaseEscrowUseCase?: ReleaseEscrowUseCase,
    @Optional()
    private readonly diskStorageService?: DiskStorageService,
  ) {}

  private canAccessAdminFinances(user?: User): boolean {
    if (!user || user.role !== UserRole.SUPER_ADMIN) return false;
    const perms = resolveEffectiveAdminPermissions(
      (user as any).adminRoleTier,
      (user as any).adminPermissions,
    );
    return perms.includes('manage_finances') || perms.includes('manage_staff');
  }

  /**
   * استرجاع السياسات المالية والعمولات العامة للمنصة (للقراءة العامة)
   */
  @Get('financial-config')
  @ApiOperation({
    summary:
      'Public read-only Platform Financial Configuration (commission, security deposit, CSR rates)',
  })
  async getFinancialConfig() {
    if (!this.depositWalletUseCase) {
      return {};
    }
    return this.depositWalletUseCase.getFinancialConfig();
  }

  /**
   * استرجاع تفاصيل وأرصدة محفظة المستخدم المصادق الحالي
   */
  @Get('wallet/my')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Get authenticated user wallet balances, double-entry LedgerEntries, and PayoutRequests',
  })
  async getMyWallet(@CurrentUser() user: User) {
    return this.getHostWalletUseCase.execute(user.id);
  }

  /**
   * شحن وإيداع رصيد في محفظة المستخدم (للضيوف والمضيفين)
   */
  @Post('wallet/deposit')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary: 'Deposit funds into user wallet (for guests and hosts)',
  })
  async depositToWallet(
    @CurrentUser() user: User,
    @Body() dto: DepositWalletDto,
  ) {
    if (!this.depositWalletUseCase) {
      throw AppDomainException.badRequest({
        errorCode: 'DEPOSIT_USE_CASE_UNAVAILABLE',
        messageAr: 'خدمة الإيداع غير متاحة حالياً',
        messageEn: 'Deposit service unavailable',
        moduleName: 'payments',
        useCaseName: 'depositToWallet',
      });
    }
    let cleanReceiptUrl = dto.receiptUrl?.trim();
    if (
      cleanReceiptUrl &&
      cleanReceiptUrl.startsWith('data:image/') &&
      this.diskStorageService
    ) {
      cleanReceiptUrl = await this.diskStorageService.persistPropertyMedia(
        cleanReceiptUrl,
        'deposit-receipt',
      );
    }
    return this.depositWalletUseCase.execute({
      userId: user.id,
      amountEgp: Number(dto.amountEgp),
      paymentMethod: dto.resolvedMethod,
      referenceIdentifier: dto.resolvedSenderIdentifier,
      receiptUrl: cleanReceiptUrl,
    });
  }

  /**
   * تقديم طلب سحب أرباح عبر InstaPay أو المحافظ الإلكترونية (يتطلب توثيق الهوية)
   */
  @Post('payouts/request')
  @UseGuards(JwtAuthGuard, VerifiedUserGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Request Host wallet payout via InstaPay or Vodafone Cash (JWT bound)',
  })
  async requestPayout(
    @CurrentUser() user: User,
    @Body() dto: RequestPayoutDto,
  ) {
    return this.requestPayoutUseCase.execute({
      hostId: user.id,
      amountEgp: dto.resolvedAmountEgp,
      method: dto.resolvedMethod,
      accountIdentifier: dto.resolvedAccountIdentifier,
    });
  }

  /**
   * تشغيل دورة تحرير الضمانات المؤهلة (مرور 24 ساعة من الوصول بدون نزاعات)
   */
  @Post('escrow/release-eligible')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Trigger release of all eligible held escrows (>= 24 hours post-checkin with no active disputes)',
  })
  async releaseEligibleEscrows(@CurrentUser() user: User) {
    if (!this.canAccessAdminFinances(user)) {
      throw new ForbiddenException('فقط الإدارة المالية أو العليا يمكنها تشغيل دورة تحرير الضمان');
    }
    if (!this.releaseEscrowUseCase) {
      return { releasedCount: 0, totalReleasedEgp: 0 };
    }
    return this.releaseEscrowUseCase.releaseEligibleEscrows();
  }

  /**
   * تحرير ضمان حجز محدد يدوياً وبشكل فوري من قبل الإدارة العليا
   */
  @Post('escrow/release/:bookingId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Admin forced or early release of held escrow for a specific booking',
  })
  async releaseBookingEscrow(
    @CurrentUser() user: User,
    @Param('bookingId') bookingId: string,
  ) {
    if (!this.canAccessAdminFinances(user)) {
      throw new ForbiddenException('فقط الإدارة المالية أو العليا يمكنها تحرير الضمان يدوياً');
    }
    if (!this.releaseEscrowUseCase) {
      return { success: false, releasedAmount: 0 };
    }
    return this.releaseEscrowUseCase.releaseSingleBookingEscrow(bookingId, true);
  }

  /**
   * استرجاع القيود المحاسبية المزدوجة لحجز معين
   */
  @Get('booking/:bookingId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Get immutable Double-Entry LedgerEntry rows for a specific booking',
  })
  async getBookingLedger(
    @CurrentUser() user: User,
    @Param('bookingId') bookingId: string,
  ) {
    const entries = await this.getBookingLedgerUseCase.execute(bookingId);
    const isAdminFinance = this.canAccessAdminFinances(user);
    if (
      entries.length > 0 &&
      !isAdminFinance &&
      !entries.some((entry) => entry.userId === user.id)
    ) {
      throw new ForbiddenException(
        'غير مصرح لك بالاطلاع على القيود المالية لحجز لا يخصك',
      );
    }
    return isAdminFinance
      ? entries
      : entries.filter((entry) => entry.userId === user.id);
  }
}

// --- Merged from disputes.controller.ts ---

// --- Merged from disputes.dto.ts ---
export class ItemizedClaimInputDto {
  @ApiProperty({ example: 'إصلاح شاشة التلفزيون المكسورة' })
  @IsString()
  readonly itemAr!: string;

  @ApiProperty({ example: 1500 })
  @IsNumber()
  @Min(0)
  readonly estimatedEgp!: number;

  @ApiPropertyOptional({ example: 'تم إرفاق صورة الكسر وفاتورة الصيانة' })
  @IsOptional()
  @IsString()
  readonly notesAr?: string;
}

/**
 * كائن نقل البيانات لطلب فتح نزاع / تحرير محضر واقعة موجه.
 */
export class FileDisputeRequestDto {
  @ApiProperty({ example: '3a43695d-7521-4f3d-9d41-4775494d4d62' })
  @IsString()
  readonly bookingId!: string;

  @ApiPropertyOptional({
    example: 'PROPERTY_DAMAGE',
    description:
      'PROPERTY_DAMAGE | CONTRACT_BREACH | HANDOVER_ISSUE | NOT_AS_DESCRIBED | FINANCIAL_CLAIM | OTHER',
  })
  @IsOptional()
  @IsString()
  readonly incidentCategory?: string;

  @ApiPropertyOptional({ example: '2026-11-26T14:30:00.000Z' })
  @IsOptional()
  @IsString()
  readonly incidentOccurredAt?: string;

  @ApiPropertyOptional({ example: 'CHECKOUT_DAMAGE_CLAIM' })
  @IsOptional()
  @IsString()
  readonly reasonCode?: string;

  @ApiProperty({ example: 'تم إتلاف شاشة التلفزيون وكسر زجاج النافذة أثناء الإقامة' })
  @IsString()
  readonly description!: string;

  @ApiPropertyOptional({ type: [ItemizedClaimInputDto] })
  @IsOptional()
  @IsArray()
  readonly itemizedClaims?: ItemizedClaimInputDto[];

  @ApiPropertyOptional({
    type: [String],
    example: ['يُمنع التدخين نهائياً داخل الغرف', 'تسليم المفتاح قبل الساعة ١٢ ظهراً'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  readonly violatedHouseRules?: string[];

  @ApiPropertyOptional({ example: 500 })
  @IsOptional()
  @IsNumber()
  @Min(1)
  readonly claimedAmount?: number;

  @ApiPropertyOptional({ example: 500 })
  @IsOptional()
  @IsNumber()
  @Min(1)
  readonly claimedAmountEgp?: number;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  readonly evidenceImages?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  readonly evidencePhotos?: string[];

  @ApiPropertyOptional({ example: 'محضر رقم 4821 لسنة 2026 إداري الدقي' })
  @IsOptional()
  @IsString()
  readonly officialPoliceReportNumber?: string;

  @ApiPropertyOptional({ example: 'قسم شرطة الدقي — مديرية أمن الجيزة' })
  @IsOptional()
  @IsString()
  readonly officialPoliceStationAr?: string;

  @ApiPropertyOptional({ example: '2026-11-26' })
  @IsOptional()
  @IsString()
  readonly officialPoliceReportDate?: string;

  @ApiPropertyOptional({ example: 'رد الطرف المشكو في حقه على الواقعة' })
  @IsOptional()
  @IsString()
  readonly respondentDefenseAr?: string;
}

/**
 * كائن ربط أو تحديث رقم محضر الشرطة الرسمي / القسم / رد المشكو في حقه على سجل النزاع.
 */
export class UpdatePoliceReportDto {
  @ApiPropertyOptional({ example: '4821 لسنة 2026 إداري الدقي' })
  @IsOptional()
  @IsString()
  readonly officialPoliceReportNumber?: string;

  @ApiPropertyOptional({ example: 'قسم شرطة الدقي — الجيزة' })
  @IsOptional()
  @IsString()
  readonly officialPoliceStationAr?: string;

  @ApiPropertyOptional({ example: '2026-11-26' })
  @IsOptional()
  @IsString()
  readonly officialPoliceReportDate?: string;

  @ApiPropertyOptional({ example: 'رد ودفاع المشكو في حقه المسجل رسمياً' })
  @IsOptional()
  @IsString()
  readonly respondentDefenseAr?: string;
}

// --- Merged from disputes.controller.ts ---
function detectEvidenceMagicExtension(
  buf: Buffer,
): '.jpg' | '.png' | '.webp' | '.pdf' | '.mp4' | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return '.jpg';
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return '.png';
  }
  if (
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return '.webp';
  }
  if (buf.length >= 5 && buf.toString('ascii', 0, 5) === '%PDF-') {
    return '.pdf';
  }
  if (buf.length >= 12 && buf.toString('ascii', 4, 8) === 'ftyp') {
    return '.mp4';
  }
  return null;
}

/**
 * وحدة التحكم بإدارة النزاعات والتحكيم وتجميد أموال الضمان.
 */
@ApiTags('Disputes & Escrow Freeze Arbitration')
@Controller('disputes')
export class DisputesController {
  constructor(
    private readonly fileDisputeUseCase: FileDisputeUseCase,
    private readonly getDisputeByBookingUseCase: GetDisputeByBookingUseCase,
    private readonly updateDisputePoliceReportUseCase: UpdateDisputePoliceReportUseCase,
    @Optional() private readonly cloudStorageService?: CloudStorageService,
  ) {}

  /**
   * رفع ملف دليل (صورة/فيديو/مستند) وحساب بصمته الحقيقية SHA-256 فوراً من بايتات الملف.
   */
  @Post('evidence/upload')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
      required: ['file'],
    },
  })
  @ApiOperation({
    summary:
      'Upload a dispute evidence file, persist to disk, and immediately return its real SHA-256 byte fingerprint',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 25 * 1024 * 1024 },
      fileFilter: (_req: any, file: any, cb: any) => {
        const mime = String(file?.mimetype || '').toLowerCase();
        const ext = path.extname(file?.originalname || '').toLowerCase();
        const allowedExt = /^\.(jpg|jpeg|png|webp|pdf|mp4|mov)$/i.test(ext);
        const allowedMime =
          (mime.startsWith('image/') && !mime.includes('svg')) ||
          mime === 'application/pdf' ||
          mime.startsWith('video/');
        if (allowedExt || allowedMime) {
          cb(null, true);
        } else {
          cb(
            new BadRequestException(
              'نوع الملف غير مدعوم؛ يُسمح فقط برفع الصور أو ملفات PDF أو الفيديو كأدلة نزاع',
            ),
            false,
          );
        }
      },
    }),
  )
  async uploadEvidenceWithSha256(
    @CurrentUser() user: User,
    @UploadedFile()
    file: {
      buffer: Buffer;
      originalname: string;
      mimetype: string;
      size: number;
    },
  ) {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('يرجى اختيار ملف دليل صالح للرفع والتوثيق');
    }

    const detectedExt = detectEvidenceMagicExtension(file.buffer);
    if (!detectedExt) {
      throw new BadRequestException(
        'محتوى الملف المرفوع غير صالح أو مزيف (Magic Bytes Mismatch)؛ يُسمح فقط بملفات JPEG وPNG وWEBP وPDF وMP4 الحقيقية',
      );
    }

    const rawExt = path.extname(file.originalname || '').toLowerCase();
    if (rawExt) {
      const extMatchesDetected =
        (detectedExt === '.jpg' && (rawExt === '.jpg' || rawExt === '.jpeg')) ||
        (detectedExt === '.mp4' && (rawExt === '.mp4' || rawExt === '.mov')) ||
        rawExt === detectedExt;
      if (!extMatchesDetected) {
        throw new BadRequestException(
          'امتداد الملف لا يتطابق مع البصمة الحقيقية لمحتوى الملف (Spoofed File Extension)',
        );
      }
    }

    const digestSha256 = sha256Hex(file.buffer);
    const safeExt =
      detectedExt === '.mp4' && rawExt === '.mov'
        ? '.mov'
        : detectedExt === '.jpg' && rawExt === '.jpeg'
          ? '.jpeg'
          : detectedExt;
    const storedFileStem = `ev-${digestSha256.slice(0, 16)}-${Date.now().toString(36)}`;
    const storedFileName = `${storedFileStem}${safeExt}`;

    let resolvedEvidenceUrl = `/api/v1/disputes/evidence/${storedFileName}`;
    if (this.cloudStorageService?.isEnabled()) {
      const uploaded = await this.cloudStorageService.uploadBuffer(file.buffer, {
        folder: 'rahal/disputes',
        publicId: storedFileStem,
        resourceType: 'auto',
      });
      resolvedEvidenceUrl = uploaded.secureUrl;
    } else {
      const privateStorageRoot = path.resolve(
        process.env.PRIVATE_STORAGE_DIR || path.resolve(process.cwd(), 'private_storage'),
      );
      const evidenceDir = path.resolve(privateStorageRoot, 'evidence');
      await fs.promises.mkdir(evidenceDir, { recursive: true });
      const absPath = path.join(evidenceDir, storedFileName);
      await fs.promises.writeFile(absPath, file.buffer);
    }

    const roleUpper = String(user?.role || '').toUpperCase();
    const uploaderRole =
      roleUpper === 'SUPER_ADMIN'
        ? 'مشرف تحكيم'
        : roleUpper === 'HOST'
          ? 'مالك العقار'
          : 'المستأجر / النزيل';

    return {
      url: resolvedEvidenceUrl,
      fileName: file.originalname || storedFileName,
      storedFileName,
      mimeType: file.mimetype || 'application/octet-stream',
      sizeBytes: file.size || file.buffer.length,
      sha256: digestSha256,
      uploadedAtIso: new Date().toISOString(),
      uploaderRole,
      badgeAr: 'تم توثيق البصمة الرقمية للملف (SHA-256)',
    };
  }

  /**
   * تنزيل ملف دليل نزاع محمي للمستخدمين المصرح لهم فقط.
   */
  @Get('evidence/:filename')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary: 'Download protected dispute evidence file (authenticated)',
  })
  async getEvidenceFile(
    @CurrentUser() user: User,
    @Param('filename') rawFilename: string,
    @Res() res: Response,
  ) {
    if (!user) {
      throw new BadRequestException('يرجى تسجيل الدخول للوصول إلى ملفات الأدلة');
    }
    const safeName = path.basename(rawFilename);
    if (!/^[a-zA-Z0-9._-]+$/.test(safeName) || safeName === '.' || safeName === '..') {
      throw new BadRequestException('اسم ملف الدليل غير صالح');
    }
    await this.getDisputeByBookingUseCase.assertCanAccessEvidenceFile(
      safeName,
      user as any,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    if (safeName.toLowerCase().endsWith('.pdf')) {
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    }

    const privateStorageRoot = path.resolve(
      process.env.PRIVATE_STORAGE_DIR || path.resolve(process.cwd(), 'private_storage'),
    );
    const evidenceDir = path.resolve(privateStorageRoot, 'evidence');
    const absPath = path.resolve(evidenceDir, safeName);
    if (absPath.startsWith(evidenceDir + path.sep) && fs.existsSync(absPath)) {
      res.sendFile(absPath);
      return;
    }

    if (this.cloudStorageService?.isEnabled()) {
      const cloudUrl = await this.cloudStorageService.findAssetUrlByFilename(
        'rahal/disputes',
        safeName,
      );
      if (cloudUrl) {
        const streamed = await this.cloudStorageService.streamRemoteUrl(
          cloudUrl,
          res,
        );
        if (streamed) return;
      }
    }

    throw new BadRequestException('ملف الدليل غير موجود');
  }

  /**
   * ربط أو تحديث رقم محضر الشرطة الرسمي وتاريخه ورد الطرف المشكو في حقه على ملف النزاع.
   */
  @Patch(':id/police-report')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Attach or update Official Police Report Number, Police Station, Date, or Respondent Defense on a dispute dossier',
  })
  async updatePoliceReportMetadata(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() dto: UpdatePoliceReportDto,
  ) {
    return this.updateDisputePoliceReportUseCase.execute({
      disputeOrBookingId: id.trim(),
      actorId: user.id,
      actorRole: user.role,
      officialPoliceReportNumber: dto.officialPoliceReportNumber,
      officialPoliceStationAr: dto.officialPoliceStationAr,
      officialPoliceReportDate: dto.officialPoliceReportDate,
      respondentDefenseAr: dto.respondentDefenseAr,
    });
  }

  /**
   * رفع بلاغ نزاع رسمي وتجميد وديعة التأمين أو أموال الحجز وتصعيد البلاغ للمشرفين.
   */
  @Post('report')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'File a live-camera dispute, freeze booking escrow/deposit, and escalate to Super Admin',
  })
  async reportDispute(
    @CurrentUser() user: User,
    @Body() dto: FileDisputeRequestDto,
  ) {
    return this.fileDisputeUseCase.execute({
      bookingId: dto.bookingId.trim(),
      initiatorId: user.id,
      incidentCategory: dto.incidentCategory?.trim(),
      incidentOccurredAt: dto.incidentOccurredAt?.trim(),
      reasonCode: dto.reasonCode?.trim() || dto.incidentCategory?.trim() || 'PROPERTY_DAMAGE',
      description: dto.description.trim(),
      itemizedClaims: dto.itemizedClaims,
      violatedHouseRules: dto.violatedHouseRules,
      claimedAmount: dto.claimedAmount ?? dto.claimedAmountEgp,
      evidenceImages: dto.evidenceImages ?? dto.evidencePhotos,
      officialPoliceReportNumber: dto.officialPoliceReportNumber?.trim(),
      officialPoliceStationAr: dto.officialPoliceStationAr?.trim(),
      officialPoliceReportDate: dto.officialPoliceReportDate?.trim(),
      respondentDefenseAr: dto.respondentDefenseAr?.trim(),
    });
  }

  /**
   * استرجاع تفاصيل النزاع القائم لحجز محدد وبيانات المحضر المبدئية.
   */
  @Get('booking/:bookingId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Get dispute details and Egyptian Police Report forensic kit for a booking',
  })
  async getDisputeByBooking(
    @CurrentUser() user: User,
    @Param('bookingId') bookingId: string,
  ) {
    return this.getDisputeByBookingUseCase.execute(bookingId.trim(), user);
  }

  /**
   * توليد حقيبة محضر الشرطة والتقرير الجنائي الموثق بالأدلة والتوقيعات الرقمية لتقديمه للجهات الرسمية.
   */
  @Get('booking/:bookingId/police-report-kit')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Generate official Egyptian Police Report Forensic Kit from PostgreSQL Booking, KYC, Contract & Dispute records',
  })
  async getPoliceReportKit(
    @CurrentUser() user: User,
    @Param('bookingId') bookingId: string,
  ) {
    return this.getDisputeByBookingUseCase.getPoliceReportKit(
      bookingId.trim(),
      user,
    );
  }

  /**
   * البحث واسترجاع التقرير الجنائي ومحضر الشرطة والأدلة بواسطة الرقم المرجعي للمحضر (`EG-FORENSIC-...`, `RAHAL-FORENSIC-...`, `disp-...`, أو رقم الحجز).
   */
  @Get('reference/:refNumber')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Lookup full forensic police report kit, dispute timeline, parties & evidence photos by Reference Number',
  })
  async getDisputeByReferenceNumber(
    @CurrentUser() user: User,
    @Param('refNumber') refNumber: string,
  ) {
    return this.getDisputeByBookingUseCase.lookupByReferenceNumber(
      decodeURIComponent(refNumber).trim(),
      user,
    );
  }

  /**
   * التحقق من سلامة المستند أو البصمة الرقمية التشفيرية (SHA-256 Hash / Reference Verification).
   */
  @Get('verify-hash/:hash')
  @ApiOperation({
    summary:
      'Verify authenticity of a SHA-256 Document Hash, Contract Signature, Forensic Seal, or Reference Number',
  })
  async verifyDocumentHash(@Param('hash') hash: string) {
    return this.getDisputeByBookingUseCase.verifyCryptographicHash(
      decodeURIComponent(hash).trim(),
    );
  }

  /**
   * تحميل ملف PDF الرسمي لمحضر الشرطة والتقرير الجنائي الموثق بالأدلة والختم التشفيري.
   */
  @Get('booking/:bookingId/police-report.pdf')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Download official Forensic Police Report Kit as a binary PDF document',
  })
  async downloadPoliceReportPdf(
    @CurrentUser() user: User,
    @Param('bookingId') bookingId: string,
    @Res() res: Response,
  ) {
    const kit = await this.getDisputeByBookingUseCase.getPoliceReportKit(
      bookingId.trim(),
      user,
    );
    const safeRef = kit.reportNumber.replace(/[^a-zA-Z0-9_-]/g, '');
    const pdfBuffer = await buildPoliceReportPdfBuffer(kit);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeRef}.pdf"`,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', pdfBuffer.length);
    res.end(pdfBuffer);
  }

  /**
   * تحميل ملف PDF الرسمي لمحضر الشرطة بواسطة الرقم المرجعي للمحضر (`EG-FORENSIC-...`).
   */
  @Get('reference/:refNumber/police-report.pdf')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Download official Forensic Police Report Kit PDF by reference number',
  })
  async downloadPoliceReportPdfByRef(
    @CurrentUser() user: User,
    @Param('refNumber') refNumber: string,
    @Res() res: Response,
  ) {
    const kit = await this.getDisputeByBookingUseCase.lookupByReferenceNumber(
      decodeURIComponent(refNumber).trim(),
      user,
    );
    const safeRef = kit.reportNumber.replace(/[^a-zA-Z0-9_-]/g, '');
    const pdfBuffer = await buildPoliceReportPdfBuffer(kit);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeRef}.pdf"`,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', pdfBuffer.length);
    res.end(pdfBuffer);
  }
}

// --- Merged from verification.controller.ts ---

// --- Merged from verification.controller.ts ---
@ApiTags('Cryptographic Verification & Audit Trail (SHA-256)')
@Controller('verification')
export class VerificationController {
  constructor(
    private readonly lookupCryptographicHashUseCase: LookupCryptographicHashUseCase,
    private readonly verifyUploadedFileIntegrityUseCase: VerifyUploadedFileIntegrityUseCase,
  ) {}

  /**
   * البحث والتحقق من صحة بصمة SHA-256 أو رقم محضر الشرطة أو توقيع العقد.
   */
  @Get('lookup')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiQuery({
    name: 'hash',
    required: false,
    description:
      'Full or prefix SHA-256 hash (Contract, Evidence Seal, Renter/Owner Signature, Evidence File)',
  })
  @ApiQuery({
    name: 'q',
    required: false,
    description: 'Universal search string (SHA-256 hash, Booking ID, Dispute ID, or Police Report Reference)',
  })
  @ApiQuery({
    name: 'ref',
    required: false,
    description: 'Police Report Reference Number (e.g., EG-FORENSIC-2026-A91B4C)',
  })
  @ApiOperation({
    summary:
      'Lookup and cryptographically verify any Contract Hash, Evidence Seal, Signature Hash, Dispute ID, or Police Report Number',
  })
  async lookupHash(
    @CurrentUser() user: User,
    @Query('q') q?: string,
    @Query('hash') hash?: string,
    @Query('ref') ref?: string,
  ) {
    return this.lookupCryptographicHashUseCase.execute(
      q || hash || ref || '',
      {
        id: user?.id,
        role: user?.role,
        adminRoleTier: user?.adminRoleTier,
      },
    );
  }

  /**
   * فحص سلامة ملف دليل أو وثيقة PDF مرفوعة بحساب بصمتها SHA-256 ومقارنتها بسجلات قاعدة البيانات.
   */
  @Post('verify-file')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
      },
      required: ['file'],
    },
  })
  @ApiOperation({
    summary:
      'Compute live SHA-256 digest of an uploaded evidence photo or PDF document and verify against stored records (AUTHENTIC_MATCH vs TAMPERED_OR_UNKNOWN)',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 25 * 1024 * 1024 },
    }),
  )
  async verifyFile(
    @CurrentUser() user: User,
    @UploadedFile()
    file: {
      buffer: Buffer;
      originalname: string;
      mimetype: string;
      size: number;
    },
  ) {
    return this.verifyUploadedFileIntegrityUseCase.execute(file, {
      id: user?.id,
      role: user?.role,
      adminRoleTier: user?.adminRoleTier,
    });
  }
}

// --- Admin Treasury, Disputes Arbitration, Payouts, Deposits & Audit Controller ---
@ApiTags('Super Admin Treasury, Disputes & Audit')
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard, AdminRoleGuard)
@Roles(UserRole.SUPER_ADMIN)
@ApiBearerAuth('firebase-jwt')
export class AdminTreasuryController {
  constructor(
    private readonly resolveDisputeUseCase: ResolveDisputeUseCase,
    private readonly approvePayoutRequestUseCase: ApprovePayoutRequestUseCase,
  ) {}

  /**
   * استرجاع النزاعات المفتوحة والمنتهية مع صور وأدلة المعاينة الحية والبحث ببصمات SHA-256
   */
  @Get('disputes')
  @ApiQuery({ name: 'search', required: false, description: 'Filter by SHA-256 hash, police report number, or party name' })
  @ApiQuery({ name: 'q', required: false, description: 'Alias for search' })
  @ApiOperation({
    summary:
      'List open and resolved disputes with live camera evidence URLs, filterable by SHA-256 hash or Police Report Number',
  })
  async listDisputes(
    @Query('search') search?: string,
    @Query('q') q?: string,
  ) {
    return this.resolveDisputeUseCase.listDisputes(search || q);
  }



  /**
   * استرجاع كافة العقود الرقمية المسجلة وبصماتها التشفيرية مع البحث ببصمة SHA-256 أو رقم المحضر
   */
  @Get('contracts')
  @ApiQuery({ name: 'search', required: false, description: 'Filter contracts by SHA-256 hash prefix/full hash, booking ID, or party' })
  @ApiQuery({ name: 'q', required: false, description: 'Alias for search' })
  @ApiOperation({
    summary:
      'List all Digital Contracts with SHA-256 hashes and signature digests, filterable by hash prefix/full hash or party',
  })
  async listContracts(
    @Query('search') search?: string,
    @Query('q') q?: string,
  ) {
    return this.resolveDisputeUseCase.listContracts(search || q);
  }



  /**
   * استرجاع ملف نزاع أو مطالبة تأمين واحدة بكامل تفاصيلها لصفحة الفصل المستقلة
   */
  @Get('disputes/:id')
  @ApiOperation({
    summary: 'Get full single dispute or deposit claim case details for dedicated arbitration view',
  })
  async getDisputeById(@Param('id') id: string) {
    return this.resolveDisputeUseCase.getDisputeById(id);
  }



  /**
   * إصدار حكم تحكيمي نهائي وملزم لفض النزاع وتسوية الأموال
   */
  @Patch('disputes/:id/resolve')
  @ApiOperation({
    summary:
      '1-Click binding arbitration (FULL_REFUND_TO_GUEST, RELEASE_TO_HOST, SPLIT_50_50) settling frozen funds in LedgerEntry',
  })
  async resolveDispute(
    @CurrentUser() admin: User,
    @Param('id') id: string,
    @Body() dto: ResolveDisputeDto,
  ) {
    const mappedType: DisputeResolutionType =
      dto.resolutionType ||
      (dto.resolutionAction === 'refund_to_guest'
        ? DisputeResolutionType.FULL_REFUND_TO_GUEST
        : dto.resolutionAction === 'pay_host_damages'
          ? DisputeResolutionType.RELEASE_TO_HOST
          : DisputeResolutionType.SPLIT_50_50);

    return this.resolveDisputeUseCase.resolve({
      actorId: admin.id,
      disputeId: id,
      resolutionType: mappedType,
      adminNotes: dto.adminNotes || dto.resolutionNotes,
      hostAwardAmountEgp: dto.hostAwardAmountEgp,
      guestRefundAmountEgp: dto.guestRefundAmountEgp,
    });
  }



  /**
   * مراجعة قيود دفتر الأستاذ المحاسبي وطلبات سحب المضيفين (إنستاباي / فودافون كاش)
   */
  @Get('finances/ledger')
  @ApiOperation({
    summary:
      'Audit Double-Entry LedgerEntry rows and Host PayoutRequests (InstaPay / Vodafone Cash)',
  })
  async getFinancialLedger() {
    return this.approvePayoutRequestUseCase.getFinancialLedger();
  }



  /**
   * استرجاع قائمة طلبات السحب المالي لجميع المضيفين
   */
  @Get('payouts')
  @ApiOperation({
    summary: 'List all host payout requests with their statuses and details',
  })
  async listPayouts() {
    const ledger = await this.approvePayoutRequestUseCase.getFinancialLedger();
    return ledger.payoutRequests;
  }



  /**
   * الموافقة السريعة على طلب سحب وتوثيق رقم المعاملة وإيصال التحويل
   */
  @Patch('payouts/:id/approve')
  @ApiOperation({
    summary: 'Approve host payout request, record transactionRef/receipt, and increment withdrawnBalance',
  })
  async approvePayout(
    @CurrentUser() admin: User,
    @Param('id') id: string,
    @Body() dto: DecidePayoutDto,
  ) {
    return this.approvePayoutRequestUseCase.decidePayout({
      actorId: admin.id,
      payoutId: id,
      decision: 'APPROVE',
      adminNotes: dto.adminNotes || dto.notes || dto.reason,
      transactionRef: dto.transactionRef,
      receiptUrl: dto.receiptUrl,
    });
  }



  /**
   * رفض طلب سحب وإعادة الأموال فوراً إلى رصيد محفظة المضيف المتاح
   */
  @Patch('payouts/:id/reject')
  @ApiOperation({
    summary: 'Reject host payout request and auto-refund funds back to host available wallet balance',
  })
  async rejectPayout(
    @CurrentUser() admin: User,
    @Param('id') id: string,
    @Body() dto: DecidePayoutDto,
  ) {
    return this.approvePayoutRequestUseCase.decidePayout({
      actorId: admin.id,
      payoutId: id,
      decision: 'REJECT',
      adminNotes:
        dto.adminNotes || dto.notes || dto.rejectionReason || dto.reason,
    });
  }



  /**
   * استرجاع مطالبات التأمين المالي المقدمة من المضيفين
   */
  @Get('deposits/claims')
  @ApiOperation({
    summary: 'List all security deposit damage claims filed by hosts',
  })
  async listDepositClaims() {
    return this.approvePayoutRequestUseCase.listDepositClaims();
  }



  /**
   * الفصل في مطالبة تأمين وتحديد مبالغ التعويض للمضيف أو الاسترداد للنزيل
   */
  @Patch('deposits/claims/:id/resolve')
  @ApiOperation({
    summary: 'Resolve security deposit damage claim (award host, partial settlement, or refund guest)',
  })
  async resolveDepositClaim(
    @CurrentUser() admin: User,
    @Param('id') id: string,
    @Body() dto: ResolveDepositClaimDto,
  ) {
    return this.approvePayoutRequestUseCase.resolveDepositClaim({
      actorId: admin.id,
      claimId: id,
      decision: dto.decision || dto.resolution || 'PARTIAL_SETTLEMENT',
      resolvedAmountEgp: dto.resolvedAmountEgp ?? dto.approvedHostAmountEgp,
      adminNotes: dto.adminNotes || dto.resolutionNotes,
    });
  }



  /**
   * استرجاع قائمة طلبات إيداع وشحن المحافظ المقدمة من المستخدمين
   */
  @Get('deposits')
  @ApiOperation({
    summary: 'List all wallet deposit requests awaiting or completed by finance admin',
  })
  async listDeposits() {
    return this.approvePayoutRequestUseCase.listDeposits();
  }



  /**
   * قبول طلب إيداع وإضافة الرصيد فعلياً لمحفظة المستخدم مع تسجيل قيد Ledger و AuditLog
   */
  @Patch('deposits/:id/approve')
  @ApiOperation({
    summary: 'Approve wallet deposit request, credit user availableWalletBalance, and log ledger/audit entries',
  })
  async approveDeposit(
    @CurrentUser() admin: User,
    @Param('id') id: string,
    @Body() dto: DecidePayoutDto,
  ) {
    return this.approvePayoutRequestUseCase.decideDeposit({
      actorId: admin.id,
      depositId: id,
      decision: 'APPROVE',
      adminNotes: dto.adminNotes || dto.notes || dto.reason,
      transactionRef: dto.transactionRef,
    });
  }



  /**
   * رفض طلب إيداع بدون تعديل رصيد المستخدم وتوثيق القرار في السجل المالي
   */
  @Patch('deposits/:id/reject')
  @ApiOperation({
    summary: 'Reject wallet deposit request without modifying balance and log decision',
  })
  async rejectDeposit(
    @CurrentUser() admin: User,
    @Param('id') id: string,
    @Body() dto: DecidePayoutDto,
  ) {
    return this.approvePayoutRequestUseCase.decideDeposit({
      actorId: admin.id,
      depositId: id,
      decision: 'REJECT',
      adminNotes:
        dto.adminNotes || dto.notes || dto.rejectionReason || dto.reason,
    });
  }



  /**
   * استرجاع المحادثات والرسائل المعلقة والمحجوبة بجدار الحماية لمنع التواصل الخارجي
   */
  @Get('inquiries/flagged')
  @ApiOperation({
    summary:
      'List pre-booking chat messages blocked by the Egyptian Phone & WhatsApp Regex Firewall',
  })
  async listFlaggedInquiries() {
    return this.approvePayoutRequestUseCase.listFlaggedInquiries();
  }



  /**
   * استرجاع كامل سياق المحادثة بين المرسل والمستقبل على وحدة سكنية للإدارة
   */
  @Get('inquiries/thread')
  @ApiQuery({ name: 'propertyId', required: true, description: 'Target property UUID' })
  @ApiQuery({ name: 'senderId', required: false, description: 'Sender user UUID' })
  @ApiQuery({ name: 'guestId', required: false, description: 'Guest user UUID (alias for senderId)' })
  @ApiQuery({ name: 'receiverId', required: false, description: 'Receiver user UUID' })
  @ApiOperation({
    summary: 'Get full inquiry conversation thread context for admin moderation',
  })
  async getInquiryThread(
    @Query('propertyId') propertyId: string,
    @Query('senderId') senderId?: string,
    @Query('guestId') guestId?: string,
    @Query('receiverId') receiverId?: string,
  ) {
    return this.approvePayoutRequestUseCase.getInquiryThreadContext(
      propertyId,
      (senderId || guestId || '').trim(),
      receiverId,
    );
  }



  /**
   * اتخاذ إجراء إداري فوري على تنبيه محادثة أو تعليق محظور
   */
  @Patch('inquiries/flagged/:id/action')
  @ApiOperation({
    summary:
      'Take moderation action on a flagged inquiry/comment alert (review, dismiss, warn user, suspend user or listing)',
  })
  async takeFlaggedInquiryAction(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() dto: FlaggedInquiryActionDto,
  ) {
    const actorPerms = resolveEffectiveAdminPermissions(
      (user as any).adminRoleTier,
      (user as any).adminPermissions,
    );
    const rawTier = String((user as any).adminRoleTier || '').toLowerCase();
    const isRootSuperAdmin =
      user.role === UserRole.SUPER_ADMIN &&
      (!rawTier || rawTier === 'super_admin') &&
      actorPerms.includes('manage_staff');

    return this.approvePayoutRequestUseCase.takeFlaggedInquiryAction({
      actorId: user.id,
      actorPerms,
      isRootSuperAdmin,
      inquiryId: id,
      action: dto.action,
      notes: dto.notes,
    });
  }



  /**
   * استرجاع سجلات التدقيق الرقابي غير القابلة للتعديل
   */
  @Get('audit-logs')
  @ApiOperation({ summary: 'List immutable AuditLog records across modules' })
  async listAuditLogs() {
    return this.approvePayoutRequestUseCase.listAuditLogs();
  }


}
