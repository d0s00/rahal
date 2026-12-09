import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';

// --- Merged from app-domain.exception.ts ---
/**
 * خيارات ومعاملات إنشاء استثناء نطاق العمل ثنائي اللغة.
 */
export interface AppDomainExceptionOptions {
  readonly statusCode: HttpStatus | number;
  readonly errorCode: string;
  readonly messageAr: string;
  readonly messageEn: string;
  readonly moduleName: string;
  readonly useCaseName: string;
  readonly details?: Record<string, unknown>;
}

/**
 * خيارات دوال المصنع التي لا تتطلب تحديد رمز حالة HTTP يدوياً.
 */
export type FactoryExceptionOptions = Omit<AppDomainExceptionOptions, 'statusCode'>;

/**
 * استثناء نطاق العمل الموحد لمنصة رحال (Rahal AppDomainException).
 *
 * يغلف تفاصيل الخطأ ورمزه البرمجي ورسالته بالعربية والإنجليزية مع اسم الوحدة ومصدر الاستدعاء.
 *
 * Standardized domain exception used across all Rahal NestJS use-cases, guards, and repositories.
 * Carries bilingual (Arabic/English) diagnostic messages, machine-readable `errorCode`,
 * originating `moduleName`/`useCaseName`, and optional contextual details for `GlobalExceptionFilter`.
 */
export class AppDomainException extends HttpException {
  public override readonly name = 'AppDomainException';
  public readonly errorCode: string;
  public readonly messageAr: string;
  public readonly messageEn: string;
  public readonly moduleName: string;
  public readonly useCaseName: string;
  public readonly details?: Readonly<Record<string, unknown>>;

  constructor(options: AppDomainExceptionOptions) {
    const status = options.statusCode ?? HttpStatus.INTERNAL_SERVER_ERROR;
    const sanitizedErrorCode = options.errorCode?.trim().toUpperCase() || 'DOMAIN_ERROR';
    const messageEn = options.messageEn?.trim() || 'An internal domain error occurred';
    const messageAr = options.messageAr?.trim() || 'حدث خطأ غير متوقع في النظام';

    super(
      {
        statusCode: status,
        errorCode: sanitizedErrorCode,
        messageAr,
        messageEn,
        moduleName: options.moduleName,
        useCaseName: options.useCaseName,
        ...(options.details ? { details: options.details } : {}),
      },
      status,
    );

    this.message = messageEn;
    this.errorCode = sanitizedErrorCode;
    this.messageAr = messageAr;
    this.messageEn = messageEn;
    this.moduleName = options.moduleName;
    this.useCaseName = options.useCaseName;
    if (options.details) {
      this.details = Object.freeze({ ...options.details });
    }
  }

  // --- Static Enterprise Factories ---

  /**
   * إنشاء استثناء طلب غير صالح (HTTP 400 Bad Request).
   */
  static badRequest(options: FactoryExceptionOptions): AppDomainException {
    return new AppDomainException({ ...options, statusCode: HttpStatus.BAD_REQUEST });
  }

  /**
   * إنشاء استثناء غير مصرح (HTTP 401 Unauthorized).
   */
  static unauthorized(options: FactoryExceptionOptions): AppDomainException {
    return new AppDomainException({ ...options, statusCode: HttpStatus.UNAUTHORIZED });
  }

  /**
   * إنشاء استثناء محظور الوصول (HTTP 403 Forbidden).
   */
  static forbidden(options: FactoryExceptionOptions): AppDomainException {
    return new AppDomainException({ ...options, statusCode: HttpStatus.FORBIDDEN });
  }

  /**
   * إنشاء استثناء مورد غير موجود (HTTP 404 Not Found).
   */
  static notFound(options: FactoryExceptionOptions): AppDomainException {
    return new AppDomainException({ ...options, statusCode: HttpStatus.NOT_FOUND });
  }

  /**
   * إنشاء استثناء تعارض في البيانات (HTTP 409 Conflict).
   */
  static conflict(options: FactoryExceptionOptions): AppDomainException {
    return new AppDomainException({ ...options, statusCode: HttpStatus.CONFLICT });
  }

  /**
   * إنشاء استثناء خطأ داخلي في الخادم (HTTP 500 Internal Server Error).
   */
  static internal(options: FactoryExceptionOptions): AppDomainException {
    return new AppDomainException({ ...options, statusCode: HttpStatus.INTERNAL_SERVER_ERROR });
  }
}

// --- Merged from global-exception.filter.ts ---
/**
 * واجهة تمثل بنية كائن الخطأ الموحد المرجع للعميل (Bilingual Standardized Error Envelope).
 */
export interface StandardizedErrorResponse {
  statusCode: number;
  errorCode: string;
  messageAr: string;
  messageEn: string;
  moduleName: string;
  useCaseName: string;
  timestamp: string;
  path: string;
  details?: Readonly<Record<string, unknown>>;
}

/**
 * فلتر الأخطاء العام لنظام NestJS (Global Exception Filter).
 *
 * يعالج ويوحد جميع الاستثناءات الصادرة عن الخادم ويصيغها وفق معايير الأمان المعتمدة.
 */
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  private isProdEnv(): boolean {
    return process.env.NODE_ENV === 'production';
  }

  /**
   * نقطة اعتراض ومعالجة الاستثناءات المركزية لكافة طلبات HTTP الواردة.
   *
   * تقوم بتحديد نوع الخطأ (نطاق العمل، Prisma، أخطاء NestJS، أو أخطاء غير معالجة)
   * وبناء الرد الموحد وتعيين كود الحالة وإرساله إلى العميل.
   *
   * @param exception كائن الاستثناء الذي تم التقاطه.
   * @param host سياق معالجة وسائط الطلب في NestJS.
   */
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    // Guard against writing after headers have already been sent
    if (response?.headersSent) {
      this.logger.warn('Headers already sent; bypassing GlobalExceptionFilter response dispatch.');
      return;
    }

    const path = request?.originalUrl || request?.url || '/api/v1';
    const timestamp = new Date().toISOString();
    const inferredModule = this.inferModuleFromPath(path);

    if (exception instanceof AppDomainException) {
      const status = exception.getStatus();
      const payload: StandardizedErrorResponse = {
        statusCode: status,
        errorCode: exception.errorCode,
        messageAr: exception.messageAr,
        messageEn: exception.messageEn,
        moduleName: exception.moduleName || inferredModule,
        useCaseName: exception.useCaseName,
        timestamp,
        path,
        ...(exception.details ? { details: exception.details } : {}),
      };
      response.status(status).json(payload);
      return;
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      const mapped = this.mapPrismaException(exception, inferredModule);
      const payload: StandardizedErrorResponse = {
        ...mapped,
        timestamp,
        path,
      };
      response.status(mapped.statusCode).json(payload);
      return;
    }

    if (exception instanceof Prisma.PrismaClientValidationError) {
      const payload: StandardizedErrorResponse = {
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'DATABASE_VALIDATION_ERROR',
        messageAr: 'تنسيق البيانات المرسلة غير صالح لعملية قاعدة البيانات المطلوبة',
        messageEn: this.isProdEnv()
          ? 'Invalid input format for database operation'
          : exception.message.split('\n').slice(-2).join(' '),
        moduleName: inferredModule,
        useCaseName: 'PrismaValidationLayer',
        timestamp,
        path,
      };
      response.status(HttpStatus.BAD_REQUEST).json(payload);
      return;
    }

    if (exception instanceof Prisma.PrismaClientInitializationError) {
      this.logger.error(`Prisma initialization/connection error on ${path}: ${exception.message}`);
      const payload: StandardizedErrorResponse = {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        errorCode: 'DATABASE_UNAVAILABLE',
        messageAr: 'خدمة قاعدة البيانات غير متاحة مؤقتاً، يرجى المحاولة بعد لحظات',
        messageEn: 'Database service temporarily unavailable',
        moduleName: inferredModule,
        useCaseName: 'PrismaConnectivityLayer',
        timestamp,
        path,
      };
      response.status(HttpStatus.SERVICE_UNAVAILABLE).json(payload);
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const rawResponse = exception.getResponse() as
        | string
        | Record<string, unknown>;
      const messageEn =
        typeof rawResponse === 'string'
          ? rawResponse
          : Array.isArray(rawResponse?.message)
            ? (rawResponse.message as string[]).join('; ')
            : ((rawResponse?.messageEn as string) ||
              (rawResponse?.message as string) ||
              exception.message);
      const messageAr =
        typeof rawResponse === 'object' && rawResponse?.messageAr
          ? String(rawResponse.messageAr)
          : this.translateHttpStatusToAr(status, messageEn);
      const errorCode =
        typeof rawResponse === 'object' && rawResponse?.errorCode
          ? String(rawResponse.errorCode)
          : this.mapStatusToErrorCode(status);
      const moduleName =
        typeof rawResponse === 'object' && rawResponse?.moduleName
          ? String(rawResponse.moduleName)
          : inferredModule;
      const useCaseName =
        typeof rawResponse === 'object' && rawResponse?.useCaseName
          ? String(rawResponse.useCaseName)
          : 'HttpValidationOrGuardLayer';

      const details =
        typeof rawResponse === 'object' &&
        rawResponse?.details &&
        typeof rawResponse.details === 'object' &&
        !(this.isProdEnv() && status >= 500)
          ? (rawResponse.details as Record<string, unknown>)
          : undefined;

      const payload: StandardizedErrorResponse = {
        statusCode: status,
        errorCode,
        messageAr,
        messageEn,
        moduleName,
        useCaseName,
        timestamp,
        path,
        ...(details ? { details } : {}),
      };
      response.status(status).json(payload);
      return;
    }

    const unknownError = exception as Error;
    this.logger.error(
      `Unhandled critical exception on ${path}: ${unknownError?.message || String(exception)}`,
      unknownError?.stack,
    );

    // Zero-Trust Production Shield: Never leak raw error messages or internals to client
    const safeClientMessage = this.isProdEnv()
      ? 'An unexpected internal server error occurred'
      : (unknownError?.message || 'Unexpected internal server error');

    const payload: StandardizedErrorResponse = {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      errorCode: 'INTERNAL_SYSTEM_ERROR',
      messageAr: 'حدث خطأ داخلي غير متوقع في الخادم؛ تم تسجيل الواقعة للمراجعة الفورية',
      messageEn: safeClientMessage,
      moduleName: inferredModule,
      useCaseName: 'UnhandledRuntimeException',
      timestamp,
      path,
    };

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(payload);
  }

  /**
   * استنتاج اسم الوحدة التشغيلية من مسار الرابط المطلوب لتسهيل التحليل والمراقبة.
   */
  private inferModuleFromPath(path: string): string {
    const clean = path.replace(/^\/api\/v1\/?/, '');
    const segment = clean.split('/')[0]?.split('?')[0];
    return segment || 'core';
  }

  /**
   * ترجمة وتعيين رموز وأخطاء محرك قاعدة البيانات Prisma إلى أخطاء HTTP مفهومة ورسائل ثنائية اللغة.
   */
  private mapPrismaException(
    error: Prisma.PrismaClientKnownRequestError,
    moduleName: string,
  ): Omit<StandardizedErrorResponse, 'timestamp' | 'path'> {
    switch (error.code) {
      case 'P2002':
        return {
          statusCode: HttpStatus.CONFLICT,
          errorCode: 'UNIQUE_CONSTRAINT_VIOLATION',
          messageAr: 'البيانات المدخلة مسجلة مسبقاً في قاعدة البيانات ولا يمكن تكرارها',
          messageEn: this.isProdEnv()
            ? 'Unique constraint violation on submitted record'
            : `Unique constraint violation on ${JSON.stringify(error.meta?.target || 'field')}`,
          moduleName,
          useCaseName: 'PrismaPersistenceLayer',
        };
      case 'P2025':
        return {
          statusCode: HttpStatus.NOT_FOUND,
          errorCode: 'RECORD_NOT_FOUND',
          messageAr: 'السجل المطلوب غير موجود في قاعدة البيانات',
          messageEn: 'Requested database record was not found',
          moduleName,
          useCaseName: 'PrismaPersistenceLayer',
        };
      case 'P2003':
        return {
          statusCode: HttpStatus.CONFLICT,
          errorCode: 'REFERENTIAL_INTEGRITY_GUARD',
          messageAr: 'لا يمكن حذف هذا السجل لارتباطه بحجوزات أو معاملات مالية قائمة',
          messageEn: 'Foreign key referential integrity constraint prevented operation',
          moduleName,
          useCaseName: 'PrismaPersistenceLayer',
        };
      case 'P2028':
      case 'P2034':
        return {
          statusCode: HttpStatus.CONFLICT,
          errorCode: 'TRANSACTION_CONCURRENCY_CONFLICT',
          messageAr: 'تعذر إتمام العملية لوجود تعارض في العمليات المتزامنة؛ يرجى إعادة المحاولة',
          messageEn: 'Transaction concurrency write conflict occurred; please retry',
          moduleName,
          useCaseName: 'PrismaPersistenceLayer',
        };
      default:
        return {
          statusCode: HttpStatus.BAD_REQUEST,
          errorCode: `PRISMA_${error.code}`,
          messageAr: 'تعذر تنفيذ عملية قاعدة البيانات بسبب تعارض في البيانات',
          messageEn: this.isProdEnv()
            ? 'A database consistency error occurred during execution'
            : error.message,
          moduleName,
          useCaseName: 'PrismaPersistenceLayer',
        };
    }
  }

  /**
   * تحويل كود حالة HTTP إلى كود خطأ نصي موحد لتسهيل المعالجة البرمجية لدى الواجهة الأمامية.
   */
  private mapStatusToErrorCode(status: number): string {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return 'VALIDATION_FAILED';
      case HttpStatus.UNAUTHORIZED:
        return 'UNAUTHORIZED_ACCESS';
      case HttpStatus.FORBIDDEN:
        return 'FORBIDDEN_INSUFFICIENT_ROLE';
      case HttpStatus.NOT_FOUND:
        return 'RESOURCE_NOT_FOUND';
      case HttpStatus.CONFLICT:
        return 'RESOURCE_STATE_CONFLICT';
      case HttpStatus.TOO_MANY_REQUESTS:
        return 'RATE_LIMIT_EXCEEDED';
      default:
        return `HTTP_${status}_ERROR`;
    }
  }

  /**
   * توليد رسالة خطأ باللغة العربية مطابقة لحالة HTTP في حال لم يتم تحديد رسالة مخصصة.
   */
  private translateHttpStatusToAr(status: number, fallbackEn: string): string {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return `بيانات الطلب غير صالحة: ${fallbackEn}`;
      case HttpStatus.UNAUTHORIZED:
        return 'يرجى تسجيل الدخول برمز جلسة (JWT) صالح للمتابعة';
      case HttpStatus.FORBIDDEN:
        return 'ليس لديك الصلاحية الكافية لتنفيذ هذا الإجراء';
      case HttpStatus.NOT_FOUND:
        return 'المورد أو المسار المطلوب غير موجود';
      case HttpStatus.CONFLICT:
        return 'تعارض في حالة المورد الحالية يمنع إتمام العملية';
      case HttpStatus.TOO_MANY_REQUESTS:
        return 'تم تجاوز الحد الأقصى للطلبات؛ يرجى الانتظار قليلاً ثم المحاولة مجدداً';
      default:
        return fallbackEn;
    }
  }
}
