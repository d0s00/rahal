import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Header, Inject, NotFoundException, Param, Patch, Post, Put, Query, Req, UploadedFile, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiProperty, ApiPropertyOptional, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CreatePropertyCommentUseCase, CreatePropertyUseCase, DeletePropertyUseCase, EGYPTIAN_GOVERNORATES_REGISTRY, EGYPTIAN_LANDMARKS_REGISTRY, GetPlatformMetadataUseCase, GetPropertyByIdUseCase, ListHostPropertiesUseCase, ListPropertyCommentsUseCase, ManagePropertyAvailabilityUseCase, PLATFORM_AMENITIES_REGISTRY, SearchPropertiesUseCase, UpdatePropertyUseCase } from './properties_discovery.service';
import { AllowedGender, RentalMode, TargetAudience, UnitType, User } from '@prisma/client';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsEnum, IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { emptyOrNanToUndefined, emptyToUndefined, resolvePublicAssetUrl, trimString } from '../../common/utils/common.utils';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { Request } from 'express';
import { CurrentUser } from '../../common/decorators/auth.decorators';
import { JwtAuthGuard, OptionalJwtAuthGuard, VerifiedUserGuard } from '../../common/guards/auth.guards';
import { DiskStorageService } from '../../common/storage/storage.module';

// --- Merged from meta.controller.ts ---
// --- Merged from meta.controller.ts ---
/**
 * فئة متحكم البيانات الوصفية والمحتوى العام.
 */
@ApiTags('Platform Metadata & Dynamic Content')
@Controller('meta')
export class MetaController {
  constructor(
    private readonly getPlatformMetadataUseCase: GetPlatformMetadataUseCase,
  ) {}

  /**
   * استرجاع المحتوى التفاعلي والديناميكي للصفحة الرئيسية (Hero، المقاييس الحية، الأدوار، وبرامج التكافل).
   */
  @Get('landing-content')
  @ApiOperation({
    summary:
      'Get dynamic content for the landing page (Hero, Real-Time Stats, CSR, FAQs, Guarantees)',
  })
  async getLandingContent() {
    return this.getPlatformMetadataUseCase.getLandingContent();
  }

  /**
   * استرجاع برامج الدعم والمسؤولية المجتمعية الطبية والتعليمية.
   */
  @Get('csr-programs')
  @Header('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400')
  @ApiOperation({ summary: 'List CSR medical & educational discount partner programs' })
  async listCsrPrograms() {
    return this.getPlatformMetadataUseCase.listCsrPrograms();
  }

  /**
   * استرجاع كافة خيارات الفلترة وإضافة العقارات (المحافظات، المعالم، أنواع الوحدات، الفئات، والمرافق).
   */
  @Get('options')
  @Header('Cache-Control', 'public, max-age=60, stale-while-revalidate=120')
  @ApiOperation({
    summary:
      'Get all dynamic filter & creation options (governorates, landmarks, unitTypes, allowedGenders, amenities)',
  })
  async getOptions() {
    return this.getPlatformMetadataUseCase.getOptions();
  }
}

// --- Merged from properties.controller.ts ---
// --- Merged from properties.dto.ts ---
/**
 * كائن نقل البيانات لطلب إنشاء عقار جديد مع التحقق من صحة المدخلات والإحداثيات.
 */
export class CreatePropertyRequestDto {
  @ApiProperty()
  @Transform(({ value }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  readonly title!: string;

  @ApiProperty()
  @Transform(({ value }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  readonly description!: string;

  @ApiPropertyOptional({ enum: UnitType })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsEnum(UnitType)
  readonly unitType?: UnitType;

  @ApiProperty()
  @Transform(({ value }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  readonly governorate!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly safeZoneName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(-90)
  @Max(90)
  readonly latitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(-90)
  @Max(90)
  readonly exactLat?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(-90)
  @Max(90)
  readonly approxLat?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(-180)
  @Max(180)
  readonly longitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(-180)
  @Max(180)
  readonly exactLng?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(-180)
  @Max(180)
  readonly approxLng?: number;

  @ApiProperty()
  @Transform(({ value }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  readonly exactAddress!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  readonly floorNumber?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly hasElevator?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(1)
  readonly maxOccupants?: number;

  @ApiPropertyOptional({ enum: AllowedGender })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsEnum(AllowedGender)
  readonly allowedGender?: AllowedGender;

  @ApiPropertyOptional({ enum: RentalMode })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsEnum(RentalMode)
  readonly rentalMode?: RentalMode;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(1)
  @Max(20)
  readonly totalRooms?: number;

  @ApiPropertyOptional({ type: [Object] })
  @IsOptional()
  @IsArray()
  readonly roomDetails?: Array<{ labelAr: string; nightlyPrice?: number; bedsCount?: number }>;

  @ApiPropertyOptional({ enum: TargetAudience })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsEnum(TargetAudience)
  readonly targetAudience?: TargetAudience;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  readonly customOwnerRules?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly hasHallCamera?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly antiSurveillancePledge?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  readonly amenities?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  readonly houseRules?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(1)
  readonly nightlyPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(1)
  readonly basePricePerNight?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(1)
  readonly basePricePerNightEgp?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(0)
  readonly securityDeposit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(0)
  readonly securityDepositAmount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly isCsrSupported?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  readonly images?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly verificationVideoKey?: string;
}

/**
 * كائن نقل البيانات لطلب تعديل بيانات عقار سكني قائم وموقعه وصوره.
 */
export class UpdatePropertyRequestDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly description?: string;

  @ApiPropertyOptional({ enum: UnitType })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsEnum(UnitType)
  readonly unitType?: UnitType;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly governorate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly safeZoneName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(-90)
  @Max(90)
  readonly latitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(-90)
  @Max(90)
  readonly exactLat?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(-90)
  @Max(90)
  readonly approxLat?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(-180)
  @Max(180)
  readonly longitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(-180)
  @Max(180)
  readonly exactLng?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(-180)
  @Max(180)
  readonly approxLng?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly exactAddress?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  readonly floorNumber?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly hasElevator?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(1)
  readonly maxOccupants?: number;

  @ApiPropertyOptional({ enum: AllowedGender })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsEnum(AllowedGender)
  readonly allowedGender?: AllowedGender;

  @ApiPropertyOptional({ enum: RentalMode })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsEnum(RentalMode)
  readonly rentalMode?: RentalMode;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(1)
  @Max(20)
  readonly totalRooms?: number;

  @ApiPropertyOptional({ type: [Object] })
  @IsOptional()
  @IsArray()
  readonly roomDetails?: Array<{ labelAr: string; nightlyPrice?: number; bedsCount?: number }>;

  @ApiPropertyOptional({ enum: TargetAudience })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsEnum(TargetAudience)
  readonly targetAudience?: TargetAudience;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  readonly customOwnerRules?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly hasHallCamera?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly antiSurveillancePledge?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  readonly amenities?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  readonly houseRules?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(1)
  readonly nightlyPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(1)
  readonly basePricePerNight?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(1)
  readonly basePricePerNightEgp?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(0)
  readonly securityDeposit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(0)
  readonly securityDepositAmount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly isCsrSupported?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly isPaused?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly status?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  readonly images?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly verificationVideoKey?: string;
}

/**
 * كائن نقل البيانات لمعايير استعلام والبحث عن العقارات مع التصفية والتقسيم والترتيب الجغرافي.
 */
export class SearchPropertiesQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly governorate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly searchQuery?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly q?: string;

  @ApiPropertyOptional({ enum: UnitType })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsEnum(UnitType)
  readonly unitType?: UnitType;

  @ApiPropertyOptional({ enum: AllowedGender })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsEnum(AllowedGender)
  readonly allowedGender?: AllowedGender;

  @ApiPropertyOptional({ enum: TargetAudience })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsEnum(TargetAudience)
  readonly targetAudience?: TargetAudience;

  @ApiPropertyOptional({ enum: RentalMode })
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsEnum(RentalMode)
  readonly rentalMode?: RentalMode;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  readonly minPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  readonly minPricePerNight?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  readonly maxPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  readonly maxPricePerNight?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly amenity?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly sortBy?: string;

  @ApiPropertyOptional()
  @IsOptional()
  readonly hasElevator?: string | boolean;

  @ApiPropertyOptional()
  @IsOptional()
  readonly isCsrSupported?: string | boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(-90)
  @Max(90)
  readonly latitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(-90)
  @Max(90)
  readonly exactLat?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(-90)
  @Max(90)
  readonly approxLat?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(-180)
  @Max(180)
  readonly longitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(-180)
  @Max(180)
  readonly exactLng?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(-180)
  @Max(180)
  readonly approxLng?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  readonly radiusMeters?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly checkInDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly checkOutDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  readonly limit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  readonly page?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly excludeHostId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly viewerUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly currentUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly guestGender?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly guestType?: string;
}

/**
 * كائن نقل البيانات لطلب كتابة تعليق أو إضافة رد وتقييم على عقار.
 */
export class CreatePropertyCommentRequestDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly content?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly commentText?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => emptyToUndefined(value))
  @IsString()
  readonly parentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value, obj, key }) => emptyOrNanToUndefined(value, obj?.[key]))
  @IsNumber()
  @Min(1)
  @Max(5)
  readonly rating?: number;
}

export class SetAvailabilityBlockDto {
  @ApiProperty({ type: [String], example: ['2026-12-10', '2026-12-11'] })
  @IsArray()
  @ArrayMaxSize(366)
  @IsDateString({}, { each: true })
  readonly dates!: string[];

  @ApiPropertyOptional({ enum: ['BLOCKED_BY_HOST', 'AVAILABLE'] })
  @IsOptional()
  @IsIn(['BLOCKED_BY_HOST', 'AVAILABLE'])
  readonly status?: 'BLOCKED_BY_HOST' | 'AVAILABLE';
}

// --- Merged from properties.controller.ts ---
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { diskStorage, memoryStorage } = require('multer') as {
  diskStorage: (opts: any) => any;
  memoryStorage: () => any;
};

function hasValidImageMagicBytes(buf: Buffer): boolean {
  if (!buf || buf.length < 4) return false;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return true;
  }
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38
  ) {
    return true;
  }
  if (
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return true;
  }
  if (
    buf.length >= 12 &&
    (buf.toString('ascii', 4, 12) === 'ftypavif' ||
      buf.toString('ascii', 4, 12) === 'ftypavis')
  ) {
    return true;
  }
  return false;
}

function hasValidVideoBufferMagicBytes(buf: Buffer): boolean {
  if (!buf || buf.length < 4) return false;
  if (
    buf.length >= 12 &&
    buf[4] === 0x66 &&
    buf[5] === 0x74 &&
    buf[6] === 0x79 &&
    buf[7] === 0x70
  ) {
    return true;
  }
  if (
    buf[0] === 0x1a &&
    buf[1] === 0x45 &&
    buf[2] === 0xdf &&
    buf[3] === 0xa3
  ) {
    return true;
  }
  if (
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 11) === 'AVI'
  ) {
    return true;
  }
  return false;
}

function hasValidVideoMagicBytes(filePath: string): boolean {
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, buf, 0, 12, 0);
    if (bytesRead < 4) return false;
    if (
      bytesRead >= 12 &&
      buf[4] === 0x66 &&
      buf[5] === 0x74 &&
      buf[6] === 0x79 &&
      buf[7] === 0x70
    ) {
      return true;
    }
    if (
      buf[0] === 0x1a &&
      buf[1] === 0x45 &&
      buf[2] === 0xdf &&
      buf[3] === 0xa3
    ) {
      return true;
    }
    if (
      bytesRead >= 12 &&
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 11) === 'AVI'
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close error
      }
    }
  }
}

/**
 * وحدة التحكم الرئيسية بالعقارات وخريطة الخصوصية المكانية.
 */
@ApiTags('Properties & 500m Spatial Privacy Map')
@Controller('properties')
export class PropertiesController {
  constructor(
    private readonly createPropertyUseCase: CreatePropertyUseCase,
    private readonly searchPropertiesUseCase: SearchPropertiesUseCase,
    private readonly getPropertyByIdUseCase: GetPropertyByIdUseCase,
    private readonly listHostPropertiesUseCase: ListHostPropertiesUseCase,
    private readonly updatePropertyUseCase: UpdatePropertyUseCase,
    private readonly deletePropertyUseCase: DeletePropertyUseCase,
    private readonly listPropertyCommentsUseCase: ListPropertyCommentsUseCase,
    private readonly createPropertyCommentUseCase: CreatePropertyCommentUseCase,
    private readonly managePropertyAvailabilityUseCase: ManagePropertyAvailabilityUseCase,
    private readonly diskStorageService: DiskStorageService,
  ) {}

  /**
   * استخراج معرف المستخدم المشاهد من ترويسة الطلب أو المعايير للتعامل مع استثناءات الحجب والملكية.
   */
  private extractViewerUserId(
    _query: SearchPropertiesQueryDto,
    req?: Request,
  ): string | undefined {
    // Security: ONLY trust the cryptographically verified JWT user (req.user.id).
    // Never accept unauthenticated X-User-Id headers or query parameters.
    const authUserId = (req as { user?: { id?: string } })?.user?.id;
    return authUserId && authUserId.trim() ? authUserId.trim() : undefined;
  }

  /**
   * استرجاع قائمة العقارات النشطة المعتمدة مع تشويش الإحداثيات بقطر 500م وتطبيق معايير التصفية.
   */
  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary:
      'Search active properties with 500m coordinate obfuscation and availability filtering',
  })
  async listProperties(
    @Query() query: SearchPropertiesQueryDto,
    @Req() req?: Request,
  ) {
    const effectiveUserId = this.extractViewerUserId(query, req);
    const resolvedLat = query.latitude ?? query.exactLat ?? query.approxLat;
    const resolvedLng = query.longitude ?? query.exactLng ?? query.approxLng;
    const validSort =
      query.sortBy === 'price_asc' ||
      query.sortBy === 'price_desc' ||
      query.sortBy === 'nearest' ||
      query.sortBy === 'newest' ||
      query.sortBy === 'rating' ||
      query.sortBy === 'relevance'
        ? query.sortBy
        : undefined;

    const rawExclude = String(query.excludeHostId || '').trim();
    const excludeHostUuid =
      rawExclude.toLowerCase() === 'true'
        ? effectiveUserId
        : /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawExclude)
          ? rawExclude
          : undefined;
    return this.searchPropertiesUseCase.execute({
      governorate: query.governorate,
      searchQuery: query.searchQuery || query.q,
      unitType: query.unitType,
      allowedGender: query.allowedGender,
      targetAudience: query.targetAudience,
      rentalMode: query.rentalMode,
      minPrice: query.minPrice ?? query.minPricePerNight,
      maxPrice: query.maxPrice ?? query.maxPricePerNight,
      hasElevator:
        query.hasElevator === true || query.hasElevator === 'true'
          ? true
          : undefined,
      isCsrSupported:
        query.isCsrSupported === true || query.isCsrSupported === 'true'
          ? true
          : undefined,
      amenity: query.amenity,
      sortBy: validSort,
      latitude:
        resolvedLat !== undefined && Number.isFinite(Number(resolvedLat))
          ? Number(resolvedLat)
          : undefined,
      longitude:
        resolvedLng !== undefined && Number.isFinite(Number(resolvedLng))
          ? Number(resolvedLng)
          : undefined,
      radiusMeters: query.radiusMeters ? Number(query.radiusMeters) : undefined,
      checkInDate: query.checkInDate ? new Date(query.checkInDate) : undefined,
      checkOutDate: query.checkOutDate
        ? new Date(query.checkOutDate)
        : undefined,
      limit: query.limit ? Math.min(100, Math.max(1, Number(query.limit))) : 30,
      page: query.page ? Math.max(1, Number(query.page)) : 1,
      excludeHostId: excludeHostUuid,
      viewerUserId: effectiveUserId,
      guestGender: query.guestGender,
      guestType: query.guestType,
    });
  }

  /**
   * استرجاع قائمة العقارات التابعة للمضيف المصادق حالياً لمنع التلاعب وتزييف الهوية.
   */
  @Get('host/my')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary: 'List properties owned by the authenticated Host (Anti-Spoofing)',
  })
  async listMyProperties(@CurrentUser() user: User) {
    return this.listHostPropertiesUseCase.execute(user.id);
  }

  /**
   * استرجاع تفاصيل عقار محدد مع الإحداثيات المشوشة وتقويم التوفر.
   */
  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary:
      'Get property details with obfuscated coordinates and availability calendar (supports Admin/Owner preview)',
  })
  async getPropertyById(@Param('id') id: string, @Req() req?: Request) {
    const reqUser = (req as { user?: { id?: string; role?: string } })?.user;
    const viewerUserId = reqUser?.id || this.extractViewerUserId({}, req);
    return this.getPropertyByIdUseCase.execute(id, viewerUserId, reqUser?.role);
  }

  /**
   * إنشاء عقار سكني جديد مع حفظ الصور وتشفير العنوان بالعقود الرقمية وتشويش الإحداثيات بقطر 500م.
   */
  @Post()
  @UseGuards(JwtAuthGuard, VerifiedUserGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Create a new property with DiskStorage multi-photo upload, AES-256-GCM address encryption, and 500m coordinate obfuscation',
  })
  async createProperty(
    @CurrentUser() user: User,
    @Body() dto: CreatePropertyRequestDto,
  ) {
    const nightlyPrice = dto.nightlyPrice ?? dto.basePricePerNight ?? dto.basePricePerNightEgp;
    if (nightlyPrice === undefined || nightlyPrice === null || nightlyPrice <= 0) {
      throw new BadRequestException('Valid nightly price in EGP is required');
    }

    const rawLat = dto.latitude ?? dto.exactLat ?? dto.approxLat;
    const rawLng = dto.longitude ?? dto.exactLng ?? dto.approxLng;
    const govNeedle = dto.governorate.trim().toLowerCase();
    const matchedGov = EGYPTIAN_GOVERNORATES_REGISTRY.find(
      (g) =>
        g.nameEn.toLowerCase() === govNeedle ||
        g.nameAr.trim() === dto.governorate.trim() ||
        g.id.toLowerCase() === govNeedle,
    );

    let latitude: number;
    let longitude: number;
    if (rawLat === undefined && rawLng === undefined) {
      latitude = matchedGov?.latitude ?? 30.0444;
      longitude = matchedGov?.longitude ?? 31.2357;
    } else if (
      rawLat === undefined ||
      rawLng === undefined ||
      !Number.isFinite(rawLat) ||
      !Number.isFinite(rawLng)
    ) {
      throw new BadRequestException(
        'Valid geographical coordinates (latitude and longitude) are required',
      );
    } else {
      latitude = rawLat;
      longitude = rawLng;
    }

    return this.createPropertyUseCase.execute({
      hostId: user.id,
      hostIsKycVerified: user.isKycVerified,
      hostTrustScore: Number(user.trustScore),
      title: dto.title,
      description: dto.description,
      unitType: dto.unitType || UnitType.entire_apartment,
      governorate: dto.governorate,
      city: dto.city ?? matchedGov?.nameAr ?? dto.governorate,
      safeZoneName: dto.safeZoneName ?? dto.city ?? matchedGov?.nameAr ?? dto.governorate,
      latitude,
      longitude,
      exactAddress: dto.exactAddress,
      floorNumber: dto.floorNumber,
      hasElevator: dto.hasElevator,
      maxOccupants: dto.maxOccupants,
      allowedGender: dto.allowedGender,
      rentalMode: dto.rentalMode,
      totalRooms: dto.totalRooms,
      roomDetails: dto.roomDetails,
      targetAudience: dto.targetAudience,
      customOwnerRules: dto.customOwnerRules,
      hasHallCamera: dto.hasHallCamera,
      antiSurveillancePledge: dto.antiSurveillancePledge,
      amenities: dto.amenities,
      houseRules: dto.houseRules,
      nightlyPrice,
      securityDeposit:
        dto.securityDeposit ?? dto.securityDepositAmount ?? 0,
      isCsrSupported: dto.isCsrSupported,
      images: dto.images,
      verificationVideoKey: dto.verificationVideoKey,
    });
  }

  /**
   * تحديث بيانات العقار وصوره أو حالته (PATCH) مع التحقق من ملكية المضيف أو صلاحيات الإدارة.
   */
  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Update property details and disk photos (Ownership verified via JWT)',
  })
  async updatePropertyPatch(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() dto: UpdatePropertyRequestDto,
  ) {
    const effectiveIsActive =
      dto.isActive !== undefined
        ? dto.isActive
        : dto.isPaused !== undefined
          ? !dto.isPaused
          : dto.status !== undefined
            ? dto.status.toUpperCase() === 'ACTIVE'
            : undefined;

    return this.updatePropertyUseCase.execute({
      propertyId: id,
      actorId: user.id,
      actorRole: user.role,
      title: dto.title,
      description: dto.description,
      unitType: dto.unitType,
      governorate: dto.governorate,
      city: dto.city,
      safeZoneName: dto.safeZoneName,
      exactAddress: dto.exactAddress,
      latitude: dto.exactLat ?? dto.latitude,
      longitude: dto.exactLng ?? dto.longitude,
      floorNumber: dto.floorNumber,
      hasElevator: dto.hasElevator,
      maxOccupants: dto.maxOccupants,
      allowedGender: dto.allowedGender,
      rentalMode: dto.rentalMode,
      totalRooms: dto.totalRooms,
      roomDetails: dto.roomDetails,
      targetAudience: dto.targetAudience,
      customOwnerRules: dto.customOwnerRules,
      hasHallCamera: dto.hasHallCamera,
      antiSurveillancePledge: dto.antiSurveillancePledge,
      amenities: dto.amenities,
      houseRules: dto.houseRules,
      isCsrSupported: dto.isCsrSupported,
      images: dto.images,
      ...(effectiveIsActive !== undefined ? { isActive: effectiveIsActive } : {}),
      nightlyPrice: dto.nightlyPrice ?? dto.basePricePerNight ?? dto.basePricePerNightEgp,
      securityDeposit: dto.securityDeposit ?? dto.securityDepositAmount,
    });
  }

  /**
   * حذف العقار نهائياً أو تعطيله بأمان في حال وجود حجوزات تاريخية مرتبطة به.
   */
  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary:
      'Delete property or safely soft-deactivate if linked to historical/active bookings',
  })
  async deleteProperty(@CurrentUser() user: User, @Param('id') id: string) {
    return this.deletePropertyUseCase.execute({
      propertyId: id,
      actorId: user.id,
      actorRole: user.role,
    });
  }

  /**
   * استرجاع الأسئلة الشائعة والتعليقات العامة المعتمدة لعقار محدد.
   */
  @Get(':id/comments')
  @ApiOperation({ summary: 'List public comments and Q&A for a property' })
  async listComments(@Param('id') id: string) {
    return this.listPropertyCommentsUseCase.execute(id);
  }

  /**
   * نشر تعليق عام أو استفسار أو رد مع تطهير النص من أرقام الهواتف ووسائل التواصل الخارجية.
   */
  @Post(':id/comments')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({
    summary: 'Post a sanitized public comment or reply on a property',
  })
  async createComment(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() dto: CreatePropertyCommentRequestDto,
  ) {
    const content = (dto.content || dto.commentText || '').trim();
    if (!content) {
      throw new BadRequestException('Comment content cannot be empty');
    }

    return this.createPropertyCommentUseCase.execute({
      propertyId: id,
      authorId: user.id,
      authorName: user.fullName,
      authorRole: user.role,
      parentId: dto.parentId,
      content,
      rating: dto.rating,
    });
  }

  /**
   * استعراض تواريخ الإتاحة والحجز في تقويم العقار.
   */
  @Get(':id/availability')
  @ApiQuery({ name: 'from', required: false, example: '2026-12-01', description: 'Start date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'to', required: false, example: '2026-12-31', description: 'End date (YYYY-MM-DD)' })
  @ApiOperation({
    summary: 'List blocked and booked calendar dates for a property',
  })
  async getAvailability(
    @Param('id') id: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.managePropertyAvailabilityUseCase.listAvailability(
      id,
      from,
      to,
    );
  }

  /**
   * حظر أو إتاحة تواريخ معينة في تقويم العقار من قبل المضيف المالك.
   */
  @Post(':id/availability/block')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiOperation({ summary: 'Block or unblock specific calendar dates by host' })
  async setAvailabilityBlock(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() body: SetAvailabilityBlockDto,
  ) {
    return this.managePropertyAvailabilityUseCase.setAvailabilityBlock({
      propertyId: id,
      actorId: user?.id,
      actorRole: user?.role,
      dates: body.dates || [],
      status: body.status,
    });
  }

  /**
   * رفع فيديو معاينة كبير للعقار بصيغته الأصلية عبر البث المباشر للقرص (حتى 500 ميجابايت افتراضياً).
   */
  @Post('upload-video')
  @UseGuards(JwtAuthGuard, VerifiedUserGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Walkthrough video file (MP4, WebM, MOV, AVI, MKV)',
        },
      },
      required: ['file'],
    },
  })
  @ApiOperation({
    summary: 'Upload property walkthrough video directly to disk (100MB default)',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: process.env.CLOUDINARY_URL?.trim()
        ? memoryStorage()
        : diskStorage({
            destination: (_req: any, _file: any, cb: any) => {
              const uploadDir = path.join(
                process.env.UPLOADS_DIR || path.join(process.cwd(), 'uploads'),
                'properties',
              );
              fs.promises
                .mkdir(uploadDir, { recursive: true })
                .then(() => cb(null, uploadDir))
                .catch((err) => cb(err, uploadDir));
            },
            filename: (_req: any, file: any, cb: any) => {
              const rawExt = path.extname(file.originalname || '').toLowerCase().replace('.', '');
              const allowed = new Set(['mp4', 'webm', 'mov', 'm4v', 'avi', 'mkv']);
              const safeExt = allowed.has(rawExt) ? rawExt : 'mp4';
              cb(null, `video-${crypto.randomUUID()}.${safeExt}`);
            },
          }),
      limits: {
        fileSize: Math.min(500, Math.max(10, Number(process.env.MAX_VIDEO_UPLOAD_MB) || 100)) * 1024 * 1024,
      },
      fileFilter: (_req: any, file: any, cb: any) => {
        const mime = (file.mimetype || '').toLowerCase();
        const ext = path.extname(file.originalname || '').toLowerCase();
        if (
          mime.startsWith('video/') ||
          /\.(mp4|webm|mov|m4v|avi|mkv)$/i.test(ext)
        ) {
          cb(null, true);
        } else {
          cb(new BadRequestException('يُسمح برفع ملفات الفيديو فقط (MP4, WebM, MOV, AVI, MKV)'), false);
        }
      },
    }),
  )
  async uploadPropertyVideo(
    @UploadedFile()
    file?: {
      filename?: string;
      buffer?: Buffer;
      originalname: string;
      mimetype: string;
      size: number;
    },
  ) {
    if (!file) {
      throw new BadRequestException('يرجى اختيار ملف فيديو صالح للرفع');
    }

    if (file.buffer) {
      if (!hasValidVideoBufferMagicBytes(file.buffer)) {
        throw new BadRequestException(
          'محتوى ملف الفيديو غير صالح أو مزيف (Magic Bytes Mismatch)',
        );
      }
      const storedVideoUrl = await this.diskStorageService.persistPropertyVideo(
        file.buffer,
        'video',
      );
      return {
        ok: true,
        relativeVideoUrl: storedVideoUrl,
        videoUrl: resolvePublicAssetUrl(storedVideoUrl),
        filename: file.originalname || 'video.mp4',
        sizeBytes: file.size || file.buffer.length,
        mimeType: file.mimetype,
      };
    }

    const savedFilename = file.filename || '';
    const videoAbsPath = path.join(
      process.env.UPLOADS_DIR || path.join(process.cwd(), 'uploads'),
      'properties',
      savedFilename,
    );
    if (!hasValidVideoMagicBytes(videoAbsPath)) {
      try {
        fs.unlinkSync(videoAbsPath);
      } catch {
        // ignore unlink errors
      }
      throw new BadRequestException(
        'محتوى ملف الفيديو غير صالح أو مزيف (Magic Bytes Mismatch)',
      );
    }
    const relativeVideoUrl = `/uploads/properties/${savedFilename}`;
    return {
      ok: true,
      relativeVideoUrl,
      videoUrl: resolvePublicAssetUrl(relativeVideoUrl),
      filename: savedFilename,
      sizeBytes: file.size,
      mimeType: file.mimetype,
    };
  }

  /**
   * رفع مجموعة صور متعددة للعقار دفعة واحدة عبر Multipart Form-Data (حتى 8 صور، 25 ميجابايت للصورة).
   */
  @Post('upload-images')
  @UseGuards(JwtAuthGuard, VerifiedUserGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiConsumes('multipart/form-data')
  @ApiQuery({
    name: 'prefix',
    required: false,
    example: 'prop',
    description: 'Optional filename prefix (بادئة اسم الملف اختيارية)',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        files: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
          description: 'Up to 8 property images (JPG, JPEG, PNG, WebP, GIF, AVIF)',
        },
      },
      required: ['files'],
    },
  })
  @ApiOperation({
    summary: 'Upload up to 8 property images via multipart/form-data to DiskStorage',
  })
  @UseInterceptors(
    FilesInterceptor('files', 8, {
      storage: memoryStorage(),
      limits: {
        fileSize: 10 * 1024 * 1024,
        files: 8,
      },
      fileFilter: (_req: any, file: any, cb: any) => {
        const mime = (file.mimetype || '').toLowerCase();
        const ext = path.extname(file.originalname || '').toLowerCase();
        if (
          (mime.startsWith('image/') && !mime.includes('svg')) ||
          /\.(jpg|jpeg|png|webp|gif|avif)$/i.test(ext)
        ) {
          cb(null, true);
        } else {
          cb(
            new BadRequestException(
              'يُسمح برفع ملفات الصور فقط (JPG, JPEG, PNG, WebP, GIF, AVIF)',
            ),
            false,
          );
        }
      },
    }),
  )
  async uploadPropertyImages(
    @UploadedFiles()
    files?: Array<{
      buffer: Buffer;
      originalname: string;
      mimetype: string;
      size: number;
    }>,
    @Query('prefix') prefix?: string,
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException('يرجى اختيار صورة واحدة على الأقل للرفع');
    }
    for (const file of files) {
      if (!hasValidImageMagicBytes(file.buffer)) {
        throw new BadRequestException(
          'محتوى ملف الصورة غير صالح أو مزيف (Magic Bytes Mismatch)',
        );
      }
    }
    const cleanPrefix = prefix || 'prop';
    const relativeUrls = await Promise.all(
      files.map((file) =>
        this.diskStorageService.persistPropertyMedia(file.buffer, cleanPrefix),
      ),
    );
    const urls = relativeUrls.map((rel) => resolvePublicAssetUrl(rel));
    return {
      ok: true,
      count: urls.length,
      relativeUrls,
      urls,
      relativeUrl: relativeUrls[0],
      url: urls[0],
    };
  }

  /**
   * رفع صورة مفردة (صورة شخصية، صورة عقار، دليل، أو مستند) عبر Multipart Form-Data.
   */
  @Post('upload-image')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('firebase-jwt')
  @ApiConsumes('multipart/form-data')
  @ApiQuery({
    name: 'prefix',
    required: false,
    example: 'avatar',
    description: 'Optional filename prefix (بادئة اسم الملف اختيارية)',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Single image file (JPG, JPEG, PNG, WebP, GIF, AVIF)',
        },
      },
      required: ['file'],
    },
  })
  @ApiOperation({
    summary: 'Upload a single image via multipart/form-data to DiskStorage',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: 10 * 1024 * 1024,
      },
      fileFilter: (_req: any, file: any, cb: any) => {
        const mime = (file.mimetype || '').toLowerCase();
        const ext = path.extname(file.originalname || '').toLowerCase();
        if (
          (mime.startsWith('image/') && !mime.includes('svg')) ||
          /\.(jpg|jpeg|png|webp|gif|avif)$/i.test(ext)
        ) {
          cb(null, true);
        } else {
          cb(
            new BadRequestException(
              'يُسمح برفع ملفات الصور فقط (JPG, JPEG, PNG, WebP, GIF, AVIF)',
            ),
            false,
          );
        }
      },
    }),
  )
  async uploadSingleImage(
    @UploadedFile()
    file?: {
      buffer: Buffer;
      originalname: string;
      mimetype: string;
      size: number;
    },
    @Query('prefix') prefix?: string,
  ) {
    if (!file) {
      throw new BadRequestException('يرجى اختيار ملف صورة صالح للرفع');
    }
    if (!hasValidImageMagicBytes(file.buffer)) {
      throw new BadRequestException(
        'محتوى ملف الصورة غير صالح أو مزيف (Magic Bytes Mismatch)',
      );
    }
    const relativeUrl = await this.diskStorageService.persistPropertyMedia(
      file.buffer,
      prefix || 'prop',
    );
    return {
      ok: true,
      relativeUrl,
      url: resolvePublicAssetUrl(relativeUrl),
      sizeBytes: file.size,
      mimeType: file.mimetype,
    };
  }
}
