import * as crypto from 'crypto';
import { Booking, BookingStatus, ContractTemplate, ContractTemplateStatus, CsrContribution, DepositClaim, DigitalContract, Dispute, KycVerification, LedgerEntry, Property, PropertyImage, User, UserRole } from '@prisma/client';
import { HttpStatus, Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { BOOKING_SOFT_LOCK_TTL_MINUTES, CSR_DISCOUNT_RATE, DEFAULT_FINANCIAL_CONFIG, DEFAULT_LEGAL_CONTRACT_CLAUSES, PLATFORM_COMMISSION_RATE, PlatformFinancialConfigSnapshot, PromoCouponSnapshot } from '../../common/constants/platform.constants';
import { AppDomainException } from '../../common/exceptions/app-domain.exception';
import { DEFAULT_PROPERTY_IMAGE_KEY, assertValidDateRange, formatCairoDateTimeAr, maskPhoneNumber, resolvePublicAssetUrl, toSafeIso, toSafeNumber } from '../../common/utils/common.utils';
import { EncryptionService } from '../../common/crypto/crypto.module';
import { evaluateAudienceLiabilityRequirement, normalizeTargetAudience } from '../member_2_properties_discovery/properties_discovery.service';
import { DiskStorageService } from '../../common/storage/storage.module';
import { ReleaseEscrowUseCase } from '../member_5_wallet_disputes_verify/wallet_disputes_verify.service';

// --- Merged from bookings.service.ts ---

// --- Merged from booking-state-machine.enum.ts ---
/**
 * تصدير حالات الحجز ومبالغ الضمان وعقود الإسكرو من Prisma Client.
 */
export {
  BookingStatus,
  DepositHoldStatus,
  RentEscrowStatus,
} from '@prisma/client';

/**
 * سيناريوهات إلغاء الحجز أو فض التعاقد وأسبابها التشغيلية والمالية.
 */
export enum AbortReasonScenario {
  BEFORE_APPROVAL = 'BEFORE_APPROVAL',
  HOST_DEFAULT = 'HOST_DEFAULT',
  GUEST_EARLY_CANCEL = 'GUEST_EARLY_CANCEL',
  GUEST_LATE_CANCEL_OR_NO_SHOW = 'GUEST_LATE_CANCEL_OR_NO_SHOW',
  PROPERTY_DEFECT_AT_DOOR = 'PROPERTY_DEFECT_AT_DOOR',
  MID_STAY_GUEST_PERSONAL = 'MID_STAY_GUEST_PERSONAL',
  MID_STAY_HOST_UTILITY_FAILURE = 'MID_STAY_HOST_UTILITY_FAILURE',
}

/**
 * جدول الانتقالات الصالحة بين حالات الحجز (State Transition Matrix).
 * يمنع الانتقالات العشوائية ويفرض تسلسل دورة حياة الحجز بدقة.
 */
export const VALID_BOOKING_TRANSITIONS: Readonly<
  Record<BookingStatus, readonly BookingStatus[]>
> = Object.freeze({
  [BookingStatus.AWAITING_HOST_APPROVAL]: Object.freeze([
    BookingStatus.CONFIRMED,
    BookingStatus.CANCELLED,
    BookingStatus.EXPIRED,
  ]),
  [BookingStatus.CONFIRMED]: Object.freeze([
    BookingStatus.CHECKED_IN,
    BookingStatus.CANCELLED,
    BookingStatus.DISPUTED,
  ]),
  [BookingStatus.CHECKED_IN]: Object.freeze([
    BookingStatus.CHECKOUT_PENDING_INSPECTION,
    BookingStatus.COMPLETED,
    BookingStatus.CANCELLED,
    BookingStatus.DISPUTED,
  ]),
  [BookingStatus.CHECKOUT_PENDING_INSPECTION]: Object.freeze([
    BookingStatus.COMPLETED,
    BookingStatus.DISPUTED,
  ]),
  [BookingStatus.COMPLETED]: Object.freeze([]),
  [BookingStatus.CANCELLED]: Object.freeze([]),
  [BookingStatus.EXPIRED]: Object.freeze([]),
  [BookingStatus.DISPUTED]: Object.freeze([
    BookingStatus.COMPLETED,
    BookingStatus.CANCELLED,
  ]),
});

/**
 * التحقق مما إذا كان الانتقال من الحالة الحالية إلى الحالة المستهدفة مسموحاً به قانونياً وبرمجياً.
 * @param current الحالة الراهنة للحجز.
 * @param target الحالة المطلوبة.
 * @returns true إذا كان الانتقال مسموحاً به.
 */
export function canTransitionBookingStatus(
  current: BookingStatus,
  target: BookingStatus,
): boolean {
  const allowed = VALID_BOOKING_TRANSITIONS[current];
  return allowed ? allowed.includes(target) : false;
}

/**
 * التحقق مما إذا كانت حالة الحجز حالة نهائية لا رجعة فيها (Terminal State).
 * @param status حالة الحجز المراد فحصها.
 * @returns true إذا كانت الحالة نهائية (مكتمل، ملغي، أو منتهي الصلاحية).
 */
export function isTerminalBookingStatus(status: BookingStatus): boolean {
  return (
    status === BookingStatus.COMPLETED ||
    status === BookingStatus.CANCELLED ||
    status === BookingStatus.EXPIRED
  );
}

// --- Merged from booking-domain.exception.ts ---
/**
 * استثناء قفل تواريخ الحجز: يحدث عند محاولة حجز فترة زمنية مقفولة مؤقتاً لحجز آخر قيد المعالجة.
 */
export class BookingDatesLockedException extends AppDomainException {
  constructor(useCaseName = 'RequestBookingUseCase') {
    super({
      statusCode: HttpStatus.CONFLICT,
      errorCode: 'BOOKING_DATES_LOCKED',
      messageAr: 'الوحدة قيد تأكيد حجز آخر حالياً في نفس التواريخ',
      messageEn:
        'Property dates are currently soft-locked by another booking request',
      moduleName: 'bookings',
      useCaseName,
    });
  }
}

/**
 * استثناء عدم العثور على الحجز: يحدث عندما لا يتواجد سجل الحجز المطلوب في قاعدة البيانات.
 */
export class BookingNotFoundException extends AppDomainException {
  constructor(useCaseName: string) {
    super({
      statusCode: HttpStatus.NOT_FOUND,
      errorCode: 'BOOKING_NOT_FOUND',
      messageAr: 'سجل الحجز المطلوب غير موجود في قاعدة البيانات',
      messageEn: 'Requested booking record was not found',
      moduleName: 'bookings',
      useCaseName,
    });
  }
}

/**
 * استثناء حالة الحجز غير الصالحة: يحدث عند محاولة تنفيذ إجراء لا يتوافق مع الحالة الراهنة للحجز.
 */
export class InvalidBookingStateException extends AppDomainException {
  constructor(
    currentStatus: string,
    expectedStatus: string,
    useCaseName: string,
  ) {
    super({
      statusCode: HttpStatus.CONFLICT,
      errorCode: 'INVALID_BOOKING_STATE_TRANSITION',
      messageAr: `لا يمكن تنفيذ هذا الإجراء؛ حالة الحجز الحالية (${currentStatus}) بينما المطلوب (${expectedStatus})`,
      messageEn: `Invalid booking state transition: current=${currentStatus}, expected=${expectedStatus}`,
      moduleName: 'bookings',
      useCaseName,
    });
  }
}

/**
 * استثناء رمز المصافحة غير الصالح: يحدث عند فشل مطابقة رمز QR أو كود OTP عند تسجيل الدخول أو الخروج.
 */
export class InvalidHandshakeTokenException extends AppDomainException {
  constructor(useCaseName: string) {
    super({
      statusCode: HttpStatus.BAD_REQUEST,
      errorCode: 'INVALID_HANDSHAKE_QR_OR_OTP',
      messageAr:
        'رمز التحقق (QR / OTP) غير مطابق لهذا الحجز؛ يرجى التأكد من مسح الرمز الصحيح من هاتف الضيف',
      messageEn: 'Provided QR token or 6-digit OTP does not match the booking',
      moduleName: 'bookings',
      useCaseName,
    });
  }
}

/**
 * استثناء ملكية الحجز: يحدث عند محاولة مستخدم غير مصرح له (ليس ضيفاً ولا مضيفاً ولا مسؤولاً) إدارة الحجز.
 */
export class BookingOwnershipException extends AppDomainException {
  constructor(useCaseName: string) {
    super({
      statusCode: HttpStatus.FORBIDDEN,
      errorCode: 'BOOKING_OWNERSHIP_FORBIDDEN',
      messageAr: 'غير مصرح لك بإدارة هذا الحجز؛ العملية مقتصرة على أطراف العقد فقط',
      messageEn: 'You are not authorized to manage this booking; restricted to contract participants',
      moduleName: 'bookings',
      useCaseName,
    });
  }
}

/**
 * استثناء مطالبة الأضرار عند المغادرة: يحدث عند وجود خطأ في تقديم مطالبة التعويض عن التلفيات.
 */
export class BookingDamageClaimException extends AppDomainException {
  constructor(messageAr: string, messageEn: string, useCaseName: string) {
    super({
      statusCode: HttpStatus.BAD_REQUEST,
      errorCode: 'DAMAGE_CLAIM_INVALID',
      messageAr,
      messageEn,
      moduleName: 'bookings',
      useCaseName,
    });
  }
}

// --- Merged from money.vo.ts ---
/**
 * Commission-Funded Financial Engine (Locked Invariant: Zero Host Loss):
 * 1. listRent        = nightlyPrice × nightsCount
 * 2. netHostRent     = listRent (Host ALWAYS receives 100% of base rental price with zero deductions)
 * 3. basePlatformFee = Percentage or Fixed amount configured by Admin on top of listRent
 * 4. csrDiscount     = Deducted EXCLUSIVELY from basePlatformFee (never from Host's rent!)
 * 5. couponDiscount  = Deducted EXCLUSIVELY from basePlatformFee (never from Host's rent!)
 * 6. totalDiscount   = Math.min(basePlatformFee, csrDiscount + couponDiscount)
 * 7. finalPlatformFee= Math.max(0, basePlatformFee - totalDiscount)
 * 8. grossRent       = netHostRent + finalPlatformFee (Total payable for stay before deposit)
 * 9. securityDeposit = Resolved via HOST_DEFINED, FIXED_GLOBAL, or PERCENTAGE_OF_RENT
 * 10. totalGuestHold = grossRent + securityDeposit
 * 
 * كائن الحسابات المالية للحجز (BookingMoneyVO):
 * يضمن حساب المبالغ بدقة سنتين عشريتين وثبات الحقول لمنع التلاعب المالي.
 */
export class BookingMoneyVO {
  public static readonly PLATFORM_COMMISSION_RATE = PLATFORM_COMMISSION_RATE;
  public static readonly CSR_DISCOUNT_RATE = CSR_DISCOUNT_RATE;

  public readonly nightlyPrice: number;
  public readonly nightsCount: number;
  public readonly listRent: number;
  public readonly netHostRent: number;
  public readonly basePlatformFee: number;
  public readonly csrDiscount: number;
  public readonly couponDiscount: number;
  public readonly totalDiscount: number;
  public readonly finalPlatformFee: number;
  public readonly platformFee: number;
  public readonly grossRent: number;
  public readonly securityDeposit: number;
  public readonly totalGuestHold: number;
  public readonly isCsrDiscountApplied: boolean;
  public readonly isCouponDiscountApplied: boolean;
  public readonly promoCouponCode: string | null;

  /**
   * بناء وتطبيق معادلة التسعير وحجز الإسكرو للحجز.
   * @param nightlyPrice السعر لليلة الواحدة بالجنيه المصري.
   * @param nightsCount إجمالي عدد ليالي الإقامة.
   * @param hostDefinedSecurityDeposit قيمة مبلغ التأمين المحدد من قبل المضيف.
   * @param applyCsrDiscount تفعيل خصم دعم المغتربين والمسؤولية المجتمعية.
   * @param coupon قسيمة الخصم الترويجي إن وجدت.
   * @param financialConfig إعدادات السياسة المالية الحالية للمنصة.
   */
  constructor(
    nightlyPrice: number,
    nightsCount: number,
    hostDefinedSecurityDeposit: number = 0,
    applyCsrDiscount = false,
    coupon?: PromoCouponSnapshot | null,
    financialConfig?: Partial<PlatformFinancialConfigSnapshot>,
  ) {
    const safeNonNeg = (raw: unknown, fallback = 0): number => {
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 ? n : fallback;
    };

    if (!Number.isFinite(nightlyPrice) || nightlyPrice < 0) {
      throw new Error('INVALID_NIGHTLY_PRICE');
    }
    if (!Number.isFinite(nightsCount) || nightsCount < 1) {
      throw new Error('INVALID_NIGHTS_COUNT');
    }

    const config: PlatformFinancialConfigSnapshot = {
      ...DEFAULT_FINANCIAL_CONFIG,
      ...financialConfig,
    };

    this.nightlyPrice = Number(nightlyPrice.toFixed(2));
    this.nightsCount = Math.max(1, Math.floor(nightsCount));

    // 1 & 2. Host gets 100% of base rental price
    this.listRent = Number((this.nightlyPrice * this.nightsCount).toFixed(2));
    this.netHostRent = this.listRent;

    // 3. Base Platform Commission (Percentage, Fixed per Night, or Fixed Total)
    if (
      config.commissionType === 'FIXED_PER_NIGHT' ||
      config.commissionType === 'DAILY_FIXED'
    ) {
      this.basePlatformFee = Number(
        (safeNonNeg(config.commissionValue, 0) * this.nightsCount).toFixed(2),
      );
    } else if (config.commissionType === 'FIXED') {
      this.basePlatformFee = Number(
        safeNonNeg(config.commissionValue, 0).toFixed(2),
      );
    } else {
      const commissionPercent = safeNonNeg(config.commissionValue, 8.0);
      this.basePlatformFee = Number(
        ((this.listRent * commissionPercent) / 100).toFixed(2),
      );
    }

    // 4. CSR Discount (Deducted Strictly from Platform Commission)
    if (applyCsrDiscount && config.csrDiscountEnabled !== false) {
      if (config.csrCommissionDiscountType === 'FIXED') {
        this.csrDiscount = Number(
          Math.min(
            this.basePlatformFee,
            safeNonNeg(config.csrCommissionDiscountValue, 0),
          ).toFixed(2),
        );
      } else {
        const csrPercent = safeNonNeg(config.csrCommissionDiscountValue, 35.0);
        this.csrDiscount = Number(
          ((this.basePlatformFee * csrPercent) / 100).toFixed(2),
        );
      }
    } else {
      this.csrDiscount = 0;
    }

    // 5. Promo Coupon Discount (Deducted Strictly from Platform Commission)
    let calculatedCouponDiscount = 0;
    let validCouponCode: string | null = null;

    if (coupon && coupon.code) {
      const isCouponActive = coupon.isActive !== false;
      const now = new Date();
      const validFromOk = !coupon.validFrom || new Date(coupon.validFrom) <= now;
      const validUntilOk = !coupon.validUntil || new Date(coupon.validUntil) >= now;
      const usageOk =
        coupon.maxUses === null ||
        coupon.maxUses === undefined ||
        coupon.maxUses === 0 ||
        Number(coupon.usedCount || 0) < Number(coupon.maxUses);

      if (isCouponActive && validFromOk && validUntilOk && usageOk) {
        validCouponCode = coupon.code.toUpperCase();
        if (coupon.discountType === 'FIXED' || coupon.discountType === 'FIXED_EGP') {
          calculatedCouponDiscount = Number(
            safeNonNeg(coupon.discountValue, 0).toFixed(2),
          );
        } else {
          const discountPercent = safeNonNeg(coupon.discountValue, 0);
          calculatedCouponDiscount = Number(
            ((this.basePlatformFee * discountPercent) / 100).toFixed(2),
          );
        }
      }
    }

    this.couponDiscount = calculatedCouponDiscount;
    this.promoCouponCode = validCouponCode;

    // 6 & 7. Clamp total discounts so final commission never drops below 0
    this.totalDiscount = Number(
      Math.min(this.basePlatformFee, this.csrDiscount + this.couponDiscount).toFixed(2),
    );
    this.finalPlatformFee = Number(
      Math.max(0, this.basePlatformFee - this.totalDiscount).toFixed(2),
    );
    this.platformFee = this.finalPlatformFee;

    // 8. Gross Rent paid by guest for stay
    this.grossRent = Number((this.netHostRent + this.finalPlatformFee).toFixed(2));

    // 9. Security Deposit Resolution
    let resolvedDeposit = safeNonNeg(hostDefinedSecurityDeposit, 0);
    if (config.securityDepositMode === 'FIXED_GLOBAL') {
      resolvedDeposit = safeNonNeg(config.defaultSecurityDepositValue, 0);
    } else if (config.securityDepositMode === 'PERCENTAGE_OF_RENT') {
      const depositPercent = safeNonNeg(config.defaultSecurityDepositValue, 0);
      resolvedDeposit = Number(((this.listRent * depositPercent) / 100).toFixed(2));
    } else {
      // HOST_DEFINED (clamped to configured limits)
      const minDeposit = safeNonNeg(config.minSecurityDepositEgp, 0);
      const maxDeposit = safeNonNeg(config.maxSecurityDepositEgp, 50000);
      resolvedDeposit = Math.min(maxDeposit, Math.max(minDeposit, resolvedDeposit));
    }
    this.securityDeposit = Number(resolvedDeposit.toFixed(2));

    // 10. Total Escrow Authorization Hold
    this.totalGuestHold = Number(
      (this.grossRent + this.securityDeposit).toFixed(2),
    );

    this.isCsrDiscountApplied = this.csrDiscount > 0;
    this.isCouponDiscountApplied = this.couponDiscount > 0;

    Object.freeze(this);
  }

  /**
   * تحويل كائن الحسابات المالية إلى تمثيل كائن عادي (JSON) لسهولة التسلسل والإرسال للعميل أو التخزين.
   * @returns كائن تفاصيل المبالغ والخصومات ومبالغ التأمين.
   */
  public toJSON() {
    return {
      nightlyPrice: this.nightlyPrice,
      nightsCount: this.nightsCount,
      listRent: this.listRent,
      netHostRent: this.netHostRent,
      basePlatformFee: this.basePlatformFee,
      csrDiscount: this.csrDiscount,
      couponDiscount: this.couponDiscount,
      totalDiscount: this.totalDiscount,
      finalPlatformFee: this.finalPlatformFee,
      platformFee: this.platformFee,
      grossRent: this.grossRent,
      securityDeposit: this.securityDeposit,
      totalGuestHold: this.totalGuestHold,
      isCsrDiscountApplied: this.isCsrDiscountApplied,
      isCouponDiscountApplied: this.isCouponDiscountApplied,
      promoCouponCode: this.promoCouponCode,
    };
  }
}

// --- Merged from date-range.vo.ts ---
/**
 * كائن قيمة النطاق الزمني للحجز (DateRangeVO).
 */
export class DateRangeVO {
  public readonly checkInDate: Date;
  public readonly checkOutDate: Date;
  public readonly dates: readonly Date[];
  public readonly nightsCount: number;

  /**
   * إنشاء نطاق زمني صالح ومتحقق منه.
   * @param checkInRaw تاريخ الوصول.
   * @param checkOutRaw تاريخ المغادرة.
   * @param useCaseName اسم حالة الاستخدام لأغراض التتبع والتشخيص.
   */
  constructor(
    checkInRaw: string | Date,
    checkOutRaw: string | Date,
    useCaseName = 'RequestBookingUseCase',
  ) {
    const start = new Date(checkInRaw);
    const end = new Date(checkOutRaw);
    start.setUTCHours(0, 0, 0, 0);
    end.setUTCHours(0, 0, 0, 0);

    if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'INVALID_BOOKING_DATE_RANGE',
        messageAr: 'تاريخ المغادرة يجب أن يكون بعد تاريخ الوصول بيوم واحد على الأقل',
        messageEn: 'checkOutDate must be strictly after checkInDate',
        moduleName: 'bookings',
        useCaseName,
      });
    }

    // حساب تاريخ اليوم بتوقيت القاهرة (UTC+2) بدقة لمنع الحجز بتاريخ سابق (أمس)
    const cairoNow = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const todayCairoUtc = new Date(
      Date.UTC(
        cairoNow.getUTCFullYear(),
        cairoNow.getUTCMonth(),
        cairoNow.getUTCDate(),
      ),
    );
    if (start.getTime() < todayCairoUtc.getTime()) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'BOOKING_PAST_DATE_NOT_ALLOWED',
        messageAr: 'لا يمكن حجز وحدة سكنية بتاريخ وصول في الماضي',
        messageEn: 'checkInDate cannot be in the past',
        moduleName: 'bookings',
        useCaseName,
      });
    }

    const diffDays = Math.round(
      (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
    );
    if (diffDays > 365) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'MAX_BOOKING_DURATION_EXCEEDED',
        messageAr: 'الحد الأقصى لمدة الحجز الواحد عبر المنصة هو 365 ليلة',
        messageEn: 'Maximum booking duration cannot exceed 365 nights',
        moduleName: 'bookings',
        useCaseName,
      });
    }

    const dates: Date[] = [];
    const cursor = new Date(start);
    while (cursor < end) {
      dates.push(new Date(cursor));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    this.checkInDate = start;
    this.checkOutDate = end;
    this.dates = Object.freeze(dates);
    this.nightsCount = dates.length;

    Object.freeze(this);
  }

  /**
   * التحقق مما إذا كان تاريخ معين يقع ضمن النطاق الزمني للإقامة.
   * @param targetDate التاريخ المستهدف للفحص.
   * @returns true إذا كان التاريخ يقع ضمن النطاق.
   */
  public includes(targetDate: Date): boolean {
    const t = new Date(targetDate);
    t.setUTCHours(0, 0, 0, 0);
    const targetMs = t.getTime();
    return targetMs >= this.checkInDate.getTime() && targetMs < this.checkOutDate.getTime();
  }

  /**
   * التحقق من وجود تداخل زمني بين هذا النطاق ونطاق زمني آخر.
   * @param other النطاق الزمني الآخر المقارن.
   * @returns true في حال وجود تداخل في الأيام.
   */
  public overlaps(other: DateRangeVO): boolean {
    return this.checkInDate < other.checkOutDate && this.checkOutDate > other.checkInDate;
  }
}

// --- Merged from promo-coupon.policy.ts ---
export interface RawPromoCouponCandidate {
  readonly code: string;
  readonly discountType: 'PERCENTAGE' | 'FIXED_EGP' | string;
  readonly discountValue: unknown;
  readonly isActive?: boolean;
  readonly validFrom?: Date | string | null;
  readonly validUntil?: Date | string | null;
  readonly maxUses?: number | null;
  readonly usedCount?: number | null;
}

export interface PromoCouponEvaluationResult {
  readonly isValid: boolean;
  readonly failureReasonAr: string;
  readonly couponSnapshot: PromoCouponSnapshot | null;
}

/**
 * تقييم صلاحية كود الخصم الترويجي في لحظة زمنية محددة.
 */
export function evaluatePromoCouponValidity(
  couponRecord: RawPromoCouponCandidate | null | undefined,
  now: Date = new Date(),
): PromoCouponEvaluationResult {
  if (!couponRecord) {
    return {
      isValid: false,
      failureReasonAr: 'كود الكوبون غير موجود في النظام',
      couponSnapshot: null,
    };
  }

  if (couponRecord.isActive === false) {
    return {
      isValid: false,
      failureReasonAr: 'هذا الكوبون تم إيقافه مؤقتاً من قِبل إدارة المنصة',
      couponSnapshot: null,
    };
  }

  if (couponRecord.validFrom && new Date(couponRecord.validFrom) > now) {
    return {
      isValid: false,
      failureReasonAr: 'هذا الكوبون لم يبدأ سريانه بعد',
      couponSnapshot: null,
    };
  }

  if (couponRecord.validUntil && new Date(couponRecord.validUntil) < now) {
    return {
      isValid: false,
      failureReasonAr: 'عفواً، انتهت فترة صلاحية هذا الكوبون',
      couponSnapshot: null,
    };
  }

  if (
    couponRecord.maxUses !== null &&
    couponRecord.maxUses !== undefined &&
    Number(couponRecord.maxUses) > 0 &&
    Number(couponRecord.usedCount || 0) >= Number(couponRecord.maxUses)
  ) {
    return {
      isValid: false,
      failureReasonAr: 'تم استنفاد الحد الأقصى لاستخدام هذا الكوبون',
      couponSnapshot: null,
    };
  }

  return {
    isValid: true,
    failureReasonAr: '',
    couponSnapshot: {
      code: couponRecord.code,
      discountType:
        couponRecord.discountType === 'FIXED' ||
        couponRecord.discountType === 'FIXED_EGP'
          ? 'FIXED_EGP'
          : 'PERCENTAGE',
      discountValue: Number(couponRecord.discountValue),
      isActive: Boolean(couponRecord.isActive ?? true),
      validFrom: couponRecord.validFrom
        ? String(couponRecord.validFrom)
        : undefined,
      validUntil: couponRecord.validUntil
        ? String(couponRecord.validUntil)
        : undefined,
      maxUses:
        couponRecord.maxUses !== null && couponRecord.maxUses !== undefined
          ? Number(couponRecord.maxUses)
          : null,
      usedCount: Number(couponRecord.usedCount || 0),
    },
  };
}

// --- Merged from booking.repository.port.ts ---
export interface CouponValidationContext {
  readonly property: {
    readonly id: string;
    readonly nightlyPrice: number;
    readonly securityDeposit: number;
    readonly isCsrSupported: boolean;
  } | null;
  readonly financialConfig?: Partial<PlatformFinancialConfigSnapshot>;
  readonly coupon: RawPromoCouponCandidate | null;
}

/**
 * الرمز التعريفي لحقن تبعية مستودع الحجوزات في حاوية NestJS.
 */
export const BOOKING_REPOSITORY_PORT = Symbol('BOOKING_REPOSITORY_PORT');

/**
 * نوع الحجز المدمج مع كافة العلاقات المرتبطة (العقار، المضيف، الصور، الضيف، العقد الرقمي، النزاعات، ودفتر الأستاذ).
 */
export type BookingWithRelations = Booking & {
  property: Property & {
    host: User & { kycVerification?: KycVerification | null };
    images: PropertyImage[];
  };
  guest: User & { kycVerification?: KycVerification | null };
  digitalContract?: DigitalContract | null;
  dispute?: Dispute | null;
  depositClaim?: DepositClaim | null;
  ledgerEntries?: LedgerEntry[];
};

/**
 * معلمات إنشاء حجز مع قفل تواريخ مؤقت (Soft Lock).
 */
export interface CreateSoftLockedBookingParams {
  readonly propertyId: string;
  readonly guestId: string;
  readonly checkInDate: Date;
  readonly checkOutDate: Date;
  readonly dates: readonly Date[];
  readonly nightsCount: number;
  readonly companionsCount: number;
  readonly guestPurpose?: string;
  readonly paymentMethod: string;
  readonly applyCsrSubsidy?: boolean;
  readonly promoCouponCode?: string;
  readonly roomsBooked?: number;
  readonly acceptedLegalLiability?: boolean;
  readonly occupantRelation?: string;
  readonly lockedUntil: Date;
  readonly contractHashFactory: (bookingId: string, legalText: string) => string;
}

/**
 * معلمات اعتماد وتأكيد الحجز من قِبل المضيف.
 */
export interface ApproveBookingParams {
  readonly bookingId: string;
  readonly checkInOtp: string;
  readonly checkInQrToken: string;
  readonly checkOutOtp: string;
  readonly checkOutQrToken: string;
}

/**
 * معلمات رفض طلب الحجز من قِبل المضيف.
 */
export interface RejectBookingParams {
  readonly bookingId: string;
  readonly reason?: string;
}

/**
 * معلمات تنفيذ إلغاء الحجز القائم على تحديد الطرف المخطئ وتوزيع المستحقات المالية.
 */
export interface ExecuteFaultBasedAbortParams {
  readonly bookingId: string;
  readonly actorId: string;
  readonly scenario: AbortReasonScenario;
  readonly notes?: string;
  readonly evidenceImageUrls?: readonly string[];
  readonly nightsStayed?: number;
}

/**
 * معلمات تقديم مطالبة بالتعويض عن تلفيات أو أضرار عند المغادرة.
 */
export interface FileCheckoutDamageClaimParams {
  readonly bookingId: string;
  readonly hostId: string;
  readonly claimedAmount: number;
  readonly description: string;
  readonly evidenceImageUrls: readonly string[];
}

/**
 * معلمات تمديد فترة إقامة الحجز.
 */
export interface ExtendBookingStayParams {
  readonly bookingId: string;
  readonly additionalNights: number;
}

/**
 * واجهة منفذ مستودع الحجوزات (IBookingRepository).
 */
export interface IBookingRepository {
  /** البحث عن الحجز بمعرفه شاملاً العلاقات */
  findById(bookingId: string): Promise<BookingWithRelations | null>;
  /** جلب كافة الحجوزات في النظام */
  listAll(): Promise<BookingWithRelations[]>;
  /** استعراض حجوزات ضيف محدد */
  listByGuestId(guestId: string): Promise<BookingWithRelations[]>;
  /** استعراض حجوزات مضيف محدد */
  listByHostId(hostId: string): Promise<BookingWithRelations[]>;
  /** إنشاء معاملة حجز بقفل مؤقت وتجميد مالي */
  createSoftLockedBookingTransaction(
    params: CreateSoftLockedBookingParams,
  ): Promise<BookingWithRelations>;
  /** اعتماد الحجز من المضيف وتوليد رموز التحقق */
  approveBookingTransaction(
    params: ApproveBookingParams,
  ): Promise<BookingWithRelations>;
  /** رفض طلب الحجز وإلغاء حجز الأموال */
  rejectBookingTransaction(
    params: RejectBookingParams,
  ): Promise<BookingWithRelations>;
  /** تحرير الأقفال المؤقتة المنتهية الصلاحية */
  releaseExpiredSoftLocks(now: Date): Promise<number>;
  /** مزامنة الحجوزات المنتهية واستعادة سعة الغرف والشقق تلقائياً */
  syncExpiredBookingsAndRestoreCapacity?(now: Date): Promise<number>;
  /** التحقق من مصافحة تسجيل الوصول وتحويل أموال الإسكرو */
  verifyCheckInHandshakeTransaction(
    bookingId: string,
  ): Promise<BookingWithRelations>;
  /** التحقق من إخلاء الطرف عند المغادرة وتحرير الوديعة */
  verifyCheckoutClearanceTransaction(
    bookingId: string,
  ): Promise<BookingWithRelations>;
  /** بدء إجراءات المغادرة الأحادية وتحديد مهلة فحص العقار */
  initiateUnilateralCheckoutTransaction(
    bookingId: string,
    inspectionExpiresAt: Date,
  ): Promise<BookingWithRelations>;
  /** تنفيذ الإلغاء القائم على الخطأ والتسوية المالية في دفتر الأستاذ */
  executeFaultBasedAbortTransaction(
    params: ExecuteFaultBasedAbortParams,
  ): Promise<BookingWithRelations>;
  /** تسجيل مطالبة تعويض عن التلفيات وتجميد الوديعة */
  fileCheckoutDamageClaimTransaction(
    params: FileCheckoutDamageClaimParams,
  ): Promise<BookingWithRelations>;
  /** تمديد مدة الإقامة واحتساب الفروق المالية */
  extendBookingStayTransaction(
    params: ExtendBookingStayParams,
  ): Promise<BookingWithRelations>;
  /** جلب سياق التحقق من الكوبون الترويجي وتفاصيل العقار والسياسة المالية */
  findCouponValidationContext(
    propertyId: string,
    cleanCode: string,
  ): Promise<CouponValidationContext>;
  /** جلب سياق الفحص السريع قبل الحجز (الضيف، العقار، السياسة المالية، الكوبون) */
  getPreBookingCheckContext?(
    guestId: string,
    propertyId: string,
    cleanCouponCode?: string,
  ): Promise<{
    readonly cachedGuest: any;
    readonly cachedProp: any;
    readonly finConfig: any;
    readonly matchedCoupon: any;
  }>;
}

// --- Merged from booking-app.dto.ts ---
export interface BookingViewerContext {
  readonly id?: string;
  readonly role?: UserRole;
}

/**
 * كائن نقل بيانات الحجز المسلسل والآمن للواجهة الأمامية.
 */
export interface SerializedBookingDto {
  readonly id: string;
  readonly bookingId: string;
  readonly propertyId: string;
  readonly propertyTitleAr: string;
  readonly propertyImage: string;
  readonly safeZoneNameAr: string;
  readonly governorateAr: string;
  readonly guestId: string;
  readonly guestFullNameAr: string;
  readonly guestNameAr: string;
  readonly guestPhone: string;
  readonly guestNationalIdMasked: string;
  readonly hostId: string;
  readonly hostFullNameAr: string;
  readonly hostNameAr: string;
  readonly checkInDate: string;
  readonly checkOutDate: string;
  readonly nightsCount: number;
  readonly companionsCount: number;
  readonly guestPurpose: string | null;
  readonly roomsBooked: number;
  readonly acceptedLegalLiability: boolean;
  readonly liabilityAcceptedAt: string | null;
  readonly occupantRelation: string;
  readonly contractVersionId: string | null;
  readonly legalTermsSnapshot: unknown;
  readonly ownerRulesSnapshot: readonly string[];
  readonly status: string;
  readonly rawStatus: BookingStatus;
  readonly trackingStageIndex: number;
  readonly rentEscrowStatus: string;
  readonly depositHoldStatus: string;
  readonly paymentMethod: string;
  readonly grossRentEgp: number;
  readonly csrDiscountEgp: number;
  readonly netRentEgp: number;
  readonly securityDepositEgp: number;
  readonly platformFeeEgp: number;
  readonly totalEscrowHoldEgp: number;
  readonly hostApprovalExpiresAt: string | null;
  readonly paymobPreAuthTxId: string;
  readonly idempotencyKey: string;
  readonly contractId: string | null;
  readonly guestSignatureHash: string | null;
  readonly hostSignatureHash: string | null;
  readonly checkInOtp: string | null;
  readonly checkInOtpCode: string | null;
  readonly checkInQrToken?: string;
  readonly checkOutOtp: string | null;
  readonly checkOutQrToken?: string;
  readonly unlockedExactAddressAr: string;
  readonly unlockedHostPhone: string;
  readonly floorNumber: number;
  readonly hasElevator: boolean;
  readonly approxLatitude: number;
  readonly approxLongitude: number;
  readonly lockKey: string;
  readonly snapshots: {
    readonly nightlyPriceSnapshot: number;
    readonly securityDepositSnapshot: number;
    readonly houseRulesSnapshot: readonly string[];
  };
  readonly financials: {
    readonly grossRent: number;
    readonly platformFee: number;
    readonly netHostRent: number;
    readonly securityDeposit: number;
    readonly totalHeld: number;
  };
  readonly handshakes: {
    readonly checkInOtp: string | null;
    readonly checkInQrToken: string | null;
    readonly checkOutOtp: string | null;
    readonly checkOutQrToken: string | null;
    readonly actualCheckInAt: string | null;
    readonly actualCheckOutAt: string | null;
    readonly hostApprovalExpiresAt: string | null;
    readonly inspectionExpiresAt: string | null;
  };
  readonly confirmedReveal: {
    readonly exactAddress: string | null;
    readonly exactLat: number;
    readonly exactLng: number;
    readonly hostPhone: string;
    readonly guestPhone: string;
  } | null;
  readonly property: {
    readonly id: string;
    readonly title: string;
    readonly governorate: string;
    readonly city: string;
    readonly safeZoneName: string;
    readonly imageUrl: string;
    readonly images: readonly string[];
  };
  readonly guest: {
    readonly id: string;
    readonly fullName: string;
    readonly avatarUrl: string | null;
    readonly isKycVerified: boolean;
    readonly trustScore: number;
  };
  readonly host: {
    readonly id: string;
    readonly fullName: string;
    readonly avatarUrl: string | null;
    readonly isKycVerified: boolean;
    readonly trustScore: number;
  };
  readonly digitalContract: {
    readonly id: string;
    readonly contractVersionId?: string | null;
    readonly contractHashSha256: string;
    readonly guestSignatureHash?: string;
    readonly hostSignatureHash?: string;
    readonly legalTextAr: string;
    readonly legalTermsSnapshot?: unknown;
    readonly ownerRulesSnapshot?: readonly string[];
    readonly signedAt: string;
  } | null;
  readonly dispute: {
    readonly id: string;
    readonly reasonCode: string;
    readonly status: string;
    readonly resolutionType: string | null;
  } | null;
  readonly disputeRecord?: {
    readonly disputeId: string;
    readonly bookingId: string;
    readonly claimedAmountEgp: number;
    readonly frozenDepositEgp: number;
    readonly reasonAr: string;
    readonly violatedHouseRules?: readonly string[];
    readonly incidentCategory?: string;
    readonly incidentOccurredAtIso?: string | null;
    readonly initiatorId?: string;
    readonly liveEvidenceKeys: readonly string[];
    readonly liveEvidencePhotos: readonly string[];
    readonly depositStatus: string;
    readonly escrowAutoReleaseCancelled: boolean;
    readonly policeReportKitFileName: string;
    readonly policeReportKitPdfUrl: string;
    readonly sha256EvidenceSeal: string;
    readonly createdAtIso: string;
  };
  readonly abortReasonCode: string | null;
  readonly abortNotes: string | null;
  readonly createdAt: string;
  readonly createdAtIso: string;
}

/**
 * تحويل حالة الحجز من تعداد Prisma إلى السلسلة النصية المتوافقة مع واجهة المستخدم.
 * @param status حالة الحجز من قاعدة البيانات.
 * @returns اسم الحالة المعروض في الواجهة الأمامية.
 */
function mapStatusToFrontend(status: BookingStatus): string {
  switch (status) {
    case BookingStatus.AWAITING_HOST_APPROVAL:
      return 'awaiting_host_approval';
    case BookingStatus.CONFIRMED:
      return 'confirmed';
    case BookingStatus.CHECKED_IN:
      return 'active_checked_in';
    case BookingStatus.CHECKOUT_PENDING_INSPECTION:
      return 'checkout_pending_inspection';
    case BookingStatus.COMPLETED:
      return 'completed';
    case BookingStatus.DISPUTED:
      return 'disputed';
    case BookingStatus.CANCELLED:
    case BookingStatus.EXPIRED:
    default:
      return 'cancelled_by_guest';
  }
}

/**
 * تحديد مؤشر مرحلة تتبع الحجز في شريط التقدم المرئي (Stepped Progress Bar).
 * @param status حالة الحجز.
 * @returns رقم المرحلة من 0 إلى 5.
 */
function mapTrackingStageIndex(status: BookingStatus): number {
  switch (status) {
    case BookingStatus.AWAITING_HOST_APPROVAL:
      return 1;
    case BookingStatus.CONFIRMED:
      return 2;
    case BookingStatus.CHECKED_IN:
      return 4;
    case BookingStatus.CHECKOUT_PENDING_INSPECTION:
    case BookingStatus.COMPLETED:
      return 5;
    case BookingStatus.DISPUTED:
      return 5;
    default:
      return 0;
  }
}

/**
 * تحويل التاريخ إلى صيغة ISO أو إرجاع null إذا كانت القيمة فارغة أو غير صالحة.
 * @param val القيمة المراد تحويلها.
 * @returns سلسلة ISO أو null.
 */
function toSafeIsoOrNull(val: any): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  try {
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d.toISOString();
  } catch {
    return null;
  }
}

/**
 * تسلسل كائن الحجز مع علاقاته وتحويله إلى صيغة SerializedBookingDto،
 * مع فك تشفير العنوان الحقيقي فقط عند تأكيد الحجز وحماية خصوصية الأطراف.
 * @param booking سجل الحجز مع الكيانات المرتبطة.
 * @param encryptionService خدمة التشفير المعتمدة لفك تشفير العناوين.
 * @returns كائن الحجز المسلسل والجاهز للعرض.
 */
export function serializeBookingRecord(
  booking: BookingWithRelations,
  encryptionService: EncryptionService,
  viewer?: BookingViewerContext,
): SerializedBookingDto {
  const isConfirmedOrLater = (
    [
      BookingStatus.CONFIRMED,
      BookingStatus.CHECKED_IN,
      BookingStatus.CHECKOUT_PENDING_INSPECTION,
      BookingStatus.COMPLETED,
      BookingStatus.DISPUTED,
    ] as BookingStatus[]
  ).includes(booking.status);

  const property = booking.property || ({} as any);
  const guest = booking.guest || ({} as any);
  const host = property.host || ({} as any);

  const isCheckedInOrLater =
    Boolean(booking.actualCheckInAt) ||
    (
      [
        BookingStatus.CHECKED_IN,
        BookingStatus.CHECKOUT_PENDING_INSPECTION,
        BookingStatus.COMPLETED,
        BookingStatus.DISPUTED,
      ] as BookingStatus[]
    ).includes(booking.status);

  const isOwnerOrAdmin =
    viewer?.role === UserRole.SUPER_ADMIN ||
    (Boolean(viewer?.id) && viewer!.id === (property.hostId || ''));
  const canRevealCheckInSecret =
    isOwnerOrAdmin && booking.status === BookingStatus.CONFIRMED;
  const canRevealCheckOutSecret =
    isOwnerOrAdmin &&
    (booking.status === BookingStatus.CHECKED_IN ||
      booking.status === BookingStatus.CHECKOUT_PENDING_INSPECTION);

  let exactStreetAddress: string | null = null;
  if (isConfirmedOrLater && property.encryptedAddress) {
    try {
      exactStreetAddress = encryptionService.decryptText(
        property.encryptedAddress,
      );
    } catch {
      exactStreetAddress = property.city || null;
    }
  }

  const imageUrls =
    property.images && property.images.length > 0
      ? [...property.images]
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
          .map((img) => resolvePublicAssetUrl(img.imageUrl))
      : [resolvePublicAssetUrl(DEFAULT_PROPERTY_IMAGE_KEY)];

  const grossRentEgp = toSafeNumber(booking.grossRent, 0);
  const netRentEgp = toSafeNumber(booking.netHostRent, grossRentEgp);
  const securityDepositEgp = toSafeNumber(booking.securityDeposit, 0);
  const platformFeeEgp = toSafeNumber(booking.platformFee, 0);
  const nightsCount = Math.max(1, toSafeNumber(booking.nightsCount, 1));
  const nightlyPrice = toSafeNumber(booking.nightlyPriceSnapshot, 0);
  const listRentEgp = Number((nightlyPrice * nightsCount).toFixed(2));
  const csrDiscountEgp = Math.max(
    0,
    toSafeNumber(
      (booking as any).commissionDiscountAmount ??
        (booking as any).financialSnapshotJson?.csrDiscount,
      Math.max(0, Number((listRentEgp - grossRentEgp).toFixed(2))),
    ),
  );
  const totalEscrowHoldEgp = grossRentEgp + securityDepositEgp;

  const unlockedAddressAr = isConfirmedOrLater
    ? exactStreetAddress || `${property.safeZoneName || 'منطقة آمنة'} — ${property.governorate || 'القاهرة'}`
    : 'يظهر العنوان الدقيق تلقائياً فور موافقة المالك وتأكيد الحجز';

  const unlockedHostPhone = isConfirmedOrLater
    ? host.phoneNumber || ''
    : host.phoneNumber
      ? `${maskPhoneNumber(host.phoneNumber)} (يُفتح فور تأكيد الحجز)`
      : 'يُفتح فور تأكيد الحجز';

  const unlockedGuestPhone = isConfirmedOrLater
    ? guest.phoneNumber || ''
    : guest.phoneNumber
      ? `${maskPhoneNumber(guest.phoneNumber)} (يُفتح فور تأكيد الحجز)`
      : 'يُفتح فور تأكيد الحجز';

  return {
    id: booking.id,
    bookingId: booking.id,
    propertyId: booking.propertyId,
    propertyTitleAr: property.title || 'وحدة سكنية موثقة',
    propertyImage: imageUrls[0],
    safeZoneNameAr: property.safeZoneName || 'منطقة آمنة',
    governorateAr: property.governorate || 'القاهرة',
    guestId: booking.guestId,
    guestFullNameAr: guest.fullName || 'ضيف موثق',
    guestNameAr: guest.fullName || 'ضيف موثق',
    guestPhone: unlockedGuestPhone,
    guestNationalIdMasked:
      guest.kycVerification?.nationalIdMasked ||
      (guest.isKycVerified ? 'رقم قومي موثق (مخفي)' : 'غير موثق بعد'),
    hostId: property.hostId || '',
    hostFullNameAr: host.fullName || 'المُضيف',
    hostNameAr: host.fullName || 'المُضيف',
    checkInDate: toSafeIso(booking.checkInDate).slice(0, 10),
    checkOutDate: toSafeIso(booking.checkOutDate).slice(0, 10),
    nightsCount,
    companionsCount: toSafeNumber(booking.companionsCount, 1),
    guestPurpose: booking.guestPurpose ?? null,
    roomsBooked: Math.max(1, toSafeNumber((booking as any).roomsBooked, 1)),
    acceptedLegalLiability: Boolean((booking as any).acceptedLegalLiability),
    liabilityAcceptedAt: toSafeIsoOrNull((booking as any).liabilityAcceptedAt),
    occupantRelation: String((booking as any).occupantRelation || 'لنفسي'),
    contractVersionId: (booking as any).contractVersionId ?? null,
    legalTermsSnapshot: (booking as any).legalTermsSnapshot ?? {},
    ownerRulesSnapshot: Array.isArray((booking as any).ownerRulesSnapshot)
      ? ((booking as any).ownerRulesSnapshot as unknown[]).map((r) => String(r)).filter(Boolean)
      : Array.isArray(booking.houseRulesSnapshot)
        ? (booking.houseRulesSnapshot as unknown[]).map((r) => String(r)).filter(Boolean)
        : [],
    status: mapStatusToFrontend(booking.status),
    rawStatus: booking.status,
    trackingStageIndex: mapTrackingStageIndex(booking.status),
    rentEscrowStatus: booking.rentEscrowStatus || 'AUTHORIZED_HOLD',
    depositHoldStatus: booking.depositHoldStatus || 'AUTHORIZED_HOLD',
    paymentMethod: booking.paymentMethod || 'CARD',
    grossRentEgp,
    csrDiscountEgp,
    netRentEgp,
    securityDepositEgp,
    platformFeeEgp,
    totalEscrowHoldEgp,
    hostApprovalExpiresAt: toSafeIsoOrNull(
      booking.hostApprovalExpiresAt ?? (booking as any).softLockExpiresAt,
    ),
    paymobPreAuthTxId: `PAYMOB-ESCROW-${booking.id.slice(0, 8).toUpperCase()}`,
    idempotencyKey: `rahal-idem-${booking.id.slice(0, 12)}`,
    contractId: isCheckedInOrLater ? booking.digitalContract?.id || null : null,
    guestSignatureHash: isCheckedInOrLater
      ? booking.digitalContract?.guestSignatureHash ||
        booking.digitalContract?.contractHashSha256 ||
        null
      : null,
    hostSignatureHash: isCheckedInOrLater
      ? booking.digitalContract?.hostSignatureHash || null
      : null,
    checkInOtp: canRevealCheckInSecret ? booking.checkInOtp : null,
    checkInOtpCode: canRevealCheckInSecret ? booking.checkInOtp : null,
    checkInQrToken: canRevealCheckInSecret
      ? booking.checkInQrToken || undefined
      : undefined,
    checkOutOtp: canRevealCheckOutSecret ? booking.checkOutOtp : null,
    checkOutQrToken: canRevealCheckOutSecret
      ? booking.checkOutQrToken || undefined
      : undefined,
    unlockedExactAddressAr: unlockedAddressAr,
    unlockedHostPhone,
    floorNumber: toSafeNumber(property.floorNumber, 1),
    hasElevator: Boolean(property.hasElevator ?? true),
    approxLatitude: isConfirmedOrLater
      ? toSafeNumber(property.exactLat, 30.0)
      : toSafeNumber(property.obfuscatedLat, 30.0),
    approxLongitude: isConfirmedOrLater
      ? toSafeNumber(property.exactLng, 31.0)
      : toSafeNumber(property.obfuscatedLng, 31.0),
    lockKey: `lock:property:${booking.propertyId}:${toSafeIso(booking.checkInDate).slice(0, 10)}`,
    snapshots: {
      nightlyPriceSnapshot: nightlyPrice,
      securityDepositSnapshot: securityDepositEgp,
      houseRulesSnapshot:
        Array.isArray(booking.houseRulesSnapshot) &&
        booking.houseRulesSnapshot.length > 0
          ? (booking.houseRulesSnapshot as string[])
          : Array.isArray(property.houseRules)
            ? (property.houseRules as string[])
            : [],
    },
    financials: {
      grossRent: grossRentEgp,
      platformFee: platformFeeEgp,
      netHostRent: netRentEgp,
      securityDeposit: securityDepositEgp,
      totalHeld: totalEscrowHoldEgp,
    },
    handshakes: {
      checkInOtp: canRevealCheckInSecret ? booking.checkInOtp : null,
      checkInQrToken: canRevealCheckInSecret ? booking.checkInQrToken : null,
      checkOutOtp: canRevealCheckOutSecret ? booking.checkOutOtp : null,
      checkOutQrToken: canRevealCheckOutSecret ? booking.checkOutQrToken : null,
      actualCheckInAt: toSafeIsoOrNull(booking.actualCheckInAt),
      actualCheckOutAt: toSafeIsoOrNull(booking.actualCheckOutAt),
      hostApprovalExpiresAt: toSafeIsoOrNull(
      booking.hostApprovalExpiresAt ?? (booking as any).softLockExpiresAt,
    ),
      inspectionExpiresAt: toSafeIsoOrNull(booking.inspectionExpiresAt),
    },
    confirmedReveal: isConfirmedOrLater
      ? {
          exactAddress: exactStreetAddress,
          exactLat: toSafeNumber(property.exactLat, 30.0),
          exactLng: toSafeNumber(property.exactLng, 31.0),
          hostPhone: host.phoneNumber || '',
          guestPhone: guest.phoneNumber || '',
        }
      : null,
    property: {
      id: property.id || booking.propertyId,
      title: property.title || 'وحدة سكنية موثقة',
      governorate: property.governorate || 'القاهرة',
      city: property.city || 'القاهرة',
      safeZoneName: property.safeZoneName || 'منطقة آمنة',
      imageUrl: imageUrls[0],
      images: imageUrls,
    },
    guest: {
      id: guest.id || booking.guestId,
      fullName: guest.fullName || 'ضيف موثق',
      avatarUrl: guest.avatarUrl ? resolvePublicAssetUrl(guest.avatarUrl) : null,
      isKycVerified: Boolean(guest.isKycVerified),
      trustScore: toSafeNumber(guest.trustScore, 4.9),
    },
    host: {
      id: host.id || property.hostId || '',
      fullName: host.fullName || 'مُضيف موثق',
      avatarUrl: host.avatarUrl ? resolvePublicAssetUrl(host.avatarUrl) : null,
      isKycVerified: Boolean(host.isKycVerified),
      trustScore: toSafeNumber(host.trustScore, 4.9),
    },
    digitalContract:
      isCheckedInOrLater && booking.digitalContract
        ? {
          id: booking.digitalContract.id,
          contractVersionId: (booking.digitalContract as any).contractVersionId ?? (booking as any).contractVersionId ?? null,
          contractHashSha256: booking.digitalContract.contractHashSha256,
          guestSignatureHash: booking.digitalContract.guestSignatureHash,
          hostSignatureHash: booking.digitalContract.hostSignatureHash,
          legalTextAr: booking.digitalContract.legalTextAr,
          legalTermsSnapshot: (booking.digitalContract as any).legalTermsSnapshot ?? (booking as any).legalTermsSnapshot ?? {},
          ownerRulesSnapshot: Array.isArray((booking.digitalContract as any).ownerRulesSnapshot)
            ? ((booking.digitalContract as any).ownerRulesSnapshot as unknown[]).map((r) => String(r)).filter(Boolean)
            : [],
          signedAt: toSafeIso(booking.digitalContract.signedAt),
        }
      : null,
    dispute: booking.dispute
      ? {
          id: booking.dispute.id,
          reasonCode: booking.dispute.reasonCode,
          status: booking.dispute.status,
          resolutionType: booking.dispute.resolutionType,
        }
      : null,
    disputeRecord: booking.dispute
      ? {
          disputeId: booking.dispute.id,
          bookingId: booking.id,
          claimedAmountEgp: toSafeNumber(booking.dispute.claimedAmount, 0),
          frozenDepositEgp: securityDepositEgp,
          reasonAr: booking.dispute.description,
          violatedHouseRules: Array.isArray(
            (booking.dispute as any).violatedHouseRulesJson,
          )
            ? ((booking.dispute as any).violatedHouseRulesJson as string[])
            : [],
          incidentCategory:
            (booking.dispute as any).incidentCategory ||
            booking.dispute.reasonCode,
          incidentOccurredAtIso: toSafeIsoOrNull(
            (booking.dispute as any).incidentOccurredAt,
          ),
          initiatorId: booking.dispute.initiatorId,
          liveEvidenceKeys: Array.isArray(booking.dispute.evidenceImageUrls)
            ? (booking.dispute.evidenceImageUrls as string[])
            : [],
          liveEvidencePhotos: Array.isArray(booking.dispute.evidenceImageUrls)
            ? (booking.dispute.evidenceImageUrls as string[])
            : [],
          depositStatus:
            booking.dispute.status === 'OPEN'
              ? 'FROZEN_IN_ESCROW'
              : booking.dispute.status,
          escrowAutoReleaseCancelled: true,
          policeReportKitFileName: `${(booking.dispute as any).caseRef || `RHL-DSP-2026-${booking.id.replace(/[^a-fA-F0-9]/g, '').slice(0, 8).toUpperCase()}`}.pdf`,
          policeReportKitPdfUrl: `/api/v1/disputes/booking/${booking.id}/police-report.pdf`,
          sha256EvidenceSeal:
            (booking.dispute as any).evidenceBundleHash ||
            booking.dispute.evidenceSealHash ||
            '',
          createdAtIso: toSafeIso(booking.dispute.createdAt),
        }
      : undefined,
    abortReasonCode: booking.abortReasonCode,
    abortNotes: booking.abortNotes,
    createdAt: toSafeIso(booking.createdAt),
    createdAtIso: toSafeIso(booking.createdAt),
  };
}

// --- Merged from validate-promo-coupon.use-case.ts ---
export interface ValidatePromoCouponCommand {
  readonly code: string;
  readonly propertyId: string;
  readonly nightsCount?: number;
  readonly applyCsrDiscount?: boolean;
  readonly roomsBooked?: number;
}

@Injectable()
export class ValidatePromoCouponUseCase {
  constructor(
    @Inject(BOOKING_REPOSITORY_PORT)
    private readonly bookingRepository: IBookingRepository,
  ) {}

  async execute(command: ValidatePromoCouponCommand) {
    const cleanCode = (command.code || '').trim().toUpperCase();
    const context = await this.bookingRepository.findCouponValidationContext(
      command.propertyId,
      cleanCode,
    );

    if (!context.property) {
      return {
        isValid: false,
        messageAr: 'الوحدة السكنية غير موجودة',
        messageEn: 'Property not found',
        breakdown: null,
      };
    }

    const evaluation = evaluatePromoCouponValidity(context.coupon);

    const roomsCount = Math.max(1, Math.floor(Number(command.roomsBooked) || 1));
    const money = new BookingMoneyVO(
      Number(context.property.nightlyPrice) * roomsCount,
      command.nightsCount || 1,
      Number(context.property.securityDeposit),
      command.applyCsrDiscount === true && context.property.isCsrSupported,
      evaluation.isValid ? evaluation.couponSnapshot : null,
      context.financialConfig,
    );

    const statusMessageAr = evaluation.isValid
      ? `تم تطبيق الكوبون بنجاح! خصم ${money.couponDiscount} ج.م من عمولة المنصة (إيجار المالك محفوظ 100%)`
      : evaluation.failureReasonAr;

    return {
      isValid: evaluation.isValid,
      valid: evaluation.isValid,
      code: cleanCode,
      discountType: evaluation.couponSnapshot?.discountType || 'PERCENTAGE',
      discountValue: evaluation.couponSnapshot?.discountValue || 0,
      commissionDiscountAmount: money.couponDiscount,
      couponDiscountAmount: money.couponDiscount,
      baseRent: money.listRent,
      basePlatformFee: money.basePlatformFee,
      finalPlatformFee: money.finalPlatformFee,
      netHostRent: money.netHostRent,
      totalBeforeDeposit: money.grossRent,
      securityDeposit: money.securityDeposit,
      totalWithDeposit: money.totalGuestHold,
      totalRequiredFromGuest: money.totalGuestHold,
      notesAr: statusMessageAr,
      messageAr: statusMessageAr,
      breakdown: {
        nightlyPrice: money.nightlyPrice,
        nightsCount: money.nightsCount,
        listRent: money.listRent,
        netHostRent: money.netHostRent,
        basePlatformFee: money.basePlatformFee,
        csrDiscountFromCommission: money.csrDiscount,
        couponDiscountFromCommission: money.couponDiscount,
        totalCommissionDiscount: money.totalDiscount,
        finalPlatformFee: money.finalPlatformFee,
        grossRent: money.grossRent,
        securityDeposit: money.securityDeposit,
        totalGuestPayable: money.totalGuestHold,
      },
    };
  }
}

// --- Merged from request-booking.use-case.ts ---
/**
 * أمر تقديم طلب حجز لوحدة سكنية لفترة معينة.
 */
export interface RequestBookingCommand {
  readonly propertyId: string;
  readonly guestId: string;
  readonly checkInDate: string;
  readonly checkOutDate: string;
  readonly companionsCount?: number;
  readonly guestPurpose?: string;
  readonly paymentMethod?: string;
  readonly applyCsrSubsidy?: boolean;
  readonly promoCouponCode?: string;
  readonly roomsBooked?: number;
  readonly acceptedLegalLiability?: boolean;
  readonly occupantRelation?: string;
  readonly idempotencyKey?: string | null;
}

/**
 * حالة استخدام معالجة طلب الحجز، قفل التواريخ، وحجز مبالغ الإسكرو.
 */
@Injectable()
export class RequestBookingUseCase {
  constructor(
    @Inject(BOOKING_REPOSITORY_PORT)
    private readonly bookingRepository: IBookingRepository,
    private readonly encryptionService: EncryptionService,
  ) {}

  /**
   * Validates guest eligibility, property availability, audience policy, and wallet balance,
   * then creates a soft-locked booking in a PostgreSQL transaction.
   */
  async execute(command: RequestBookingCommand): Promise<SerializedBookingDto> {
    return this.executeCore(command);
  }

  private async executeCore(
    command: RequestBookingCommand,
  ): Promise<SerializedBookingDto> {
    // [خطوة 2] تنقية المدخلات والتحقق من سلامة النطاق الزمني [checkIn, checkOut) عبر Value Object.
    const cleanPropertyId = command.propertyId?.trim();
    if (!cleanPropertyId) {
      throw AppDomainException.badRequest({
        errorCode: 'PROPERTY_ID_REQUIRED',
        messageAr: 'معرف الوحدة السكنية مطلوب لطلب الحجز',
        messageEn: 'Property ID is required to request booking',
        moduleName: 'bookings',
        useCaseName: RequestBookingUseCase.name,
      });
    }

    const cleanGuestId = command.guestId?.trim();
    if (!cleanGuestId) {
      throw AppDomainException.badRequest({
        errorCode: 'GUEST_ID_REQUIRED',
        messageAr: 'معرف المستأجر مطلوب لطلب الحجز',
        messageEn: 'Guest ID is required to request booking',
        moduleName: 'bookings',
        useCaseName: RequestBookingUseCase.name,
      });
    }

    const dateRange = new DateRangeVO(
      command.checkInDate,
      command.checkOutDate,
      RequestBookingUseCase.name,
    );

    // [خطوة 3] فحص استباقي O(1) للهوية البيومترية (KYC) ونشاط الحساب وتوافر الوحدة ومنع حجز المالك لعقاره.
    // O(1) Pre-Booking Mandatory Checks (Ownership, Visibility, Wallet Balance, KYC)
    const cleanCoupon = command.promoCouponCode?.trim().toUpperCase();
    const preContext = this.bookingRepository.getPreBookingCheckContext
      ? await this.bookingRepository.getPreBookingCheckContext(
          cleanGuestId,
          cleanPropertyId,
          cleanCoupon,
        )
      : {
          cachedGuest: null,
          cachedProp: null,
          finConfig: undefined,
          matchedCoupon: null,
        };
    const { cachedGuest, cachedProp, finConfig, matchedCoupon } = preContext;
    if (cachedGuest) {
      if (cachedGuest.isKycVerified === false) {
        throw AppDomainException.forbidden({
          errorCode: 'KYC_VERIFICATION_REQUIRED',
          messageAr: 'يتطلب حجز الشقة توثيق الهوية بالرقم القومي المصري عبر الكاميرا الحية (/kyc) أولاً',
          messageEn: 'Live KYC National ID verification is required before requesting a booking',
          moduleName: 'bookings',
          useCaseName: RequestBookingUseCase.name,
        });
      }
      if (cachedGuest.isActive === false) {
        throw AppDomainException.forbidden({
          errorCode: 'USER_ACCOUNT_DEACTIVATED',
          messageAr: 'الحساب موقوف حالياً ولا يمكنه إجراء حجوزات جديدة',
          messageEn: 'User account is suspended or deactivated',
          moduleName: 'bookings',
          useCaseName: RequestBookingUseCase.name,
        });
      }
    }
    if (cachedProp) {
      if (
        (cachedProp as any).isPaused === true ||
        cachedProp.isActive === false ||
        (cachedProp as any).status === 'PAUSED' ||
        cachedProp.isApproved === false ||
        (cachedProp.moderationStatus && (cachedProp.moderationStatus.toUpperCase() === 'SUSPENDED' || cachedProp.moderationStatus.toUpperCase() === 'REJECTED'))
      ) {
        throw AppDomainException.badRequest({
          errorCode: 'PROPERTY_NOT_AVAILABLE_FOR_RENT',
          messageAr: 'هذا العقار متوقف مؤقتاً أو غير معروض للإيجار حالياً',
          messageEn: 'Property is paused or unavailable for rent',
          moduleName: 'bookings',
          useCaseName: RequestBookingUseCase.name,
        });
      }

      if (cleanGuestId === cachedProp.hostId || (cachedProp.host && cleanGuestId === cachedProp.host.id)) {
        throw AppDomainException.forbidden({
          errorCode: 'CANNOT_BOOK_OWN_PROPERTY',
          messageAr: 'لا يمكنك استئجار عقارك الخاص (أنت مالك الوحدة السكنية)',
          messageEn: 'Host cannot book their own property',
          moduleName: 'bookings',
          useCaseName: RequestBookingUseCase.name,
        });
      }

      // [خطوة 4] التحقق من الحد الأقصى لعدد النزلاء + تقييم سياسة فئة الجمهور وإقرار المسؤولية.
      const effectiveRoomsPre = Math.max(
        1,
        Math.floor(Number(command.roomsBooked) || 1),
      );
      const requestedCompanions = Math.max(1, command.companionsCount ?? 1);
      const maxAllowedOccupants =
        Math.max(1, Number((cachedProp as any).maxOccupants ?? 2)) *
        effectiveRoomsPre;
      if (requestedCompanions > maxAllowedOccupants) {
        throw AppDomainException.badRequest({
          errorCode: 'MAX_OCCUPANTS_EXCEEDED',
          messageAr: `عدد النزلاء المطلوب (${requestedCompanions}) يتجاوز الحد الأقصى المسموح به للوحدة (${maxAllowedOccupants} نزلاء)`,
          messageEn: `Requested companions (${requestedCompanions}) exceeds max occupants (${maxAllowedOccupants})`,
          moduleName: 'bookings',
          useCaseName: RequestBookingUseCase.name,
        });
      }

      if (cachedGuest) {
        const targetAudience = normalizeTargetAudience(
          (cachedProp as any).targetAudience,
          cachedProp.allowedGender,
        );
        const verifiedGender =
          (cachedGuest as any).kycVerification?.genderOnId || cachedGuest.gender;
        evaluateAudienceLiabilityRequirement({
          targetAudience,
          guestGender: verifiedGender,
          guestUserType: (cachedGuest as any).userType,
          occupantRelation: command.occupantRelation,
          acceptedLegalLiability: command.acceptedLegalLiability,
          useCaseName: RequestBookingUseCase.name,
        });
      }
    }

    // [خطوة 5] حساب التكلفة الإجمالية والضمان والكوبون عبر BookingMoneyVO والتحقق من كفاية رصيد المحفظة (402).
    if (cachedGuest && cachedProp) {
      const effectiveRooms = Math.max(1, Math.floor(command.roomsBooked ?? 1));
      const preCheckMoney = new BookingMoneyVO(
        Number(cachedProp.nightlyPrice) * effectiveRooms,
        dateRange.nightsCount,
        Number(cachedProp.securityDeposit),
        command.applyCsrSubsidy === true && Boolean(cachedProp.isCsrSupported),
        matchedCoupon as any,
        finConfig as any,
      );
      const guestAvailableEgp = Number(cachedGuest.availableWalletBalance ?? 0);
      if (guestAvailableEgp < preCheckMoney.totalGuestHold) {
        const deficitEgp = Number(
          (preCheckMoney.totalGuestHold - guestAvailableEgp).toFixed(2),
        );
        throw new AppDomainException({
          statusCode: HttpStatus.PAYMENT_REQUIRED,
          errorCode: 'INSUFFICIENT_WALLET_BALANCE',
          messageAr: `رصيد محفظتك الحالي (${guestAvailableEgp} ج.م) غير كافٍ لتغطية إجمالي الحجز والتأمين (${preCheckMoney.totalGuestHold} ج.م). يرجى شحن المحفظة بمبلغ ${deficitEgp} ج.م أولاً.`,
          messageEn: `Insufficient wallet balance (${guestAvailableEgp} EGP) to cover total booking hold (${preCheckMoney.totalGuestHold} EGP). Please top up ${deficitEgp} EGP first.`,
          moduleName: 'bookings',
          useCaseName: RequestBookingUseCase.name,
        });
      }
    }

    // Host approval window timeout from platform financial configuration
    const hostTimeoutMinutes = Math.max(
      5,
      Number(
        (finConfig as any)?.hostApprovalTimeoutMinutes ??
          BOOKING_SOFT_LOCK_TTL_MINUTES,
      ),
    );
    const hostTimeoutMs = hostTimeoutMinutes * 60 * 1000;
    const lockedUntil = new Date(Date.now() + hostTimeoutMs);

    // Create the booking and lock availability dates atomically in PostgreSQL
    const created = await this.bookingRepository.createSoftLockedBookingTransaction({
      propertyId: cleanPropertyId,
      guestId: cleanGuestId,
      checkInDate: dateRange.checkInDate,
      checkOutDate: dateRange.checkOutDate,
      dates: dateRange.dates,
      nightsCount: dateRange.nightsCount,
      companionsCount: Math.max(1, command.companionsCount ?? 1),
      guestPurpose: command.guestPurpose?.trim(),
      paymentMethod: 'WALLET',
      applyCsrSubsidy: command.applyCsrSubsidy === true,
      promoCouponCode: command.promoCouponCode?.trim(),
      roomsBooked: Math.max(1, Math.floor(Number(command.roomsBooked) || 1)),
      acceptedLegalLiability: command.acceptedLegalLiability === true,
      occupantRelation: command.occupantRelation?.trim() || 'لنفسي',
      lockedUntil,
      contractHashFactory: (bookingId, legalText) =>
        this.encryptionService.sha256(`${bookingId}:${legalText}`),
    });

    return serializeBookingRecord(created, this.encryptionService, {
      id: cleanGuestId,
      role: UserRole.GUEST,
    });
  }
}

// --- Merged from get-booking-details.use-case.ts ---
/**
 * حالة استخدام جلب تفاصيل الحجوزات واستعراض القوائم وتمديد الإقامة.
 */
@Injectable()
export class GetBookingDetailsUseCase {
  constructor(
    @Inject(BOOKING_REPOSITORY_PORT)
    private readonly bookingRepository: IBookingRepository,
    private readonly encryptionService: EncryptionService,
  ) {}

  /**
   * جلب تفاصيل حجز محدد بالمعرف مع التحقق من الصلاحيات والملكية.
   * @param bookingId معرف الحجز.
   * @param actor بيانات المستخدم المنفذ وصلاحياته.
   * @returns كائن الحجز المسلسل.
   */
  async getById(
    bookingId: string,
    actor?: Pick<User, 'id' | 'role'>,
  ): Promise<SerializedBookingDto> {
    const cleanBookingId = bookingId?.trim();
    if (!cleanBookingId) {
      throw AppDomainException.badRequest({
        errorCode: 'BOOKING_ID_REQUIRED',
        messageAr: 'معرف الحجز مطلوب لاسترجاع التفاصيل',
        messageEn: 'Booking ID is required to fetch booking details',
        moduleName: 'bookings',
        useCaseName: GetBookingDetailsUseCase.name,
      });
    }

    const booking = await this.bookingRepository.findById(cleanBookingId);
    if (!booking) {
      throw new BookingNotFoundException(GetBookingDetailsUseCase.name);
    }

    if (
      actor &&
      actor.role !== UserRole.SUPER_ADMIN &&
      booking.guestId !== actor.id &&
      booking.property.hostId !== actor.id
    ) {
      throw new BookingOwnershipException(GetBookingDetailsUseCase.name);
    }

    return serializeBookingRecord(booking, this.encryptionService, actor);
  }

  /**
   * جلب كافة الحجوزات في النظام (مقتصرة على لوحة تحكم المسؤول).
   * @returns قائمة الحجوزات المسلسلة.
   */
  async listAllBookings(): Promise<SerializedBookingDto[]> {
    const rows = await this.bookingRepository.listAll();
    return rows.map((row) =>
      serializeBookingRecord(row, this.encryptionService, {
        role: UserRole.SUPER_ADMIN,
      }),
    );
  }

  /**
   * استعراض كافة الحجوزات الخاصة بضيف معين.
   * @param guestId معرف المستخدم الضيف.
   * @returns قائمة حجوزات الضيف.
   */
  async listGuestBookings(guestId: string): Promise<SerializedBookingDto[]> {
    const cleanGuestId = guestId?.trim();
    if (!cleanGuestId) {
      return [];
    }
    const rows = await this.bookingRepository.listByGuestId(cleanGuestId);
    return rows.map((row) =>
      serializeBookingRecord(row, this.encryptionService, {
        id: cleanGuestId,
        role: UserRole.GUEST,
      }),
    );
  }

  /**
   * استعراض كافة الحجوزات الواردة على وحدات مضيف معين.
   * @param hostId معرف المستخدم المضيف.
   * @returns قائمة حجوزات المضيف.
   */
  async listHostBookings(hostId: string): Promise<SerializedBookingDto[]> {
    const cleanHostId = hostId?.trim();
    if (!cleanHostId) {
      return [];
    }
    const rows = await this.bookingRepository.listByHostId(cleanHostId);
    return rows.map((row) =>
      serializeBookingRecord(row, this.encryptionService, {
        id: cleanHostId,
        role: UserRole.HOST,
      }),
    );
  }

  /**
   * تمديد إقامة حجز نشط بعدد ليالٍ إضافية وتحديث الاستحقاقات المالية.
   * @param bookingId معرف الحجز.
   * @param additionalNights عدد الليالي الإضافية المطلوبة.
   * @param actor المستخدم المنفذ للطلب.
   * @returns سجل الحجز المحدث بعد التمديد.
   */
  async extendStay(
    bookingId: string,
    additionalNights: number,
    actor?: Pick<User, 'id' | 'role'>,
  ): Promise<SerializedBookingDto> {
    const cleanBookingId = bookingId?.trim();
    if (!cleanBookingId) {
      throw AppDomainException.badRequest({
        errorCode: 'BOOKING_ID_REQUIRED',
        messageAr: 'معرف الحجز مطلوب لتمديد الإقامة',
        messageEn: 'Booking ID is required to extend stay',
        moduleName: 'bookings',
        useCaseName: GetBookingDetailsUseCase.name,
      });
    }

    const existing = await this.bookingRepository.findById(cleanBookingId);
    if (!existing) {
      throw new BookingNotFoundException(GetBookingDetailsUseCase.name);
    }

    if (!actor || existing.guestId !== actor.id) {
      throw new BookingOwnershipException(GetBookingDetailsUseCase.name);
    }

    const safeNights = Math.max(1, Math.floor(additionalNights || 1));
    const updated = await this.bookingRepository.extendBookingStayTransaction({
      bookingId: existing.id,
      additionalNights: safeNights,
    });
    return serializeBookingRecord(updated, this.encryptionService, actor);
  }
}

// --- Merged from approve-booking.use-case.ts ---
/**
 * أمر الموافقة على طلب الحجز من قِبل المضيف أو المسؤول.
 */
export interface ApproveBookingCommand {
  readonly bookingId: string;
  readonly actorId: string;
  readonly actorRole: UserRole;
}

/**
 * حالة استخدام اعتماد وتأكيد الحجز وتوليد رموز المصافحة الثنائية.
 */
@Injectable()
export class ApproveBookingUseCase {
  constructor(
    @Inject(BOOKING_REPOSITORY_PORT)
    private readonly bookingRepository: IBookingRepository,
    private readonly encryptionService: EncryptionService,
  ) {}

  /**
   * تنفيذ قبول طلب الحجز وتوليد أكواد الـ OTP ورموز QR لتسجيل الوصول والمغادرة.
   * @param params معلمات الحجز وهوية المضيف أو المسؤول.
   * @returns سجل الحجز المحدث بحالة CONFIRMED.
   */
  async execute(params: ApproveBookingCommand): Promise<SerializedBookingDto> {
    // [خطوة 1] التحقق من معرّف الحجز وجلب السجل بتعقيد O(1) عبر المفتاح الأساسي.
    const cleanBookingId = params.bookingId?.trim();
    if (!cleanBookingId) {
      throw AppDomainException.badRequest({
        errorCode: 'BOOKING_ID_REQUIRED',
        messageAr: 'معرف الحجز مطلوب للموافقة على الطلب',
        messageEn: 'Booking ID is required to approve booking',
        moduleName: 'bookings',
        useCaseName: ApproveBookingUseCase.name,
      });
    }

    const booking = await this.bookingRepository.findById(cleanBookingId);
    if (!booking) {
      throw new BookingNotFoundException(ApproveBookingUseCase.name);
    }

    // [خطوة 2] فرض حارس الملكية (BOLA Guard): يُسمح فقط لمالك العقار أو المدير التنفيذي بالاعتماد.
    if (
      params.actorRole !== UserRole.SUPER_ADMIN &&
      booking.property.hostId !== params.actorId
    ) {
      throw new AppDomainException({
        statusCode: HttpStatus.FORBIDDEN,
        errorCode: 'BOOKING_HOST_OWNERSHIP_REQUIRED',
        messageAr: 'فقط مالك الوحدة السكنية يمكنه قبول أو رفض طلب الحجز',
        messageEn: 'Only the property host can approve this booking request',
        moduleName: 'bookings',
        useCaseName: ApproveBookingUseCase.name,
      });
    }

    // [خطوة 3] ضمان عدم التكرار (Idempotent return إذا كان مؤكداً) والتحقق من آلة الحالات (AWAITING_HOST_APPROVAL).
    if (booking.status === BookingStatus.CONFIRMED) {
      return serializeBookingRecord(booking, this.encryptionService, {
        id: params.actorId,
        role: params.actorRole,
      });
    }

    if (booking.status === BookingStatus.CANCELLED || booking.status === BookingStatus.EXPIRED) {
      throw AppDomainException.conflict({
        errorCode: 'BOOKING_ALREADY_CANCELLED_BY_GUEST',
        messageAr: 'قام المستأجر بإلغاء طلب الحجز هذا مسبقاً، وتم تحديث قائمة الطلبات تلقائياً.',
        messageEn: 'This booking request was already cancelled by the guest.',
        moduleName: 'bookings',
        useCaseName: ApproveBookingUseCase.name,
      });
    }

    if (booking.status !== BookingStatus.AWAITING_HOST_APPROVAL) {
      throw new InvalidBookingStateException(
        booking.status,
        BookingStatus.AWAITING_HOST_APPROVAL,
        ApproveBookingUseCase.name,
      );
    }

    // [خطوة 4] توليد رموز تحقق عشوائية آمنة تشفيرياً (CSPRNG crypto.randomInt) لاستلام وتسليم المفتاح (QR/OTP).
    const checkInOtp = crypto.randomInt(100000, 999999).toString();
    const checkOutOtp = crypto.randomInt(100000, 999999).toString();
    const checkInQrToken = `RAHAL-CHECKIN-${booking.id}-${checkInOtp}`;
    const checkOutQrToken = `RAHAL-CHECKOUT-${booking.id}-${checkOutOtp}`;

    // [خطوة 5] تنفيذ معاملة القبول الذرية في PostgreSQL (مع قفل FOR UPDATE وفحص سعة الغرف).
    const approved = await this.bookingRepository.approveBookingTransaction({
      bookingId: booking.id,
      checkInOtp,
      checkInQrToken,
      checkOutOtp,
      checkOutQrToken,
    });

    return serializeBookingRecord(approved, this.encryptionService, {
      id: params.actorId,
      role: params.actorRole,
    });
  }
}

// --- Merged from reject-booking.use-case.ts ---
/**
 * أمر رفض طلب الحجز من المضيف أو المسؤول.
 */
export interface RejectBookingCommand {
  readonly bookingId: string;
  readonly actorId: string;
  readonly actorRole: UserRole;
  readonly reason?: string;
}

/**
 * حالة استخدام رفض طلب الحجز وتحرير المبالغ المحجوزة.
 */
@Injectable()
export class RejectBookingUseCase {
  constructor(
    @Inject(BOOKING_REPOSITORY_PORT)
    private readonly bookingRepository: IBookingRepository,
    private readonly encryptionService: EncryptionService,
  ) {}

  /**
   * تنفيذ إجراء رفض طلب الحجز بعد التحقق من الملكية والحالة.
   * @param params معلمات وأسباب رفض الحجز ومعرف الفاعل.
   * @returns سجل الحجز المحدث بعد الرفض.
   */
  async execute(params: RejectBookingCommand): Promise<SerializedBookingDto> {
    const cleanBookingId = params.bookingId?.trim();
    if (!cleanBookingId) {
      throw AppDomainException.badRequest({
        errorCode: 'BOOKING_ID_REQUIRED',
        messageAr: 'معرف الحجز مطلوب لرفض الطلب',
        messageEn: 'Booking ID is required to reject booking',
        moduleName: 'bookings',
        useCaseName: RejectBookingUseCase.name,
      });
    }

    const booking = await this.bookingRepository.findById(cleanBookingId);
    if (!booking) {
      throw new BookingNotFoundException(RejectBookingUseCase.name);
    }

    if (
      params.actorRole !== UserRole.SUPER_ADMIN &&
      booking.property.hostId !== params.actorId
    ) {
      throw new AppDomainException({
        statusCode: HttpStatus.FORBIDDEN,
        errorCode: 'BOOKING_HOST_OWNERSHIP_REQUIRED',
        messageAr: 'فقط مالك الوحدة السكنية يمكنه رفض طلب الحجز',
        messageEn: 'Only the property host can reject this booking request',
        moduleName: 'bookings',
        useCaseName: RejectBookingUseCase.name,
      });
    }

    if (
      booking.status === BookingStatus.CANCELLED ||
      booking.status === BookingStatus.EXPIRED
    ) {
      return serializeBookingRecord(booking, this.encryptionService, {
        id: params.actorId,
        role: params.actorRole,
      });
    }

    if (booking.status !== BookingStatus.AWAITING_HOST_APPROVAL) {
      throw new InvalidBookingStateException(
        booking.status,
        BookingStatus.AWAITING_HOST_APPROVAL,
        RejectBookingUseCase.name,
      );
    }

    const rejected = await this.bookingRepository.rejectBookingTransaction({
      bookingId: booking.id,
      reason: params.reason?.trim(),
    });

    return serializeBookingRecord(rejected, this.encryptionService, {
      id: params.actorId,
      role: params.actorRole,
    });
  }
}

// --- Merged from abort-booking-transaction.use-case.ts ---
/**
 * أمر إلغاء الحجز وفض التعاقد المالي.
 */
export interface AbortBookingCommand {
  readonly bookingId: string;
  readonly actorId: string;
  readonly actorRole?: UserRole;
  readonly scenario: AbortReasonScenario | string;
  readonly notes?: string;
  readonly evidenceImages?: readonly string[];
  readonly nightsStayed?: number;
}

/**
 * خريطة مطابقة المسميات والأسماء البديلة للسيناريوهات المستخدمة في الواجهة الأمامية واختبارات التكامل.
 */
const SCENARIO_ALIAS_MAP: Record<string, AbortReasonScenario> = {
  BEFORE_APPROVAL: AbortReasonScenario.BEFORE_APPROVAL,
  HOST_DEFAULT: AbortReasonScenario.HOST_DEFAULT,
  GUEST_EARLY_CANCEL: AbortReasonScenario.GUEST_EARLY_CANCEL,
  GUEST_LATE_CANCEL_OR_NO_SHOW: AbortReasonScenario.GUEST_LATE_CANCEL_OR_NO_SHOW,
  PROPERTY_DEFECT_AT_DOOR: AbortReasonScenario.PROPERTY_DEFECT_AT_DOOR,
  MID_STAY_GUEST_PERSONAL: AbortReasonScenario.MID_STAY_GUEST_PERSONAL,
  MID_STAY_HOST_UTILITY_FAILURE: AbortReasonScenario.MID_STAY_HOST_UTILITY_FAILURE,
  // Frontend & E2E aliases
  PRE_CHECKIN_BEFORE_APPROVAL: AbortReasonScenario.BEFORE_APPROVAL,
  PRE_CHECKIN_BOTH_AGREE: AbortReasonScenario.GUEST_EARLY_CANCEL,
  HOST_NO_SHOW_OR_FAKE_SPECS: AbortReasonScenario.HOST_DEFAULT,
  HOST_NO_SHOW_OR_UNREADY: AbortReasonScenario.HOST_DEFAULT,
  GUEST_NO_SHOW_AFTER_CONFIRM: AbortReasonScenario.GUEST_LATE_CANCEL_OR_NO_SHOW,
  EARLY_DEPARTURE_MID_STAY: AbortReasonScenario.MID_STAY_GUEST_PERSONAL,
};

/**
 * حالة استخدام إلغاء الحجز والتسوية المالية القائمة على تحديد الطرف المتسبب.
 */
@Injectable()
export class AbortBookingTransactionUseCase {
  constructor(
    @Inject(BOOKING_REPOSITORY_PORT)
    private readonly bookingRepository: IBookingRepository,
    private readonly diskStorageService: DiskStorageService,
    private readonly encryptionService: EncryptionService,
  ) {}

  /**
   * تنفيذ إلغاء الحجز واحتساب التسويات المالية في دفتر الأستاذ وفقاً للسيناريو المحدد.
   * @param command أمر الإلغاء شاملاً السيناريو والأدلة والطرف المنفذ.
   * @returns سجل الحجز المحدث بعد الإلغاء.
   */
  async execute(command: AbortBookingCommand): Promise<SerializedBookingDto> {
    const cleanBookingId = command.bookingId?.trim();
    if (!cleanBookingId) {
      throw AppDomainException.badRequest({
        errorCode: 'BOOKING_ID_REQUIRED',
        messageAr: 'معرف الحجز مطلوب لإتمام عملية الإلغاء أو التسوية',
        messageEn: 'Booking ID is required to abort booking transaction',
        moduleName: 'bookings',
        useCaseName: AbortBookingTransactionUseCase.name,
      });
    }

    const booking = await this.bookingRepository.findById(cleanBookingId);
    if (!booking) {
      throw new BookingNotFoundException(AbortBookingTransactionUseCase.name);
    }

    if (
      command.actorId &&
      command.actorRole !== UserRole.SUPER_ADMIN &&
      booking.guestId !== command.actorId &&
      booking.property?.hostId !== command.actorId
    ) {
      throw new AppDomainException({
        statusCode: HttpStatus.FORBIDDEN,
        errorCode: 'BOOKING_ABORT_FORBIDDEN',
        messageAr: 'غير مصرح لك بإلغاء هذا الحجز؛ هذه العملية متاحة لطرفي العقد أو الإدارة فقط.',
        messageEn: 'Only booking participants or Super Admin can abort this booking.',
        moduleName: 'bookings',
        useCaseName: AbortBookingTransactionUseCase.name,
      });
    }

    if (
      booking.status === BookingStatus.CANCELLED ||
      booking.status === BookingStatus.EXPIRED
    ) {
      return serializeBookingRecord(booking, this.encryptionService, {
        id: command.actorId,
        role: command.actorRole,
      });
    }

    if (
      booking.status === BookingStatus.COMPLETED ||
      booking.status === BookingStatus.DISPUTED ||
      booking.status === BookingStatus.CHECKOUT_PENDING_INSPECTION
    ) {
      throw new InvalidBookingStateException(
        booking.status,
        `${BookingStatus.AWAITING_HOST_APPROVAL} | ${BookingStatus.CONFIRMED} | ${BookingStatus.CHECKED_IN}`,
        AbortBookingTransactionUseCase.name,
      );
    }

    const normalizedScenario =
      SCENARIO_ALIAS_MAP[String(command.scenario || '').trim().toUpperCase()];
    if (!normalizedScenario) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'INVALID_ABORT_SCENARIO',
        messageAr: 'سيناريو الإلغاء المحدد غير مدعوم في محرك التسويات.',
        messageEn: `Unsupported abort scenario: ${command.scenario}`,
        moduleName: 'bookings',
        useCaseName: AbortBookingTransactionUseCase.name,
      });
    }

    const isAdmin = command.actorRole === UserRole.SUPER_ADMIN;
    const isHost = Boolean(command.actorId && booking.property?.hostId === command.actorId);
    const isGuest = Boolean(command.actorId && booking.guestId === command.actorId);

    if (!isAdmin) {
      const checkInMs = new Date(booking.checkInDate).getTime();
      const hoursUntilCheckIn = (checkInMs - Date.now()) / (1000 * 60 * 60);

      if (normalizedScenario === AbortReasonScenario.HOST_DEFAULT) {
        if (!isHost) {
          throw AppDomainException.forbidden({
            errorCode: 'ABORT_SCENARIO_FORBIDDEN_FOR_ROLE',
            messageAr:
              'غير مصرح: لا يمكن للمستأجر تنفيذ سيناريو إلغاء المالك (HOST_DEFAULT)؛ يرجى فتح نزاع موثق بالأدلة في حال تقاعس المالك',
            messageEn: 'Only the property host or super admin can execute HOST_DEFAULT abort',
            moduleName: 'bookings',
            useCaseName: AbortBookingTransactionUseCase.name,
          });
        }
        if (booking.status !== BookingStatus.CONFIRMED) {
          throw new InvalidBookingStateException(
            booking.status,
            BookingStatus.CONFIRMED,
            AbortBookingTransactionUseCase.name,
          );
        }
      }

      if (
        normalizedScenario === AbortReasonScenario.BEFORE_APPROVAL &&
        booking.status !== BookingStatus.AWAITING_HOST_APPROVAL
      ) {
        throw new InvalidBookingStateException(
          booking.status,
          BookingStatus.AWAITING_HOST_APPROVAL,
          AbortBookingTransactionUseCase.name,
        );
      }

      if (normalizedScenario === AbortReasonScenario.GUEST_EARLY_CANCEL) {
        if (!isGuest) {
          throw AppDomainException.forbidden({
            errorCode: 'ABORT_SCENARIO_FORBIDDEN_FOR_ROLE',
            messageAr:
              'غير مصرح: يقتصر الإلغاء المبكر للضيف على المستأجر أو الإدارة فقط',
            messageEn: 'Only the booking guest or super admin can execute GUEST_EARLY_CANCEL',
            moduleName: 'bookings',
            useCaseName: AbortBookingTransactionUseCase.name,
          });
        }
        if (
          booking.status !== BookingStatus.CONFIRMED &&
          booking.status !== BookingStatus.AWAITING_HOST_APPROVAL
        ) {
          throw new InvalidBookingStateException(
            booking.status,
            `${BookingStatus.AWAITING_HOST_APPROVAL} | ${BookingStatus.CONFIRMED}`,
            AbortBookingTransactionUseCase.name,
          );
        }
        if (
          booking.status === BookingStatus.CONFIRMED &&
          hoursUntilCheckIn <= 24
        ) {
          throw AppDomainException.badRequest({
            errorCode: 'EARLY_CANCEL_WINDOW_EXPIRED',
            messageAr:
              'انتهت مهلة الإلغاء المبكر المجاني (أكثر من 24 ساعة قبل موعد الوصول)؛ يطبق سيناريو الإلغاء المتأخر',
            messageEn:
              'Free early-cancel window (> 24h before check-in) has expired; use late cancellation',
            moduleName: 'bookings',
            useCaseName: AbortBookingTransactionUseCase.name,
          });
        }
      }

      if (normalizedScenario === AbortReasonScenario.GUEST_LATE_CANCEL_OR_NO_SHOW) {
        if (booking.status !== BookingStatus.CONFIRMED) {
          throw new InvalidBookingStateException(
            booking.status,
            BookingStatus.CONFIRMED,
            AbortBookingTransactionUseCase.name,
          );
        }
        const noShowGraceMs = 6 * 60 * 60 * 1000;
        if (isHost && Date.now() < checkInMs + noShowGraceMs) {
          throw AppDomainException.badRequest({
            errorCode: 'NO_SHOW_WINDOW_NOT_REACHED',
            messageAr:
              'لا يمكن للمُضيف تطبيق غرامة عدم الحضور قبل موعد الوصول وانقضاء مهلة السماح (6 ساعات بعد وقت الوصول)',
            messageEn:
              'Host cannot trigger GUEST_LATE_CANCEL_OR_NO_SHOW before check-in time plus 6-hour grace period',
            moduleName: 'bookings',
            useCaseName: AbortBookingTransactionUseCase.name,
          });
        }
      }

      if (normalizedScenario === AbortReasonScenario.PROPERTY_DEFECT_AT_DOOR) {
        if (!isGuest) {
          throw AppDomainException.forbidden({
            errorCode: 'ABORT_SCENARIO_FORBIDDEN_FOR_ROLE',
            messageAr:
              'غير مصرح: يقتصر الإبلاغ عن مخالفة مواصفات الوحدة على الباب على المستأجر أو الإدارة فقط',
            messageEn: 'Only the booking guest or super admin can abort for PROPERTY_DEFECT_AT_DOOR',
            moduleName: 'bookings',
            useCaseName: AbortBookingTransactionUseCase.name,
          });
        }
        if (booking.status !== BookingStatus.CONFIRMED) {
          throw new InvalidBookingStateException(
            booking.status,
            BookingStatus.CONFIRMED,
            AbortBookingTransactionUseCase.name,
          );
        }
      }

      if (
        (normalizedScenario === AbortReasonScenario.MID_STAY_GUEST_PERSONAL ||
          normalizedScenario === AbortReasonScenario.MID_STAY_HOST_UTILITY_FAILURE) &&
        booking.status !== BookingStatus.CHECKED_IN
      ) {
        throw new InvalidBookingStateException(
          booking.status,
          BookingStatus.CHECKED_IN,
          AbortBookingTransactionUseCase.name,
        );
      }
      if (
        normalizedScenario === AbortReasonScenario.MID_STAY_GUEST_PERSONAL &&
        !isGuest
      ) {
        throw AppDomainException.forbidden({
          errorCode: 'ABORT_SCENARIO_FORBIDDEN_FOR_ROLE',
          messageAr:
            'غير مصرح: يقتصر طلب المغادرة المبكرة لأسباب شخصية على المستأجر أو الإدارة فقط',
          messageEn:
            'Only the booking guest or super admin can trigger MID_STAY_GUEST_PERSONAL',
          moduleName: 'bookings',
          useCaseName: AbortBookingTransactionUseCase.name,
        });
      }
      if (
        normalizedScenario === AbortReasonScenario.MID_STAY_HOST_UTILITY_FAILURE &&
        !isGuest
      ) {
        throw AppDomainException.forbidden({
          errorCode: 'ABORT_SCENARIO_FORBIDDEN_FOR_ROLE',
          messageAr: 'غير مصرح: الإبلاغ عن عطل مرافق أثناء الإقامة يقتصر على المستأجر أو الإدارة',
          messageEn: 'Only the booking guest or super admin can trigger MID_STAY_HOST_UTILITY_FAILURE',
          moduleName: 'bookings',
          useCaseName: AbortBookingTransactionUseCase.name,
        });
      }
    }

    if (
      isAdmin &&
      normalizedScenario === AbortReasonScenario.BEFORE_APPROVAL &&
      booking.status !== BookingStatus.AWAITING_HOST_APPROVAL
    ) {
      throw new InvalidBookingStateException(
        booking.status,
        BookingStatus.AWAITING_HOST_APPROVAL,
        AbortBookingTransactionUseCase.name,
      );
    }

    if (
      normalizedScenario === AbortReasonScenario.PROPERTY_DEFECT_AT_DOOR ||
      normalizedScenario === AbortReasonScenario.MID_STAY_HOST_UTILITY_FAILURE
    ) {
      if (!command.evidenceImages || command.evidenceImages.length === 0) {
        throw new AppDomainException({
          statusCode: HttpStatus.BAD_REQUEST,
          errorCode: 'LIVE_EVIDENCE_PHOTO_REQUIRED',
          messageAr:
            normalizedScenario === AbortReasonScenario.MID_STAY_HOST_UTILITY_FAILURE
              ? 'يتطلب الإبلاغ عن عطل مرافق أساسي أثناء الإقامة إرفاق صورة/دليل حي لفتح التحقيق وحماية الضمان'
              : 'يتطلب إلغاء الحجز على الباب بسبب مخالفة المواصفات إرفاق صورة حية بالكاميرا لإثبات الواقعة',
          messageEn:
            'Live camera evidence photo is required when reporting property defect or utility failure',
          moduleName: 'bookings',
          useCaseName: AbortBookingTransactionUseCase.name,
        });
      }
    }

    const persistedEvidenceUrls =
      command.evidenceImages && command.evidenceImages.length > 0
        ? await this.diskStorageService.persistPropertyMediaBatch(
            [...command.evidenceImages],
            'abort-evidence',
          )
        : undefined;

    const updated =
      await this.bookingRepository.executeFaultBasedAbortTransaction({
        bookingId: booking.id,
        actorId: command.actorId,
        scenario: normalizedScenario,
        notes: command.notes?.trim(),
        evidenceImageUrls: persistedEvidenceUrls,
        nightsStayed: command.nightsStayed,
      });

    return serializeBookingRecord(updated, this.encryptionService, {
      id: command.actorId,
      role: command.actorRole,
    });
  }
}

// --- Merged from release-expired-soft-locks.use-case.ts ---
/**
 * حالة استخدام تحرير أقفال التواريخ المؤقتة منتهية الصلاحية.
 */
@Injectable()
export class ReleaseExpiredSoftLocksUseCase {
  private readonly logger = new Logger(ReleaseExpiredSoftLocksUseCase.name);

  constructor(
    @Inject(BOOKING_REPOSITORY_PORT)
    private readonly bookingRepository: IBookingRepository,
  ) {}

  /**
   * تنفيذ فحص وتحرير الأقفال المؤقتة المنتهية الصلاحية اعتباراً من اللحظة الراهنة.
   * @returns كائن يحتوي على عدد الأقفال المحررة بنجاح.
   */
  async execute(): Promise<{ readonly releasedCount: number; readonly restoredPropertiesCount?: number }> {
    const now = new Date();
    const releasedCount = await this.bookingRepository.releaseExpiredSoftLocks(now);
    const restoredPropertiesCount = this.bookingRepository.syncExpiredBookingsAndRestoreCapacity
      ? await this.bookingRepository.syncExpiredBookingsAndRestoreCapacity(now)
      : 0;
    if (releasedCount > 0 || restoredPropertiesCount > 0) {
      this.logger.log(
        `Released ${releasedCount} expired soft locks and restored capacity on ${restoredPropertiesCount} properties at ${now.toISOString()}`,
      );
    }
    return { releasedCount, restoredPropertiesCount };
  }
}

// --- Merged from booking-lifecycle.scheduler.ts ---
/**
 * خدمة الجدولة التلقائية لدورة حياة الحجوزات ومراقبة الأقفال الزمنية.
 */
@Injectable()
export class BookingLifecycleSchedulerService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(BookingLifecycleSchedulerService.name);
  private intervalTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly releaseExpiredSoftLocksUseCase: ReleaseExpiredSoftLocksUseCase,
    @Optional()
    private readonly releaseEscrowUseCase?: ReleaseEscrowUseCase,
  ) {}

  /**
   * تهيئة وبدء مؤقت الفحص الدوري كل 60 ثانية عند إقلاع الوحدة.
   */
  onModuleInit(): void {
    this.logger.log(
      'Starting native BookingLifecycleSchedulerService (60s background cycle)...',
    );
    this.intervalTimer = setInterval(async () => {
      try {
        await this.runTick();
      } catch (err: unknown) {
        this.logger.error(
          'Error during booking lifecycle scheduler tick:',
          err instanceof Error ? err.stack : String(err),
        );
      }
    }, 60000);
    this.intervalTimer.unref();
  }

  /**
   * إيقاف المؤقت الدوري وتنظيف الموارد عند تدمير الوحدة.
   */
  onModuleDestroy(): void {
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
      this.logger.log('BookingLifecycleSchedulerService stopped cleanly.');
    }
  }

  /**
   * دورة التنفيذ الدورية: تنظيف الأقفال المؤقتة المنتهية، وإطلاق أموال الإسكرو المؤهلة.
   */
  async runTick(): Promise<void> {
    try {
      const softLocks = await this.releaseExpiredSoftLocksUseCase.execute();
      if (softLocks.releasedCount > 0) {
        this.logger.log(
          `[Scheduler] Cleaned up ${softLocks.releasedCount} expired soft-locks`,
        );
      }
    } catch (err: unknown) {
      this.logger.warn(
        `[Scheduler] releaseExpiredSoftLocks warning: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    try {
      if (this.releaseEscrowUseCase) {
        const escrowResult =
          await this.releaseEscrowUseCase.releaseEligibleEscrows();
        if (escrowResult.releasedCount > 0) {
          this.logger.log(
            `[Scheduler] Auto-released escrow & deposit for ${escrowResult.releasedCount} bookings (${escrowResult.totalReleasedEgp} EGP)`,
          );
        }
      }
    } catch (err: unknown) {
      this.logger.warn(
        `[Scheduler] releaseEligibleEscrows warning: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
