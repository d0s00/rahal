// أداة مساعدة مشتركة (Environment, EnvironmentVariables, validateEnvironment, resolveJwtSigningSecret): دوال وقواعد جاهزة بتستخدمها أكثر من وحدة في السيرفر.
/**
 * @fileoverview التحقق من صحة متغيرات البيئة وإعدادات الأمان (Environment Variables Validation).
 *
 * يتولى هذا الملف مسؤولية التحقق الصارم من تكوينات الخادم عند بدء التشغيل (Startup)، ويشمل:
 * 1. فرض قيود التشفير القوية (طول مفاتيح AES-256-GCM ومفاتيح التوقيع الرقمي HMAC-SHA256).
 * 2. التحقق من عنوان الاتصال بقاعدة البيانات PostgreSQL.
 * 3. تطبيق قواعد عدم الثقة (Zero-Trust Invariants) في بيئة الإنتاج لمنع استخدام المحاكيات الوهمية (Mock Providers) لـ Firebase أو بوابات الدفع أو التحقق من الهوية (KYC).
 * 4. منع استخدام النطاقات العشوائية (Wildcard CORS) في الإنتاج لحماية البيانات المالية والشخصية.
 */

import 'reflect-metadata';
import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  ValidateIf,
  validateSync,
} from 'class-validator';

/**
 * بيئات تشغيل النظام المدعومة (Development, Production, Test).
 */
export enum Environment {
  Development = 'development',
  Production = 'production',
  Test = 'test',
}

/**
 * فئة نموذج متغيرات البيئة مع قواعد التحقق الصارمة باستخدام `class-validator`.
 *
 * تحدد وتتحقق من جميع المفاتيح الإلزامية والاختيارية لتشغيل منصة رحال بأمان.
 */
export class EnvironmentVariables {
  @IsEnum(Environment)
  NODE_ENV: Environment = Environment.Development;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @IsString()
  API_PREFIX: string = 'api/v1';

  @IsString()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : 'http://localhost:3000',
  )
  CORS_ORIGINS: string = 'http://localhost:3000';

  @IsString()
  @Matches(/^(postgresql|postgres|mysql|sqlite|mongodb):\/\/.+/, {
    message: 'DATABASE_URL must be a valid database connection URI (e.g. postgresql://...)',
  })
  DATABASE_URL!: string;

  @IsString()
  @Matches(/^[0-9a-fA-F]{64}$/, {
    message: 'ENCRYPTION_MASTER_KEY must be a 64-character hexadecimal string (32 bytes for AES-256-GCM)',
  })
  ENCRYPTION_MASTER_KEY!: string;

  @IsString()
  @MinLength(16, {
    message: 'HASH_PEPPER_SECRET must be at least 16 characters for cryptographic HMAC/hash derivation',
  })
  HASH_PEPPER_SECRET!: string;

  @IsString()
  @MinLength(32, {
    message: 'CHECKIN_QR_JWT_SECRET must be at least 32 characters for secure HMAC-SHA256 signing',
  })
  CHECKIN_QR_JWT_SECRET!: string;

  @IsString()
  @MinLength(32, {
    message: 'JWT_SECRET must be at least 32 characters for HMAC-SHA256 signing',
  })
  JWT_SECRET!: string;

  @IsOptional()
  @IsString()
  FIREBASE_PROJECT_ID?: string;

  @IsOptional()
  @IsString()
  FIREBASE_CLIENT_EMAIL?: string;

  @IsOptional()
  @IsString()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'string') {
      return value.replace(/\\n/g, '\n');
    }
    return value;
  })
  FIREBASE_PRIVATE_KEY?: string;

  /**
   * Controls whether development/mock Firebase identities are accepted.
   * Strictly disallowed in Production.
   */
  @IsOptional()
  @Transform(({ obj, value }: { obj?: Record<string, unknown>; value: unknown }) => {
    const raw = obj?.FIREBASE_AUTH_MOCK_ENABLED ?? value;
    if (raw === undefined || raw === null || raw === '') {
      return false;
    }
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'string') {
      const normalized = raw.trim().toLowerCase();
      return normalized === 'true' || normalized === '1' || normalized === 'yes';
    }
    return Boolean(raw);
  })
  @IsBoolean()
  FIREBASE_AUTH_MOCK_ENABLED?: boolean = false;

  @IsString()
  PAYMENT_PROVIDER: string = 'mock';

  @IsOptional()
  @IsString()
  ACTIVE_PAYMENT_PROVIDER?: string;

  @IsOptional()
  @IsString()
  PUBLIC_ASSET_BASE_URL?: string;

  @ValidateIf((o: EnvironmentVariables) => o.PAYMENT_PROVIDER === 'paymob' || o.ACTIVE_PAYMENT_PROVIDER === 'paymob')
  @IsString()
  @IsOptional()
  PAYMOB_API_KEY?: string;

  @ValidateIf((o: EnvironmentVariables) => o.PAYMENT_PROVIDER === 'paymob' || o.ACTIVE_PAYMENT_PROVIDER === 'paymob')
  @IsString()
  @IsOptional()
  PAYMOB_HMAC_SECRET?: string;

  @IsOptional()
  @IsString()
  PAYMOB_INTEGRATION_ID_CARD?: string;

  @IsOptional()
  @IsString()
  PAYMOB_INTEGRATION_ID_WALLET?: string;

  @IsOptional()
  @IsString()
  PAYMOB_IFRAME_ID?: string;

  @IsOptional()
  @IsString()
  PAYMENT_WEBHOOK_SECRET?: string;

  @IsOptional()
  @IsString()
  INSTAPAY_MERCHANT_ID?: string;

  @IsOptional()
  @IsString()
  INSTAPAY_API_SECRET?: string;

  @IsString()
  KYC_PROVIDER: string = 'mock';

  @IsOptional()
  @IsString()
  ACTIVE_KYC_PROVIDER?: string;

  @IsOptional()
  @IsString()
  GOOGLE_CLOUD_VISION_API_KEY?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(50)
  @Max(100)
  KYC_MIN_FACE_CONFIDENCE: number = 85.0;

  @IsIn(['s3', 'local', 'gcs', 'cloudinary'])
  STORAGE_PROVIDER: string = 'local';

  @IsOptional()
  @IsString()
  CLOUDINARY_URL?: string;

  @IsOptional()
  @IsString()
  S3_ENDPOINT?: string;

  @IsOptional()
  @IsString()
  S3_REGION?: string;

  @IsOptional()
  @IsString()
  S3_ACCESS_KEY_ID?: string;

  @IsOptional()
  @IsString()
  S3_SECRET_ACCESS_KEY?: string;

  @IsOptional()
  @IsString()
  S3_BUCKET_NAME?: string;

  @IsOptional()
  @IsString()
  GOOGLE_OAUTH_CLIENT_ID?: string;

  @IsOptional()
  @IsString()
  ENABLE_SWAGGER?: string;

  /**
   * Explicit opt-in for hosted academic/demo environments (e.g., Render free tier)
   * where NODE_ENV=production is set while mock Payment/KYC providers remain enabled.
   */
  @IsOptional()
  @Transform(({ obj, value }: { obj?: Record<string, unknown>; value: unknown }) => {
    const raw = obj?.ALLOW_ACADEMIC_DEMO_MODE ?? value;
    if (raw === undefined || raw === null || raw === '') {
      return false;
    }
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'string') {
      const normalized = raw.trim().toLowerCase();
      return normalized === 'true' || normalized === '1' || normalized === 'yes';
    }
    return Boolean(raw);
  })
  @IsBoolean()
  ALLOW_ACADEMIC_DEMO_MODE?: boolean = false;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(500)
  MAX_VIDEO_UPLOAD_MB?: number;

  @IsOptional()
  @IsString()
  APP_PUBLIC_URL?: string;

  @IsOptional()
  @IsString()
  UPLOADS_DIR?: string;

  @IsOptional()
  @IsString()
  PRIVATE_STORAGE_DIR?: string;

  @IsOptional()
  @IsString()
  INITIAL_SUPER_ADMIN_ID?: string;

  @IsOptional()
  @IsString()
  INITIAL_SUPER_ADMIN_EMAIL?: string;

  @IsOptional()
  @IsString()
  INITIAL_SUPER_ADMIN_PHONE?: string;

  @IsOptional()
  @IsString()
  INITIAL_SUPER_ADMIN_NAME?: string;
}

/**
 * دالة التحقق من صحة متغيرات البيئة عند إقلاع التطبيق (Startup Validation).
 *
 * تقوم بتحويل كائن الإعدادات الخام وفحصه وفقاً لقواعد `EnvironmentVariables`،
 * مع فرض قيود أمنية صارمة تمنع تشغيل بيئة الإنتاج إذا وُجدت محاكيات وهمية أو ثغرات CORS.
 *
 * Validates process.env against `EnvironmentVariables` schema at startup.
 * Throws a descriptive startup error if any required cryptographic key or database URL is invalid.
 * Enforces zero-trust invariants in production environments.
 *
 * @param {Record<string, unknown>} config كائن متغيرات البيئة.
 * @returns {EnvironmentVariables} كائن الإعدادات المعتمد والمجمد.
 */
let cachedValidatedEnv: EnvironmentVariables | null = null;

export function validateEnvironment(config: Record<string, unknown>): EnvironmentVariables {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
    whitelist: false,
    forbidUnknownValues: false,
  });

  if (errors.length > 0) {
    const formattedErrors = errors
      .map((err) => Object.values(err.constraints || {}).join(', '))
      .join('; ');
    throw new Error(`Environment configuration validation failed: ${formattedErrors}`);
  }

  // Strict production invariants
  if (validatedConfig.NODE_ENV === Environment.Production) {
    if (validatedConfig.FIREBASE_AUTH_MOCK_ENABLED === true) {
      throw new Error(
        'SECURITY VIOLATION: FIREBASE_AUTH_MOCK_ENABLED cannot be enabled in production environment.',
      );
    }
    if (!validatedConfig.ALLOW_ACADEMIC_DEMO_MODE) {
      if (validatedConfig.PAYMENT_PROVIDER === 'mock' || validatedConfig.ACTIVE_PAYMENT_PROVIDER === 'mock') {
        throw new Error(
          'PRODUCTION INTEGRITY VIOLATION: Mock payment provider is strictly forbidden in production.',
        );
      }
      if (validatedConfig.KYC_PROVIDER === 'mock' || validatedConfig.ACTIVE_KYC_PROVIDER === 'mock') {
        throw new Error(
          'PRODUCTION INTEGRITY VIOLATION: Mock KYC provider is strictly forbidden in production.',
        );
      }
    }
    if (validatedConfig.CORS_ORIGINS === '*' || validatedConfig.CORS_ORIGINS.includes('*')) {
      throw new Error(
        'SECURITY VIOLATION: Wildcard CORS_ORIGINS (*) is strictly forbidden in production.',
      );
    }
  }

  cachedValidatedEnv = Object.freeze(validatedConfig);
  return cachedValidatedEnv;
}

/**
 * دالة استخراج المفتاح السري لتوقيع وفك تشفير رموز JWT.
 *
 * تضمن تطابق المفتاح السري المستخدم بين وحدات المصادقة وحراس الحماية المختلفة،
 * وتمنع الإقلاع في بيئة الإنتاج بدون توفير مفتاح تشفير صريح.
 *
 * Canonical helper to resolve the active HMAC-SHA256 JWT secret across AuthModule,
 * JwtAuthGuard, SwitchProfileUseCase, and ListDemoAccountsUseCase so signing and
 * verification never diverge.
 *
 * @param configService كائن خدمة الإعدادات.
 * @returns المفتاح السري المعتمد للتوقيع.
 */
export function resolveJwtSigningSecret(configService: {
  get<T = string>(key: string, defaultValue?: T): T | undefined;
}): string {
  const configured = configService.get<string>('JWT_SECRET')?.trim();
  if (!configured || configured.length < 32) {
    throw new Error(
      'FATAL SECURITY VIOLATION: JWT_SECRET (>= 32 chars) must be explicitly configured via environment variables. Hardcoded JWT fallbacks are strictly forbidden.',
    );
  }
  return configured;
}

