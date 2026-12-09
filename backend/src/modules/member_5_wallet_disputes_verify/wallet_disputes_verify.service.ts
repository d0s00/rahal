import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { AppDomainException } from '../../common/exceptions/app-domain.exception';
import { AuditLog, Booking, BookingInquiry, BookingStatus, DepositClaim, DigitalContract, Dispute, DisputeResolutionType, DisputeStatus, KycVerification, LedgerEntry, PayoutMethod, PayoutRequest, PayoutStatus, PlatformFinancialConfig, Prisma, PromoCoupon, Property, User, UserRole, WalletDepositRequest } from '@prisma/client';
import { DEFAULT_PROPERTY_IMAGE_KEY, TRUST_SCORE_DELTAS, buildNormalizedHaystack, inspectInquiryChatMessage, maskInquiryChatMessage, matchesSmartQuery, resolvePublicAssetUrl, toSafeIso, toSafeIsoOrNull } from '../../common/utils/common.utils';
import { DEFAULT_LEGAL_CONTRACT_CLAUSES, MAXIMUM_PAYOUT_AMOUNT_EGP, MINIMUM_PAYOUT_AMOUNT_EGP, resolveEffectiveAdminPermissions } from '../../common/constants/platform.constants';
import { EncryptionService, EvidenceFileFingerprint, ItemizedDamageClaim, buildVerificationQrUrl, computeCanonicalEvidenceBundleHash, computeDisputeCaseRef, getIncidentCategoryLabelAr, normalizeIncidentCategory } from '../../common/crypto/crypto.module';
import { DiskStorageService } from '../../common/storage/storage.module';
import { ADMIN_REPOSITORY_PORT, IAdminRepository } from '../member_6_admin_governance/admin_governance.service';

// --- Merged from payments.service.ts ---

// --- Merged from payment-domain.exception.ts ---
/**
 * استثناء عدم العثور على صاحب المحفظة المالية
 */
export class WalletUserNotFoundException extends AppDomainException {
  constructor(useCaseName: string) {
    super({
      statusCode: HttpStatus.NOT_FOUND,
      errorCode: 'WALLET_USER_NOT_FOUND',
      messageAr: 'صاحب المحفظة المطلوب غير موجود في قاعدة البيانات',
      messageEn: 'Wallet owner user record was not found',
      moduleName: 'payments',
      useCaseName,
    });
  }
}

/**
 * استثناء عدم العثور على المضيف مقدم طلب السحب
 */
export class PayoutHostNotFoundException extends AppDomainException {
  constructor(useCaseName: string) {
    super({
      statusCode: HttpStatus.NOT_FOUND,
      errorCode: 'PAYOUT_HOST_NOT_FOUND',
      messageAr: 'حساب المُضيف غير موجود',
      messageEn: 'Host account not found for payout request',
      moduleName: 'payments',
      useCaseName,
    });
  }
}

/**
 * استثناء عدم كفاية الرصيد المتاح للسحب في المحفظة
 */
export class InsufficientWalletBalanceException extends AppDomainException {
  constructor(netAvailable: number, requested: number, useCaseName: string) {
    super({
      statusCode: HttpStatus.BAD_REQUEST,
      errorCode: 'INSUFFICIENT_WALLET_BALANCE',
      messageAr: `الرصيد المتاح للسحب بعد خصم الطلبات المعلقة (${netAvailable} ج.م) أقل من المبلغ المطلوب (${requested} ج.م)`,
      messageEn: `Insufficient available wallet balance (${netAvailable} EGP) for requested payout (${requested} EGP)`,
      moduleName: 'payments',
      useCaseName,
    });
  }
}

/**
 * استثناء عدم صحة مبلغ طلب السحب المالي أو تجاوزه الحدود المقررة
 */
export class InvalidPayoutAmountException extends AppDomainException {
  constructor(messageEn: string, messageAr: string, useCaseName: string) {
    super({
      statusCode: HttpStatus.BAD_REQUEST,
      errorCode: 'INVALID_PAYOUT_AMOUNT',
      messageAr,
      messageEn,
      moduleName: 'payments',
      useCaseName,
    });
  }
}

// --- Merged from payment.repository.port.ts ---
/**
 * الرمز المعرف لحقن الاعتمادية لمنفذ مستودع المدفوعات
 */
export const PAYMENT_REPOSITORY_PORT = Symbol('PAYMENT_REPOSITORY_PORT');

/**
 * معلمات إنشاء طلب سحب أرباح للمضيف
 */
export interface CreatePayoutRequestParams {
  hostId: string;
  amountEgp: number;
  method: PayoutMethod;
  accountIdentifier: string;
  idempotencyKey?: string | null;
}

/**
 * معلمات شحن رصيد المحفظة المالية
 */
export interface DepositWalletParams {
  userId: string;
  amountEgp: number;
  paymentMethod: string;
  referenceIdentifier?: string;
  receiptUrl?: string;
}

/**
 * نتيجة تقديم طلب شحن المحفظة المالية (قيد التنفيذ)
 */
export interface DepositWalletResult {
  user: User;
  depositRequest: WalletDepositRequest;
}

/**
 * نتيجة استعلام بيانات المستخدم مع قيود الدفتر وطلبات السحب والإيداع
 */
export interface UserLedgerAndPayoutsResult {
  user: User | null;
  ledgerEntries: LedgerEntry[];
  payoutRequests: PayoutRequest[];
  depositRequests: WalletDepositRequest[];
}

/**
 * واجهة منفذ مستودع المدفوعات والحركات المالية
 */
export interface IPaymentRepository {
  /**
   * استرجاع بيانات المستخدم وسجل قيوده المحاسبية وطلبات السحب
   */
  findUserWithLedgerAndPayouts(
    userId: string,
  ): Promise<UserLedgerAndPayoutsResult>;

  /**
   * تسجيل طلب سحب أرباح جديد واقتطاع قيمته من الرصيد المتاح
   */
  createPayoutRequest(
    params: CreatePayoutRequestParams,
  ): Promise<PayoutRequest>;

  /**
   * إيداع وشحن أموال في المحفظة الإلكترونية للمستخدم
   */
  depositToWallet(
    params: DepositWalletParams,
  ): Promise<DepositWalletResult>;

  /**
   * استرجاع القيود المحاسبية الخاصة بحجز معين
   */
  findBookingLedger(bookingId: string): Promise<LedgerEntry[]>;

  /**
   * استرجاع السياسات المالية والعمولات العامة للمنصة
   */
  getFinancialConfig?(): Promise<unknown>;

  /**
   * البحث عن الحجوزات المؤهلة لتحرير الإيجار من الضمان المالي وتحريرها
   */
  releaseEligibleEscrows?(): Promise<{
    releasedCount: number;
    totalReleasedEgp: number;
  }>;

  /**
   * تحرير ضمان حجز فردي محدد ونقل صافي الإيجار إلى رصيد المضيف
   */
  releaseSingleBookingEscrow?(
    bookingId: string,
    force?: boolean,
  ): Promise<{ success: boolean; releasedAmount: number }>;
}

// --- Merged from deposit-wallet.use-case.ts ---
export interface DepositWalletCommand {
  readonly userId: string;
  readonly amountEgp: number;
  readonly paymentMethod?: string;
  readonly referenceIdentifier?: string;
  readonly receiptUrl?: string;
  readonly idempotencyKey?: string | null;
}

@Injectable()
export class DepositWalletUseCase {
  constructor(
    @Inject(PAYMENT_REPOSITORY_PORT)
    private readonly paymentRepository: IPaymentRepository,
  ) {}

  async getFinancialConfig() {
    if (this.paymentRepository.getFinancialConfig) {
      return this.paymentRepository.getFinancialConfig();
    }
    return {};
  }

  /** Creates a pending wallet deposit request for admin verification. */
  async execute(command: DepositWalletCommand) {
    return this.executeCore(command);
  }

  private async executeCore(command: DepositWalletCommand) {
    const rawAmount = Number(command.amountEgp);
    if (!Number.isFinite(rawAmount) || rawAmount < 50 || rawAmount > 200_000) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_DEPOSIT_AMOUNT',
        messageAr:
          'مبلغ طلب الإيداع غير صالح: يجب أن يكون بين 50 جنيهاً و 200,000 جنيه مصري',
        messageEn: 'Deposit request amount must be between 50 EGP and 200,000 EGP',
        moduleName: 'payments',
        useCaseName: 'depositToWallet',
      });
    }

    const senderIdentifier = String(command.referenceIdentifier || '').trim();
    if (senderIdentifier.length < 3) {
      throw AppDomainException.badRequest({
        errorCode: 'MISSING_SENDER_IDENTIFIER',
        messageAr: 'يرجى إدخال رقم الهاتف أو الحساب المحوّل منه لإتمام طلب الإيداع',
        messageEn: 'Sender phone number or account identifier is required',
        moduleName: 'payments',
        useCaseName: 'depositToWallet',
      });
    }

    const amount = Number(rawAmount.toFixed(2));

    const { user, depositRequest } = await this.paymentRepository.depositToWallet({
      userId: command.userId,
      amountEgp: amount,
      paymentMethod: command.paymentMethod || 'INSTAPAY',
      referenceIdentifier: senderIdentifier,
      receiptUrl: command.receiptUrl?.trim() || undefined,
    });

    const availableBalanceEgp = Number(user.availableWalletBalance ?? 0);

    return {
      success: true,
      status: depositRequest.status,
      requestId: depositRequest.id,
      depositedAmountEgp: 0,
      requestedAmountEgp: amount,
      availableBalanceEgp,
      paymentMethod: depositRequest.method,
      senderIdentifier: depositRequest.senderIdentifier,
      createdAt: toSafeIso(depositRequest.createdAt),
      messageAr: `تم عمل طلب إيداع بمبلغ ${amount.toLocaleString('ar-EG')} ج.م بنجاح`,
    };
  }
}

// --- Merged from get-booking-ledger.use-case.ts ---
/**
 * كائن نقل بيانات قيد دفتر الأستاذ للحجز بتنسيق آمن
 */
export interface BookingLedgerResponseDto {
  id: string;
  bookingId: string | null;
  userId: string;
  type: string;
  direction: string;
  amountEgp: number;
  balanceAfterEgp: number;
  descriptionAr: string;
  createdAt: string;
}

/**
 * دالة مساعدة للتحويل الآمن إلى رقم مع قيمة احتياطية
 */
function toSafeNumber(val: any, fallback = 0): number {
  if (val === null || val === undefined) return fallback;
  const num = Number(val);
  return isNaN(num) ? fallback : num;
}

/**
 * حالة استخدام جلب قيود دفتر أستاذ الحجز
 */
@Injectable()
export class GetBookingLedgerUseCase {
  constructor(
    @Inject(PAYMENT_REPOSITORY_PORT)
    private readonly paymentRepository: IPaymentRepository,
  ) {}

  /**
   * تنفيذ الاستعلام لجلب قيود الحجز المحاسبية
   * @param bookingId معرف الحجز المطلوب
   * @returns مصفوفة القيود المالية
   */
  async execute(bookingId: string): Promise<BookingLedgerResponseDto[]> {
    if (!bookingId || typeof bookingId !== 'string') {
      return [];
    }

    const entries = await this.paymentRepository.findBookingLedger(bookingId);
    return (entries || []).map((entry) => ({
      id: entry.id,
      bookingId: entry.bookingId,
      userId: entry.userId,
      type: (entry as any).type ?? (entry as any).entryType ?? 'ESCROW_CAPTURE',
      direction: entry.direction,
      amountEgp: toSafeNumber((entry as any).amountEgp ?? (entry as any).amount, 0),
      balanceAfterEgp: toSafeNumber((entry as any).balanceAfterEgp ?? (entry as any).balanceAfter, 0),
      descriptionAr: (entry as any).descriptionAr ?? (entry as any).description ?? '',
      createdAt: toSafeIso(entry.createdAt),
    }));
  }
}

// --- Merged from get-host-wallet.use-case.ts ---
/**
 * كائن نقل بيانات محفظة المضيف المالية
 */
export interface HostWalletResponseDto {
  userId: string;
  fullName: string | null;
  availableWalletBalance: number;
  grossWalletBalance: number;
  pendingPayoutsTotal: number;
  pendingDepositsTotal: number;
  escrowHeldBalance: number;
  withdrawnBalance: number;
  totalWithdrawnEgp: number;
  ledgerEntries: Array<{
    id: string;
    bookingId: string | null;
    type: string;
    direction: string;
    amountEgp: number;
    balanceAfterEgp: number;
    descriptionAr: string;
    createdAt: string;
  }>;
  payoutRequests: Array<{
    id: string;
    amountEgp: number;
    method: string;
    accountIdentifier: string;
    status: string;
    adminNotes: string | null;
    createdAt: string;
  }>;
  depositRequests: Array<{
    id: string;
    amountEgp: number;
    method: string;
    senderIdentifier: string;
    receiptUrl: string | null;
    transactionRef: string | null;
    status: string;
    adminNotes: string | null;
    processedAt: string | null;
    createdAt: string;
  }>;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * حالة استخدام جلب تفاصيل محفظة المضيف المالية
 */
@Injectable()
export class GetHostWalletUseCase {
  constructor(
    @Inject(PAYMENT_REPOSITORY_PORT)
    private readonly paymentRepository: IPaymentRepository,
  ) {}

  /**
   * تنفيذ الاستعلام لحساب أرصدة المحفظة وجلب قيودها وطلبات السحب
   * @param userId معرف المستخدم المضيف
   * @returns تفاصيل الأرصدة والقيود
   */
  async execute(userId: string): Promise<HostWalletResponseDto> {
    if (!userId || typeof userId !== 'string' || !UUID_REGEX.test(userId)) {
      return {
        userId: userId || '',
        fullName: 'مُضيف رحال',
        availableWalletBalance: 0,
        grossWalletBalance: 0,
        pendingPayoutsTotal: 0,
        pendingDepositsTotal: 0,
        escrowHeldBalance: 0,
        withdrawnBalance: 0,
        totalWithdrawnEgp: 0,
        ledgerEntries: [],
        payoutRequests: [],
        depositRequests: [],
      };
    }

    const { user, ledgerEntries, payoutRequests, depositRequests } =
      await this.paymentRepository.findUserWithLedgerAndPayouts(userId);

    if (!user) {
      return {
        userId,
        fullName: 'مُضيف رحال',
        availableWalletBalance: 0,
        grossWalletBalance: 0,
        pendingPayoutsTotal: 0,
        pendingDepositsTotal: 0,
        escrowHeldBalance: 0,
        withdrawnBalance: 0,
        totalWithdrawnEgp: 0,
        ledgerEntries: [],
        payoutRequests: [],
        depositRequests: [],
      };
    }

    const rawLedgers = Array.isArray(ledgerEntries) ? ledgerEntries : [];
    const rawPayouts = Array.isArray(payoutRequests) ? payoutRequests : [];
    const rawDeposits = Array.isArray(depositRequests) ? depositRequests : [];

    const availableBal = toSafeNumber(user.availableWalletBalance, 0);
    const escrowBal = toSafeNumber(user.escrowHeldBalance, 0);

    const pendingPayoutsTotal = rawPayouts
      .filter((p) => {
        const st = String(p.status || '').toUpperCase();
        return st === 'PENDING' || st === 'PROCESSING' || st === 'APPROVED';
      })
      .reduce(
        (sum, p) =>
          sum +
          toSafeNumber(
            (p as any).amountEgp ?? (p as any).amount,
            0,
          ),
        0,
      );

    const pendingDepositsTotal = rawDeposits
      .filter((d) => String(d.status || '').toUpperCase() === 'PENDING')
      .reduce((sum, d) => sum + toSafeNumber((d as any).amountEgp, 0), 0);

    const withdrawnBalance = toSafeNumber(
      (user as any).withdrawnBalance ?? (user as any).totalWithdrawnEgp,
      0,
    );

    const effectiveAvailableBalance = Number(
      Math.max(0, availableBal).toFixed(2),
    );
    const grossBalance = Number(
      Math.max(0, availableBal + pendingPayoutsTotal).toFixed(2),
    );

    return {
      userId: user.id,
      fullName: user.fullName || 'مُضيف رحال',
      availableWalletBalance: effectiveAvailableBalance,
      grossWalletBalance: grossBalance,
      pendingPayoutsTotal: Number(pendingPayoutsTotal.toFixed(2)),
      pendingDepositsTotal: Number(pendingDepositsTotal.toFixed(2)),
      escrowHeldBalance: escrowBal,
      withdrawnBalance: Number(Math.max(0, withdrawnBalance).toFixed(2)),
      totalWithdrawnEgp: Number(Math.max(0, withdrawnBalance).toFixed(2)),
      ledgerEntries: rawLedgers.map((entry) => ({
        id: entry.id,
        bookingId: entry.bookingId ?? null,
        type: (entry as any).type ?? (entry as any).entryType ?? 'ESCROW_CAPTURE',
        direction: entry.direction ?? 'CREDIT',
        amountEgp: toSafeNumber(
          (entry as any).amountEgp ?? (entry as any).amount,
          0,
        ),
        balanceAfterEgp: toSafeNumber(
          (entry as any).balanceAfterEgp ?? (entry as any).balanceAfter,
          availableBal,
        ),
        descriptionAr:
          (entry as any).descriptionAr ??
          (entry as any).description ??
          'قيد تسوية محفظة',
        createdAt: toSafeIso(entry.createdAt),
      })),
      payoutRequests: rawPayouts.map((p) => ({
        id: p.id,
        amountEgp: toSafeNumber(
          (p as any).amountEgp ?? (p as any).amount,
          0,
        ),
        method: (p as any).method ?? (p as any).payoutMethod ?? 'INSTAPAY',
        accountIdentifier:
          (p as any).accountIdentifier ??
          (p as any).destinationAccount ??
          '',
        status: p.status || 'PENDING',
        adminNotes: p.adminNotes ?? null,
        createdAt: toSafeIso(p.createdAt),
      })),
      depositRequests: rawDeposits.map((d) => ({
        id: d.id,
        amountEgp: toSafeNumber((d as any).amountEgp, 0),
        method: (d as any).method ?? 'INSTAPAY',
        senderIdentifier: (d as any).senderIdentifier ?? '',
        receiptUrl: (d as any).receiptUrl ?? null,
        transactionRef: (d as any).transactionRef ?? null,
        status: d.status || 'PENDING',
        adminNotes: d.adminNotes ?? null,
        processedAt: d.processedAt ? toSafeIso(d.processedAt) : null,
        createdAt: toSafeIso(d.createdAt),
      })),
    };
  }
}

// --- Merged from release-escrow.use-case.ts ---
/**
 * حالة استخدام فك الحجز عن أموال الإيجار ونقلها للمضيف
 */
@Injectable()
export class ReleaseEscrowUseCase {
  private readonly logger = new Logger(ReleaseEscrowUseCase.name);

  constructor(
    @Inject(PAYMENT_REPOSITORY_PORT)
    private readonly paymentRepository: IPaymentRepository,
  ) {}

  /**
   * البحث عن كافة الحجوزات المؤهلة لفك الضمان المالي وتحرير مستحقاتها دفعة واحدة
   * @returns كائن يحتوي على عدد الحجوزات وإجمالي المبالغ المحررة
   */
  async releaseEligibleEscrows(): Promise<{
    releasedCount: number;
    totalReleasedEgp: number;
  }> {
    const res = this.paymentRepository.releaseEligibleEscrows
      ? await this.paymentRepository.releaseEligibleEscrows()
      : { releasedCount: 0, totalReleasedEgp: 0 };

    this.logger.log(
      `Released escrow for ${res.releasedCount} bookings, totaling ${res.totalReleasedEgp} EGP.`,
    );

    return res;
  }

  /**
   * تحرير ضمان حجز فردي محدد ونقل صافي الإيجار إلى رصيد المضيف مع تدوين القيد المحاسبي
   * @param bookingId معرف الحجز المراد فك ضمانه
   * @param force تجاوز التحقق من انقضاء وقت المعاينة (يستخدم إدارياً فقط)
   */
  async releaseSingleBookingEscrow(
    bookingId: string,
    force = false,
  ): Promise<{ success: boolean; releasedAmount: number }> {
    if (!this.paymentRepository.releaseSingleBookingEscrow) {
      return { success: false, releasedAmount: 0 };
    }
    return this.paymentRepository.releaseSingleBookingEscrow(bookingId, force);
  }
}

// --- Merged from request-payout.use-case.ts ---
/**
 * كائن نقل بيانات استجابة طلب سحب الأرباح
 */
export interface PayoutResponseDto {
  id: string;
  hostId: string;
  amountEgp: number;
  method: PayoutMethod;
  accountIdentifier: string;
  status: PayoutStatus;
  createdAt: string;
  messageAr: string;
}

/**
 * حالة استخدام تقديم طلب سحب رصيد مالي
 */
@Injectable()
export class RequestPayoutUseCase {
  constructor(
    @Inject(PAYMENT_REPOSITORY_PORT)
    private readonly paymentRepository: IPaymentRepository,
  ) {}

  /** Validates payout limits & available balance, then creates a pending withdrawal request. */
  async execute(params: CreatePayoutRequestParams): Promise<PayoutResponseDto> {
    return this.executeCore(params);
  }

  private async executeCore(
    params: CreatePayoutRequestParams,
  ): Promise<PayoutResponseDto> {
    if (
      !params.hostId ||
      typeof params.hostId !== 'string' ||
      !UUID_REGEX.test(params.hostId)
    ) {
      throw new PayoutHostNotFoundException(RequestPayoutUseCase.name);
    }

    let minPayout: number = MINIMUM_PAYOUT_AMOUNT_EGP;
    let maxPayout: number = MAXIMUM_PAYOUT_AMOUNT_EGP;
    if (this.paymentRepository.getFinancialConfig) {
      try {
        const config = (await this.paymentRepository.getFinancialConfig()) as {
          minPayoutAmountEgp?: number;
          maxPayoutAmountEgp?: number;
        } | null;
        if (config) {
          if (config.minPayoutAmountEgp !== undefined) {
            minPayout = Number(config.minPayoutAmountEgp);
          }
          if (config.maxPayoutAmountEgp !== undefined) {
            maxPayout = Number(config.maxPayoutAmountEgp);
          }
        }
      } catch {
        // fallback to defaults
      }
    }

    const normalizedAmountEgp = Number(Number(params.amountEgp).toFixed(2));
    if (
      params.amountEgp === undefined ||
      params.amountEgp === null ||
      isNaN(normalizedAmountEgp) ||
      normalizedAmountEgp < minPayout ||
      normalizedAmountEgp > maxPayout
    ) {
      throw new InvalidPayoutAmountException(
        `Payout withdrawal amount must be between ${minPayout} and ${maxPayout} EGP`,
        `مبلغ طلب سحب الأرباح يجب أن يكون بين ${minPayout} و ${maxPayout} جنيه مصري`,
        RequestPayoutUseCase.name,
      );
    }

    const trimmedAccount = params.accountIdentifier?.trim();
    if (!trimmedAccount) {
      throw new InvalidPayoutAmountException(
        'Valid account identifier or phone number is required',
        'يرجى إدخال رقم هاتف محفظة كاش أو معرف انستاباي صالح',
        RequestPayoutUseCase.name,
      );
    }

    const { user } =
      await this.paymentRepository.findUserWithLedgerAndPayouts(params.hostId);

    if (!user) {
      throw new PayoutHostNotFoundException(RequestPayoutUseCase.name);
    }

    const availableBalance = Number(user.availableWalletBalance || 0);

    if (availableBalance < normalizedAmountEgp) {
      throw new InsufficientWalletBalanceException(
        availableBalance,
        normalizedAmountEgp,
        RequestPayoutUseCase.name,
      );
    }

    const created = await this.paymentRepository.createPayoutRequest({
      hostId: params.hostId,
      amountEgp: normalizedAmountEgp,
      method: params.method,
      accountIdentifier: trimmedAccount,
    });

    return {
      id: created.id,
      hostId: created.hostId,
      amountEgp: Number(created.amountEgp),
      method: created.method,
      accountIdentifier: created.accountIdentifier,
      status: created.status,
      createdAt: created.createdAt.toISOString(),
      messageAr: `تم عمل طلب سحب بمبلغ ${Number(created.amountEgp).toLocaleString('ar-EG')} ج.م بنجاح`,
    };
  }
}

// --- Merged from disputes.service.ts ---

// --- Merged from dispute.repository.port.ts ---
/** رمز حقن التبعيات لمستودع النزاعات */
export const DISPUTE_REPOSITORY_PORT = Symbol('DISPUTE_REPOSITORY_PORT');

type UserWithOptionalKyc = User & {
  kycVerification?: KycVerification | null;
};

/** نوع بيانات النزاع شاملاً العلاقات المرتبطة (الحجز، العقار، المضيف، النزيل، والعقد الرقمي) */
export type DisputeWithRelations = Dispute & {
  booking: Booking & {
    property: Property & { host: UserWithOptionalKyc };
    guest: UserWithOptionalKyc;
    digitalContract?: DigitalContract | null;
  };
  initiator: User;
};

/** نوع بيانات الحجز المكتمل لإصدار محضر إثبات الحالة وتقرير النزاع الجنائي/الرسمي */
export type BookingForPoliceReport = Booking & {
  property: Property & { host: UserWithOptionalKyc };
  guest: UserWithOptionalKyc;
  digitalContract?: DigitalContract | null;
  dispute?: Dispute | null;
};

/** معلمات إنشاء أو تحديث ملف نزاع على حجز */
export interface CreateOrUpdateDisputeParams {
  readonly bookingId: string;
  readonly initiatorId: string;
  readonly incidentCategory?: string;
  readonly incidentOccurredAt?: Date | null;
  readonly reasonCode: string;
  readonly description: string;
  readonly itemizedClaims?: readonly ItemizedDamageClaim[];
  readonly violatedHouseRules?: readonly string[];
  readonly claimedAmount: number;
  readonly evidenceImageUrls: readonly string[];
  readonly officialPoliceReportNumber?: string | null;
  readonly officialPoliceStationAr?: string | null;
  readonly officialPoliceReportDate?: Date | null;
  readonly respondentDefenseAr?: string | null;
}

export interface UpdatePoliceReportParams {
  readonly disputeOrBookingId: string;
  readonly actorId: string;
  readonly isAdmin: boolean;
  readonly officialPoliceReportNumber?: string | null;
  readonly officialPoliceStationAr?: string | null;
  readonly officialPoliceReportDate?: Date | null;
  readonly respondentDefenseAr?: string | null;
}

/**
 * واجهة مستودع النزاعات والتحكيم المالي والإداري.
 */
export interface IDisputeRepository {
  /**
   * إنشاء نزاع جديد أو تحديث نزاع قائم على حجز معين.
   */
  createOrUpdateDispute(
    params: CreateOrUpdateDisputeParams,
  ): Promise<DisputeWithRelations>;

  /**
   * ربط أو تحديث رقم محضر الشرطة الرسمي وتاريخه ورد الطرف المشكو في حقه وإعادة حساب الختم التشفيري.
   */
  updatePoliceReportMetadata(
    params: UpdatePoliceReportParams,
  ): Promise<DisputeWithRelations>;

  /**
   * البحث عن النزاع القائم المرتبط بحجز معين بواسطة معرف الحجز.
   */
  findByBookingId(bookingId: string): Promise<DisputeWithRelations | null>;

  /**
   * استرجاع كافة بيانات الحجز وأطرافه وعقده الرقمي لإصدار تقرير الشرطة أو الإثبات القانوني.
   */
  findBookingForPoliceReport(
    bookingId: string,
  ): Promise<BookingForPoliceReport | null>;

  /**
   * البحث عن سجل الحجز/النزاع بواسطة الرقم المرجعي للمحضر أو رقم النزاع أو رقم العقد.
   */
  findBookingByReferenceOrDispute(
    refOrId: string,
  ): Promise<BookingForPoliceReport | null>;

  /**
   * التحقق من البصمة التشفيرية (SHA-256 Hash) أو الرقم المرجعي للمستند (عقد رقمي، محضر جنائي، أو ختم صورة دليل).
   */
  verifyDocumentOrEvidenceHash(hashOrRef: string): Promise<{
    readonly verified: boolean;
    readonly documentType: 'DIGITAL_CONTRACT' | 'FORENSIC_POLICE_REPORT' | 'EVIDENCE_PHOTO_SEAL' | 'UNKNOWN';
    readonly documentTypeLabelAr: string;
    readonly referenceNumber: string;
    readonly bookingId: string | null;
    readonly disputeId: string | null;
    readonly contractId: string | null;
    readonly sha256Hash: string;
    readonly propertyTitleAr: string | null;
    readonly hostFullNameAr: string | null;
    readonly guestFullNameAr: string | null;
    readonly depositStatus: string | null;
    readonly issuedAtIso: string;
    readonly evidencePhotosCount: number;
  }>;

  findDisputeParticipantsByEvidenceFilename?(
    filename: string,
  ): Promise<{ guestId: string; hostId: string } | null>;
}

// --- Merged from file-dispute.use-case.ts ---
/**
 * أمر فتح نزاع على حجز سكني متضمناً الوصف والمبلغ المطالب به والأدلة.
 */
export interface FileDisputeCommand {
  readonly bookingId: string;
  readonly initiatorId: string;
  readonly incidentCategory?: string;
  readonly incidentOccurredAt?: string;
  readonly reasonCode?: string;
  readonly description: string;
  readonly itemizedClaims?: readonly ItemizedDamageClaim[];
  readonly violatedHouseRules?: readonly string[];
  readonly claimedAmount?: number;
  readonly evidenceImages?: readonly string[];
  readonly officialPoliceReportNumber?: string;
  readonly officialPoliceStationAr?: string;
  readonly officialPoliceReportDate?: string;
  readonly respondentDefenseAr?: string;
}

/**
 * كائن نقل بيانات النزاع المنسق الجاهز للعرض في واجهة المستخدم.
 */
export interface SerializedDisputeDto {
  readonly id: string;
  readonly bookingId: string;
  readonly initiatorId: string;
  readonly caseRef: string | null;
  readonly incidentCategory: string;
  readonly reasonCode: string;
  readonly description: string;
  readonly itemizedClaims: readonly ItemizedDamageClaim[];
  readonly violatedHouseRules: readonly string[];
  readonly claimedAmount: number;
  readonly evidenceImageUrls: readonly string[];
  readonly evidenceFileHashes: readonly EvidenceFileFingerprint[];
  readonly evidenceBundleHash: string | null;
  readonly officialPoliceReportNumber: string | null;
  readonly officialPoliceStationAr: string | null;
  readonly officialPoliceReportDate: string | null;
  readonly respondentDefenseAr: string | null;
  readonly status: DisputeStatus;
  readonly resolutionType: DisputeResolutionType | null;
  readonly adminNotes: string | null;
  readonly createdAt: string;
}

/**
 * خدمة حالة الاستخدام لفتح النزاعات ومعالجة أدلة الشكاوى في منصة رحال.
 */
@Injectable()
export class FileDisputeUseCase {
  constructor(
    @Inject(DISPUTE_REPOSITORY_PORT)
    private readonly disputeRepository: IDisputeRepository,
    private readonly diskStorageService: DiskStorageService,
  ) {}

  /**
   * تنفيذ إنشاء أو تحديث النزاع مع حفظ ملفات الأدلة وتجميد الضمان المالي.
   * @param params أمر فتح النزاع
   * @returns تفاصيل النزاع المسجل
   * @throws {AppDomainException} في حال عدم صحة معرف الحجز أو فراغ وصف الشكوى
   */
  async execute(params: FileDisputeCommand): Promise<SerializedDisputeDto> {
    const cleanBookingId = params.bookingId?.trim();
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        cleanBookingId,
      );

    if (!isUuid) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'INVALID_BOOKING_ID_FORMAT',
        messageAr: 'معرف الحجز غير صالح',
        messageEn: 'Booking ID format is invalid',
        moduleName: 'disputes',
        useCaseName: FileDisputeUseCase.name,
      });
    }

    const cleanDescription = params.description?.trim();
    if (!cleanDescription || cleanDescription.length < 15) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'DISPUTE_DESCRIPTION_REQUIRED',
        messageAr:
          'يرجى كتابة شرح تفصيلي واضح لما حدث وسبب تحرير المحضر (١٥ حرفاً على الأقل)؛ لا يمكن إصدار محضر بدون سبب مفصل',
        messageEn:
          'Detailed incident narrative (at least 15 characters) is strictly required to file a dispute or generate a police report',
        moduleName: 'disputes',
        useCaseName: FileDisputeUseCase.name,
      });
    }
    if (
      cleanDescription.includes('[اكتب الوصف الدقيق') ||
      cleanDescription.includes('[اذكر الوصف الدقيق')
    ) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'DISPUTE_TEMPLATE_PLACEHOLDER_UNFILLED',
        messageAr:
          'يرجى استبدال النص الإرشادي داخل الأقواس بوقائع وتفاصيل المشكلة الحقيقية التي حدثت قبل إصدار المحضر',
        messageEn:
          'Please replace the template placeholder with the actual incident facts before submitting',
        moduleName: 'disputes',
        useCaseName: FileDisputeUseCase.name,
      });
    }

    const evidenceImageUrls =
      await this.diskStorageService.persistPropertyMediaBatch(
        params.evidenceImages ? [...params.evidenceImages] : [],
        'dispute',
      );
    if (evidenceImageUrls.length === 0) {
      throw AppDomainException.badRequest({
        errorCode: 'DISPUTE_EVIDENCE_REQUIRED',
        messageAr:
          'يرجى إرفاق صورة دليل واحدة على الأقل لتوثيق الواقعة وتجميد أموال الضمان',
        messageEn: 'At least one evidence photo is required to file a dispute',
        moduleName: 'disputes',
        useCaseName: FileDisputeUseCase.name,
      });
    }

    const normalizedCategory = normalizeIncidentCategory(
      params.incidentCategory || params.reasonCode,
    );
    const parsedOccurredAt =
      params.incidentOccurredAt && params.incidentOccurredAt.trim()
        ? new Date(params.incidentOccurredAt.trim())
        : null;
    const validOccurredAt =
      parsedOccurredAt && !Number.isNaN(parsedOccurredAt.getTime())
        ? parsedOccurredAt
        : null;

    const parsedPoliceDate =
      params.officialPoliceReportDate && params.officialPoliceReportDate.trim()
        ? new Date(params.officialPoliceReportDate.trim())
        : null;
    const validPoliceDate =
      parsedPoliceDate && !Number.isNaN(parsedPoliceDate.getTime())
        ? parsedPoliceDate
        : null;

    const cleanClaims: ItemizedDamageClaim[] = Array.isArray(params.itemizedClaims)
      ? params.itemizedClaims
          .filter((c) => c && String(c.itemAr || '').trim())
          .map((c) => ({
            itemAr: String(c.itemAr).trim(),
            estimatedEgp: Math.max(0, Number(c.estimatedEgp || 0)),
            notesAr: c.notesAr ? String(c.notesAr).trim() : undefined,
          }))
      : [];

    const cleanViolatedRules: string[] = Array.isArray(params.violatedHouseRules)
      ? params.violatedHouseRules
          .map((r) => String(r || '').trim())
          .filter(Boolean)
      : [];

    const saved = await this.disputeRepository.createOrUpdateDispute({
      bookingId: cleanBookingId,
      initiatorId: params.initiatorId,
      incidentCategory: normalizedCategory,
      incidentOccurredAt: validOccurredAt,
      reasonCode: params.reasonCode?.trim() || normalizedCategory,
      description: cleanDescription,
      itemizedClaims: cleanClaims,
      violatedHouseRules: cleanViolatedRules,
      claimedAmount: Math.max(0, Number(params.claimedAmount ?? 0)),
      evidenceImageUrls,
      officialPoliceReportNumber:
        params.officialPoliceReportNumber?.trim() || null,
      officialPoliceStationAr: params.officialPoliceStationAr?.trim() || null,
      officialPoliceReportDate: validPoliceDate,
      respondentDefenseAr: params.respondentDefenseAr?.trim() || null,
    });

    const savedAny = saved as any;
    return {
      id: saved.id,
      bookingId: saved.bookingId,
      initiatorId: saved.initiatorId,
      caseRef: savedAny.caseRef || saved.policeReportNumber || null,
      incidentCategory: savedAny.incidentCategory || normalizedCategory,
      reasonCode: saved.reasonCode,
      description: saved.description,
      itemizedClaims: Array.isArray(savedAny.itemizedClaimsJson)
        ? (savedAny.itemizedClaimsJson as ItemizedDamageClaim[])
        : cleanClaims,
      violatedHouseRules: Array.isArray(savedAny.violatedHouseRulesJson)
        ? (savedAny.violatedHouseRulesJson as string[])
        : cleanViolatedRules,
      claimedAmount: Number(saved.claimedAmount),
      evidenceImageUrls: Array.isArray(saved.evidenceImageUrls)
        ? (saved.evidenceImageUrls as string[])
        : [],
      evidenceFileHashes: Array.isArray(saved.evidenceFileHashes)
        ? (saved.evidenceFileHashes as unknown as EvidenceFileFingerprint[])
        : [],
      evidenceBundleHash:
        savedAny.evidenceBundleHash || saved.evidenceSealHash || null,
      officialPoliceReportNumber: savedAny.officialPoliceReportNumber || null,
      officialPoliceStationAr: savedAny.officialPoliceStationAr || null,
      officialPoliceReportDate: savedAny.officialPoliceReportDate
        ? new Date(savedAny.officialPoliceReportDate).toISOString()
        : null,
      respondentDefenseAr: savedAny.respondentDefenseAr || null,
      status: saved.status,
      resolutionType: saved.resolutionType,
      adminNotes: saved.adminNotes,
      createdAt: saved.createdAt.toISOString(),
    };
  }
}

// --- Merged from get-dispute-by-booking.use-case.ts ---
/**
 * كائن بيانات حقيبة محضر الشرطة والتقرير الجنائي الموثق بالأدلة والتوقيعات الرقمية.
 */
export interface PoliceReportKitDto {
  readonly reportNumber: string;
  readonly caseRef: string;
  readonly officialPoliceReportNumber?: string | null;
  readonly officialPoliceStationAr?: string | null;
  readonly officialPoliceReportDateIso?: string | null;
  readonly incidentCategory?: string | null;
  readonly incidentCategoryLabelAr?: string | null;
  readonly incidentOccurredAtIso?: string | null;
  readonly itemizedClaims?: readonly ItemizedDamageClaim[];
  readonly houseRulesSnapshot?: readonly string[];
  readonly violatedHouseRules?: readonly string[];
  readonly respondentDefenseAr?: string | null;
  readonly complainantRole?: 'OWNER' | 'RENTER';
  readonly generatedAtIso: string;
  readonly bookingId: string;
  readonly contractId: string | null;
  readonly propertyTitleAr: string;
  readonly exactAddressAr: string;
  readonly governorateAr: string;
  readonly safeZoneNameAr: string;
  readonly hostId?: string | null;
  readonly hostFullNameAr: string;
  readonly hostPhone: string;
  readonly hostNationalIdDisplay?: string | null;
  readonly guestId?: string | null;
  readonly guestFullNameAr: string;
  readonly guestPhone: string;
  readonly guestNationalIdMasked: string;
  readonly checkInDate: string;
  readonly checkOutDate: string;
  readonly nightsCount: number;
  readonly securityDepositEgp: number;
  readonly claimedAmountEgp: number;
  readonly disputeReasonAr: string;
  readonly guestSignatureHash: string | null;
  readonly hostSignatureHash: string | null;
  readonly sha256EvidenceSeal: string;
  readonly evidenceBundleHash: string;
  readonly evidenceFileHashes: readonly EvidenceFileFingerprint[];
  readonly verificationUrl: string;
  readonly liveEvidenceKeys: readonly string[];
  readonly liveEvidencePhotos: readonly string[];
  readonly disputeId?: string | null;
  readonly disputeStatus?: string | null;
  readonly disputeReasonCode?: string | null;
  readonly disputeCreatedAtIso?: string | null;
  readonly resolutionType?: string | null;
  readonly adminNotes?: string | null;
  readonly bookingStatus?: string | null;
  readonly depositHoldStatus?: string | null;
  readonly grossRentEgp?: number;
  readonly totalHoldEgp?: number;
  readonly propertyLatitude?: number | null;
  readonly propertyLongitude?: number | null;
  readonly checkInAtIso?: string | null;
  readonly checkOutAtIso?: string | null;
  readonly hostEmail?: string | null;
  readonly hostIsKycVerified?: boolean;
  readonly guestEmail?: string | null;
  readonly guestIsKycVerified?: boolean;
  readonly contractHashSha256?: string | null;
  readonly contractSignedAt?: string | null;
}

/**
 * كائن بيانات تفاصيل النزاع المنسقة المعروضة في لوحة تحكم التحكيم.
 */
export interface DisputeDetailsDto {
  readonly id: string;
  readonly bookingId: string;
  readonly initiatorId: string;
  readonly initiatorName: string;
  readonly reasonCode: string;
  readonly description: string;
  readonly claimedAmount: number;
  readonly evidenceImageUrls: readonly string[];
  readonly status: string;
  readonly resolutionType: string | null;
  readonly adminNotes: string | null;
  readonly policeReportKit: {
    readonly referenceCode: string;
    readonly propertyTitle: string;
    readonly exactAddress: string;
    readonly hostName: string;
    readonly hostPhone: string;
    readonly guestName: string;
    readonly guestPhone: string;
  };
  readonly createdAt: string;
}

/**
 * خدمة حالة الاستخدام لجلب تفاصيل النزاع وتوليد تقرير الشرطة القانوني.
 */
@Injectable()
export class GetDisputeByBookingUseCase {
  constructor(
    @Inject(DISPUTE_REPOSITORY_PORT)
    private readonly disputeRepository: IDisputeRepository,
    private readonly encryptionService: EncryptionService,
  ) {}

  /**
   * استرجاع تفاصيل النزاع المسجل لحجز معين مع فك تشفير العنوان التفصيلي.
   * @param bookingId معرف الحجز
   * @returns تفاصيل النزاع والبيانات القانونية
   * @throws {AppDomainException} عند خطأ صيغة المعرف أو عدم العثور على النزاع
   */
  async execute(
    bookingId: string,
    actor?: { readonly id: string; readonly role?: string },
  ): Promise<DisputeDetailsDto> {
    const cleanBookingId = bookingId?.trim();
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        cleanBookingId,
      );

    if (!isUuid) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'INVALID_BOOKING_ID_FORMAT',
        messageAr: 'معرف الحجز غير صالح',
        messageEn: 'Booking ID format is invalid',
        moduleName: 'disputes',
        useCaseName: GetDisputeByBookingUseCase.name,
      });
    }

    const dispute = await this.disputeRepository.findByBookingId(cleanBookingId);
    if (!dispute) {
      throw new AppDomainException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: 'DISPUTE_NOT_FOUND',
        messageAr: 'لا يوجد سجل نزاع مسجل لهذا الحجز',
        messageEn: 'No dispute found for this booking',
        moduleName: 'disputes',
        useCaseName: GetDisputeByBookingUseCase.name,
      });
    }

    if (
      actor &&
      actor.role !== 'SUPER_ADMIN' &&
      dispute.booking.guestId !== actor.id &&
      dispute.booking.property.hostId !== actor.id
    ) {
      throw AppDomainException.forbidden({
        errorCode: 'DISPUTE_ACCESS_FORBIDDEN',
        messageAr:
          'غير مصرح: يقتصر الاطلاع على ملف النزاع على طرفي الحجز أو الإدارة العليا فقط',
        messageEn: 'Only booking participants or super admin can view dispute details',
        moduleName: 'disputes',
        useCaseName: GetDisputeByBookingUseCase.name,
      });
    }

    let exactAddress = dispute.booking.property.city;
    try {
      exactAddress = this.encryptionService.decryptText(
        dispute.booking.property.encryptedAddress,
      );
    } catch {
      exactAddress = dispute.booking.property.city;
    }

    return {
      id: dispute.id,
      bookingId: dispute.bookingId,
      initiatorId: dispute.initiatorId,
      initiatorName: dispute.initiator.fullName,
      reasonCode: dispute.reasonCode,
      description: dispute.description,
      claimedAmount: Number(dispute.claimedAmount),
      evidenceImageUrls: Array.isArray(dispute.evidenceImageUrls)
        ? (dispute.evidenceImageUrls as string[])
        : [],
      status: dispute.status,
      resolutionType: dispute.resolutionType,
      adminNotes: dispute.adminNotes,
      policeReportKit: {
        referenceCode: `EG-POLICE-${dispute.id.slice(0, 8).toUpperCase()}`,
        propertyTitle: dispute.booking.property.title,
        exactAddress,
        hostName: dispute.booking.property.host.fullName,
        hostPhone: dispute.booking.property.host.phoneNumber,
        guestName: dispute.booking.guest.fullName,
        guestPhone: dispute.booking.guest.phoneNumber,
      },
      createdAt: toSafeIso(dispute.createdAt),
    };
  }

  /**
   * توليد حقيبة محضر الشرطة والتقرير الجنائي الموثق بالأدلة وتوقيعات العقد الرقمي لحجز متنازع عليه.
   * @param bookingId معرف الحجز
   * @returns كائن حقيبة محضر الشرطة المكتمل
   * @throws {AppDomainException} في حال عدم صحة معرف الحجز أو عدم العثور عليه
   */
  async getPoliceReportKit(
    bookingId: string,
    actor?: { readonly id: string; readonly role?: string },
  ): Promise<PoliceReportKitDto> {
    const cleanBookingId = bookingId?.trim();
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        cleanBookingId,
      );

    if (!isUuid) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'INVALID_BOOKING_ID_FORMAT',
        messageAr: 'معرف الحجز غير صالح',
        messageEn: 'Booking ID format is invalid',
        moduleName: 'disputes',
        useCaseName: GetDisputeByBookingUseCase.name,
      });
    }

    const booking =
      await this.disputeRepository.findBookingForPoliceReport(cleanBookingId);

    if (!booking) {
      throw new AppDomainException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: 'BOOKING_FOR_POLICE_REPORT_NOT_FOUND',
        messageAr: 'سجل الحجز المطلوب لاستخراج الحقيبة القانونية ومحضر الشرطة غير موجود',
        messageEn: 'Booking record not found for Police Report Kit generation',
        moduleName: 'disputes',
        useCaseName: GetDisputeByBookingUseCase.name,
      });
    }

    if (
      actor &&
      actor.role !== 'SUPER_ADMIN' &&
      booking.guestId !== actor.id &&
      booking.property.hostId !== actor.id
    ) {
      throw AppDomainException.forbidden({
        errorCode: 'POLICE_REPORT_ACCESS_FORBIDDEN',
        messageAr:
          'غير مصرح: يقتصر استخراج حقيبة محضر الشرطة الجنائي على طرفي الحجز أو الإدارة العليا فقط',
        messageEn:
          'Only booking participants or super admin can generate a Police Report Kit',
        moduleName: 'disputes',
        useCaseName: GetDisputeByBookingUseCase.name,
      });
    }

    let exactAddress = booking.property.city;
    try {
      exactAddress = this.encryptionService.decryptText(
        booking.property.encryptedAddress,
      );
    } catch {
      exactAddress = `${booking.property.safeZoneName} — ${booking.property.governorate}`;
    }

    const dispute = booking.dispute;
    if (!dispute) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'POLICE_REPORT_REQUIRES_ACTIVE_DISPUTE',
        messageAr:
          'لا يمكن استخراج محضر شرطة لحجز سليم بدون سبب؛ يجب أولاً تسجيل واقعة النزاع وتوضيح ما حدث تفصيلياً أثناء الإقامة أو خلال مهلة الفحص القانونية',
        messageEn:
          'A Police Report Kit can only be generated when an official dispute with a documented incident narrative has been filed',
        moduleName: 'disputes',
        useCaseName: GetDisputeByBookingUseCase.name,
      });
    }
    const evidenceList: readonly string[] =
      Array.isArray(dispute.evidenceImageUrls)
        ? (dispute.evidenceImageUrls as string[])
        : [];

    const contractId = booking.digitalContract?.id ?? null;
    const guestSig =
      booking.digitalContract?.guestSignatureHash ??
      booking.digitalContract?.contractHashSha256 ??
      null;
    const hostSig = booking.digitalContract?.hostSignatureHash ?? null;

    const disputeAny = dispute as any;
    const caseRef =
      (disputeAny?.caseRef && String(disputeAny.caseRef).trim()) ||
      computeDisputeCaseRef(booking.id, dispute?.createdAt || booking.createdAt);
    const incidentCategory = normalizeIncidentCategory(
      disputeAny?.incidentCategory || dispute?.reasonCode,
    );
    const complainantRole: 'OWNER' | 'RENTER' =
      dispute?.initiatorId && dispute.initiatorId === booking.guestId
        ? 'RENTER'
        : 'OWNER';
    const storedFileHashes: EvidenceFileFingerprint[] = Array.isArray(
      disputeAny?.evidenceFileHashes,
    )
      ? (disputeAny.evidenceFileHashes as any[])
          .filter((x) => x && x.sha256)
          .map((x) => ({
            url: String(x.url || ''),
            sha256: String(x.sha256),
            fileName: x.fileName ? String(x.fileName) : undefined,
            mimeType: x.mimeType ? String(x.mimeType) : undefined,
            sizeBytes: typeof x.sizeBytes === 'number' ? x.sizeBytes : undefined,
            uploadedAtIso: x.uploadedAtIso ? String(x.uploadedAtIso) : undefined,
            uploaderRole: x.uploaderRole ? String(x.uploaderRole) : undefined,
          }))
      : [];

    const hydratedFileHashes: EvidenceFileFingerprint[] =
      storedFileHashes.length > 0
        ? storedFileHashes
        : evidenceList
            .map((url, idx): EvidenceFileFingerprint | null => {
              const clean = String(url || '').trim();
              const uploadsIdx = clean.indexOf('/uploads/');
              if (uploadsIdx >= 0) {
                const rel = clean.slice(uploadsIdx + '/uploads/'.length).split('?')[0];
                const abs =
                  rel && !rel.includes('..')
                    ? path.resolve(process.cwd(), 'uploads', rel)
                    : null;
                if (abs && fs.existsSync(abs) && fs.statSync(abs).isFile()) {
                  return {
                    url: clean,
                    fileName: path.basename(abs),
                    sha256: crypto
                      .createHash('sha256')
                      .update(fs.readFileSync(abs))
                      .digest('hex'),
                    uploaderRole:
                      complainantRole === 'OWNER' ? 'مالك العقار' : 'المستأجر',
                  };
                }
              }
              return {
                url: clean,
                fileName: `evidence-${idx + 1}`,
                sha256: crypto.createHash('sha256').update(clean).digest('hex'),
                uploaderRole:
                  complainantRole === 'OWNER' ? 'مالك العقار' : 'المستأجر',
              };
            })
            .filter((x): x is EvidenceFileFingerprint => Boolean(x));

    const officialPoliceReportNumber: string | null =
      disputeAny?.officialPoliceReportNumber || null;
    const officialPoliceStationAr: string | null =
      disputeAny?.officialPoliceStationAr || null;
    const officialPoliceReportDateIso: string | null =
      disputeAny?.officialPoliceReportDate
        ? toSafeIso(disputeAny.officialPoliceReportDate)
        : null;

    const evidenceBundleHash =
      (disputeAny?.evidenceBundleHash && String(disputeAny.evidenceBundleHash).trim()) ||
      computeCanonicalEvidenceBundleHash({
        caseRef,
        bookingId: booking.id,
        disputeId: dispute?.id || booking.id,
        incidentCategory,
        description:
          dispute?.description ||
          booking.abortNotes ||
          'تقرير توثيق واقعة ونزاع إيجاري معتمد إلكترونياً',
        evidenceFileHashes: hydratedFileHashes.map((e) => e.sha256),
        officialPoliceReportNumber,
      });

    const verificationUrl = buildVerificationQrUrl({
      caseRef,
      bundleHash: evidenceBundleHash,
    });

    const maskedNid =
      (booking.guest as any).kycVerification?.nationalIdMasked ||
      (booking.guest.isKycVerified
        ? 'رقم قومي موثق بالسجل المدني'
        : 'غير موثق بعد');
    const hostMaskedNid =
      (booking.property.host as any).kycVerification?.nationalIdMasked ||
      (booking.property.host.isKycVerified
        ? 'رقم قومي موثق بالسجل المدني'
        : 'غير موثق بعد');

    return {
      reportNumber: caseRef,
      caseRef,
      officialPoliceReportNumber,
      officialPoliceStationAr,
      officialPoliceReportDateIso,
      incidentCategory,
      incidentCategoryLabelAr: getIncidentCategoryLabelAr(incidentCategory),
      incidentOccurredAtIso: disputeAny?.incidentOccurredAt
        ? toSafeIso(disputeAny.incidentOccurredAt)
        : dispute
          ? toSafeIso(dispute.createdAt)
          : null,
      itemizedClaims: Array.isArray(disputeAny?.itemizedClaimsJson)
        ? (disputeAny.itemizedClaimsJson as ItemizedDamageClaim[])
        : [],
      houseRulesSnapshot: Array.isArray(booking.houseRulesSnapshot)
        ? (booking.houseRulesSnapshot as string[])
        : Array.isArray((booking.property as any)?.houseRules)
          ? ((booking.property as any).houseRules as string[])
          : [],
      violatedHouseRules: Array.isArray(disputeAny?.violatedHouseRulesJson)
        ? (disputeAny.violatedHouseRulesJson as string[])
        : [],
      respondentDefenseAr: disputeAny?.respondentDefenseAr ?? null,
      complainantRole,
      generatedAtIso: new Date().toISOString(),
      bookingId: booking.id,
      contractId,
      propertyTitleAr: booking.property.title,
      exactAddressAr: exactAddress,
      governorateAr: booking.property.governorate,
      safeZoneNameAr: booking.property.safeZoneName,
      hostId: booking.property.hostId,
      hostFullNameAr: booking.property.host.fullName,
      hostPhone: booking.property.host.phoneNumber,
      hostEmail: booking.property.host.email,
      hostIsKycVerified: Boolean(booking.property.host.isKycVerified),
      hostNationalIdDisplay: hostMaskedNid,
      guestId: booking.guestId,
      guestFullNameAr: booking.guest.fullName,
      guestPhone: booking.guest.phoneNumber,
      guestEmail: booking.guest.email,
      guestIsKycVerified: Boolean(booking.guest.isKycVerified),
      guestNationalIdMasked: maskedNid,
      checkInDate: toSafeIso(booking.checkInDate).slice(0, 10),
      checkOutDate: toSafeIso(booking.checkOutDate).slice(0, 10),
      nightsCount: booking.nightsCount,
      grossRentEgp: Number(booking.grossRent ?? 0),
      securityDepositEgp: Number(booking.securityDeposit),
      totalHoldEgp: Number(
        (booking as any).totalHold ??
          Number(booking.grossRent ?? 0) + Number(booking.securityDeposit ?? 0),
      ),
      claimedAmountEgp: Number(
        dispute?.claimedAmount ?? booking.securityDeposit,
      ),
      disputeId: dispute?.id ?? null,
      disputeStatus: dispute?.status ?? booking.status ?? 'OPEN',
      disputeReasonCode: dispute?.reasonCode ?? incidentCategory,
      disputeCreatedAtIso: dispute ? toSafeIso(dispute.createdAt) : null,
      resolutionType: dispute?.resolutionType ?? null,
      adminNotes: dispute?.adminNotes ?? null,
      bookingStatus: booking.status ?? null,
      depositHoldStatus: booking.depositHoldStatus ?? null,
      propertyLatitude:
        typeof booking.property.exactLat === 'number'
          ? booking.property.exactLat
          : null,
      propertyLongitude:
        typeof booking.property.exactLng === 'number'
          ? booking.property.exactLng
          : null,
      checkInAtIso: booking.actualCheckInAt ? toSafeIso(booking.actualCheckInAt) : null,
      checkOutAtIso: booking.actualCheckOutAt ? toSafeIso(booking.actualCheckOutAt) : null,
      contractHashSha256: booking.digitalContract?.contractHashSha256 ?? null,
      contractSignedAt: booking.digitalContract?.signedAt
        ? toSafeIso(booking.digitalContract.signedAt)
        : null,
      disputeReasonAr: dispute.description.trim(),
      guestSignatureHash: guestSig,
      hostSignatureHash: hostSig,
      sha256EvidenceSeal: evidenceBundleHash,
      evidenceBundleHash,
      evidenceFileHashes: hydratedFileHashes,
      verificationUrl,
      liveEvidenceKeys: evidenceList,
      liveEvidencePhotos: evidenceList,
    };
  }

  /**
   * البحث عن ملف النزاع وحقيبة محضر الشرطة بواسطة الرقم المرجعي للمحضر (`EG-FORENSIC-...`, `RAHAL-FORENSIC-...`, `disp-...`, أو رقم الحجز).
   */
  async lookupByReferenceNumber(
    refNumber: string,
    actor?: { readonly id: string; readonly role?: string },
  ): Promise<PoliceReportKitDto & { readonly disputeId: string | null; readonly disputeStatus: string }> {
    const cleanRef = String(refNumber || '').trim();
    if (!cleanRef || cleanRef.length < 3) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'INVALID_REFERENCE_NUMBER',
        messageAr: 'يرجى إدخال رقم المحضر المرجعي أو رقم النزاع أو رقم الحجز بشكل صحيح',
        messageEn: 'Reference number or dispute ID is invalid',
        moduleName: 'disputes',
        useCaseName: GetDisputeByBookingUseCase.name,
      });
    }

    const booking = await this.disputeRepository.findBookingByReferenceOrDispute(cleanRef);
    if (!booking) {
      throw new AppDomainException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: 'REFERENCE_NOT_FOUND',
        messageAr: `لم يتم العثور على محضر أو نزاع مسجل بالرقم المرجعي (${cleanRef})`,
        messageEn: `No forensic report or dispute found for reference (${cleanRef})`,
        moduleName: 'disputes',
        useCaseName: GetDisputeByBookingUseCase.name,
      });
    }

    const kit = await this.getPoliceReportKit(booking.id, actor);
    return {
      ...kit,
      disputeId: booking.dispute?.id || null,
      disputeStatus: booking.dispute?.status || booking.status || 'OPEN',
    };
  }

  private maskPersonName(rawName?: string | null): string | null {
    const clean = String(rawName || '').trim();
    if (!clean) return null;
    return clean
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => `${part.slice(0, 1)}***`)
      .join(' ');
  }

  /**
   * التحقق من سلامة وصحة البصمة الرقمية (SHA-256 Hash) أو الرقم المرجعي للمحضر أو العقد.
   */
  async verifyCryptographicHash(hashOrRef: string) {
    const clean = String(hashOrRef || '').trim();
    if (!clean || clean.length < 12) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'INVALID_HASH_OR_REF',
        messageAr: 'يرجى إدخال البصمة الرقمية (SHA-256) أو الرقم المرجعي للمستند (١٢ محرفاً على الأقل)',
        messageEn: 'Hash or reference number must be at least 12 characters',
        moduleName: 'disputes',
        useCaseName: GetDisputeByBookingUseCase.name,
      });
    }
    const result = await this.disputeRepository.verifyDocumentOrEvidenceHash(clean);
    return {
      ...result,
      hostFullNameAr: this.maskPersonName(result.hostFullNameAr),
      guestFullNameAr: this.maskPersonName(result.guestFullNameAr),
    };
  }

  async assertCanAccessEvidenceFile(
    filename: string,
    actor: { readonly id: string; readonly role?: string; readonly adminRoleTier?: string | null; readonly adminPermissions?: string[] },
  ): Promise<void> {
    if (actor?.role === 'SUPER_ADMIN') {
      const perms = resolveEffectiveAdminPermissions(
        actor.adminRoleTier,
        actor.adminPermissions,
      );
      if (perms.includes('manage_disputes')) return;
    }
    if (this.disputeRepository.findDisputeParticipantsByEvidenceFilename) {
      const participants =
        await this.disputeRepository.findDisputeParticipantsByEvidenceFilename(filename);
      if (
        participants &&
        (participants.guestId === actor.id || participants.hostId === actor.id)
      ) {
        return;
      }
    }
    throw AppDomainException.forbidden({
      errorCode: 'EVIDENCE_FILE_ACCESS_FORBIDDEN',
      messageAr: 'غير مصرح لك بالوصول إلى ملف دليل النزاع هذا',
      messageEn: 'Access denied: only dispute parties or dispute admins can access evidence files',
      moduleName: 'disputes',
      useCaseName: GetDisputeByBookingUseCase.name,
    });
  }
}

// --- Merged from update-dispute-police-report.use-case.ts ---
export interface UpdateDisputePoliceReportCommand {
  readonly disputeOrBookingId: string;
  readonly actorId: string;
  readonly actorRole?: string;
  readonly officialPoliceReportNumber?: string;
  readonly officialPoliceStationAr?: string;
  readonly officialPoliceReportDate?: string;
  readonly respondentDefenseAr?: string;
}

@Injectable()
export class UpdateDisputePoliceReportUseCase {
  constructor(
    @Inject(DISPUTE_REPOSITORY_PORT)
    private readonly disputeRepository: IDisputeRepository,
  ) {}

  async execute(cmd: UpdateDisputePoliceReportCommand) {
    const cleanId = String(cmd.disputeOrBookingId || '').trim();
    if (!cleanId) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'DISPUTE_ID_REQUIRED',
        messageAr: 'معرف النزاع أو الحجز مطلوب لربط رقم محضر الشرطة',
        messageEn: 'Dispute or booking ID is required',
        moduleName: 'disputes',
        useCaseName: UpdateDisputePoliceReportUseCase.name,
      });
    }

    const hasPoliceDate =
      cmd.officialPoliceReportDate !== undefined &&
      cmd.officialPoliceReportDate.trim().length > 0;
    const parsedDate = hasPoliceDate
      ? new Date(cmd.officialPoliceReportDate!.trim())
      : undefined;
    const validDate =
      parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : undefined;

    const isAdmin =
      String(cmd.actorRole || '').toUpperCase() === 'SUPER_ADMIN' ||
      String(cmd.actorRole || '').toUpperCase() === 'ADMIN';

    const updated = await this.disputeRepository.updatePoliceReportMetadata({
      disputeOrBookingId: cleanId,
      actorId: cmd.actorId,
      isAdmin,
      officialPoliceReportNumber:
        cmd.officialPoliceReportNumber !== undefined
          ? cmd.officialPoliceReportNumber.trim() || null
          : undefined,
      officialPoliceStationAr:
        cmd.officialPoliceStationAr !== undefined
          ? cmd.officialPoliceStationAr.trim() || null
          : undefined,
      officialPoliceReportDate: validDate,
      respondentDefenseAr:
        cmd.respondentDefenseAr !== undefined
          ? cmd.respondentDefenseAr.trim()
          : undefined,
    });

    return {
      id: updated.id,
      bookingId: updated.bookingId,
      caseRef: (updated as any).caseRef || updated.policeReportNumber,
      officialPoliceReportNumber: (updated as any).officialPoliceReportNumber ?? null,
      officialPoliceStationAr: (updated as any).officialPoliceStationAr ?? null,
      officialPoliceReportDate: (updated as any).officialPoliceReportDate
        ? toSafeIso((updated as any).officialPoliceReportDate)
        : null,
      respondentDefenseAr: (updated as any).respondentDefenseAr ?? null,
      evidenceBundleHash:
        (updated as any).evidenceBundleHash || updated.evidenceSealHash || null,
      updatedAt: toSafeIso(updated.updatedAt),
    };
  }
}

// --- Merged from verification.service.ts ---

// --- Merged from verification.dto.ts ---
// كائنات التحقق من المدخلات (DTOs) لوحدة التحقق التشفيري وبصمات SHA-256 (VerificationMatchType, VerificationEvidenceFileHashItem, VerificationLookupResultDto, VerifyFileResultDto): بتضمن صحة شكل البيانات قبل التنفيذ.
/**
 * @fileoverview كائنات نقل البيانات لمركز التحقق التشفيري وسلامة الأدلة (Verification DTOs).
 */

export type VerificationMatchType =
  | 'CASE_REF'
  | 'CONTRACT'
  | 'EVIDENCE_SEAL'
  | 'RENTER_SIGNATURE'
  | 'OWNER_SIGNATURE'
  | 'POLICE_REPORT'
  | 'DISPUTE'
  | 'EVIDENCE_FILE';

export interface VerificationEvidenceFileHashItem {
  readonly url: string;
  readonly sha256: string;
  readonly fileName?: string;
  readonly uploadedAtIso?: string;
  readonly uploaderRole?: string;
}

export interface VerificationLookupResultDto {
  readonly verified: boolean;
  readonly status: 'AUTHENTIC_VERIFIED' | 'NOT_FOUND';
  readonly verificationStatus: 'VERIFIED_AUTHENTIC' | 'NOT_FOUND';
  readonly matchType: VerificationMatchType | null;
  readonly matchTypeLabelAr: string;
  readonly matchedHash: string | null;
  readonly query: string;
  readonly verifiedAt: string;
  readonly caseRef: string | null;
  readonly contractId: string | null;
  readonly bookingId: string | null;
  readonly disputeId: string | null;
  readonly policeReportNumber: string | null;
  readonly officialPoliceReportNumber: string | null;
  readonly officialPoliceStationAr: string | null;
  readonly officialPoliceReportDateIso: string | null;
  readonly incidentCategory: string | null;
  readonly incidentCategoryLabelAr: string | null;
  readonly propertyTitleAr: string | null;
  readonly governorateAr: string | null;
  readonly hostFullNameAr: string | null;
  readonly guestFullNameAr: string | null;
  readonly contractHashSha256: string | null;
  readonly renterSignatureHash: string | null;
  readonly ownerSignatureHash: string | null;
  readonly evidenceSealHash: string | null;
  readonly evidenceBundleHash: string | null;
  readonly evidenceFileHashes: readonly VerificationEvidenceFileHashItem[];
  readonly depositStatus: string | null;
  readonly disputeStatus: string | null;
  readonly bookingStatus: string | null;
  readonly issuedAtIso: string | null;
  readonly evidencePhotosCount: number;
  readonly isAuthorizedFullView: boolean;
  readonly verificationUrl: string | null;
  readonly navigationPath: string | null;
}

export interface VerifyFileResultDto {
  readonly verified: boolean;
  readonly integrityStatus: 'MATCH_CONFIRMED_UNALTERED' | 'NO_MATCH_OR_MODIFIED';
  readonly verificationStatus: 'AUTHENTIC_MATCH' | 'TAMPERED_OR_UNKNOWN';
  readonly computedSha256: string;
  readonly fileName: string;
  readonly fileSizeBytes: number;
  readonly mimeType: string;
  readonly verifiedAt: string;
  readonly matchSourceAr: string;
  readonly matchedRecord: VerificationLookupResultDto | null;
}

// --- Merged from verification.repository.port.ts ---
export const VERIFICATION_REPOSITORY_PORT = Symbol(
  'VERIFICATION_REPOSITORY_PORT',
);

export interface VerificationRawMatch {
  readonly matchType: VerificationMatchType;
  readonly matchedHash: string;
  readonly caseRef: string | null;
  readonly contractId: string | null;
  readonly bookingId: string;
  readonly disputeId: string | null;
  readonly policeReportNumber: string;
  readonly officialPoliceReportNumber: string | null;
  readonly officialPoliceStationAr: string | null;
  readonly officialPoliceReportDateIso: string | null;
  readonly incidentCategory: string | null;
  readonly incidentCategoryLabelAr?: string | null;
  readonly propertyTitleAr: string;
  readonly governorateAr: string | null;
  readonly hostId: string;
  readonly hostFullNameAr: string;
  readonly guestId: string;
  readonly guestFullNameAr: string;
  readonly contractHashSha256: string | null;
  readonly renterSignatureHash: string | null;
  readonly ownerSignatureHash: string | null;
  readonly evidenceSealHash: string;
  readonly evidenceBundleHash: string;
  readonly evidenceFileHashes: readonly VerificationEvidenceFileHashItem[];
  readonly verificationUrl?: string | null;
  readonly depositStatus: string | null;
  readonly disputeStatus: string | null;
  readonly bookingStatus: string | null;
  readonly issuedAtIso: string;
  readonly evidencePhotosCount: number;
}

export interface IVerificationRepository {
  findByHashOrReference(query: string): Promise<VerificationRawMatch | null>;
  findByFileSha256(
    fileSha256Hex: string,
    fileBuffer?: Buffer,
  ): Promise<{
    match: VerificationRawMatch | null;
    matchSourceAr: string;
  }>;
}

// --- Merged from lookup-cryptographic-hash.use-case.ts ---
export interface VerificationActorContext {
  readonly id?: string;
  readonly role?: string;
  readonly adminRoleTier?: string | null;
}

const MATCH_TYPE_LABELS_AR: Record<VerificationMatchType, string> = {
  CASE_REF: 'الرقم المرجعي الرسمي لملف الواقعة والنزاع (Official Case Reference)',
  CONTRACT: 'عقد إيجار إلكتروني موحد (SHA-256 Contract Hash)',
  EVIDENCE_SEAL: 'ختم حزمة الأدلة الجنائية (SHA-256 Evidence Bundle Hash)',
  RENTER_SIGNATURE: 'توقيع المستأجر التشفيري (Renter Acceptance Hash)',
  OWNER_SIGNATURE: 'توقيع المالك التشفيري (Owner Acceptance Hash)',
  POLICE_REPORT: 'رقم محضر الشرطة الرسمي / المرجع الجنائي (Police Report Reference)',
  DISPUTE: 'ملف نزاع تحكيمي مسجل (Dispute Record)',
  EVIDENCE_FILE: 'ملف دليل أو وثيقة أصلية موثقة (Original Evidence File)',
};

@Injectable()
export class LookupCryptographicHashUseCase {
  constructor(
    @Inject(VERIFICATION_REPOSITORY_PORT)
    private readonly verificationRepository: IVerificationRepository,
  ) {}

  private isAdminActor(actor?: VerificationActorContext): boolean {
    if (!actor) return false;
    const roleUpper = String(actor.role || '').toUpperCase();
    if (roleUpper !== 'SUPER_ADMIN' && roleUpper !== 'ADMIN') return false;
    const tier = String(actor.adminRoleTier || 'super_admin').toLowerCase();
    return (
      tier === 'super_admin' ||
      tier === 'trust_safety_admin' ||
      tier === 'finance_admin'
    );
  }

  private maskName(raw?: string | null): string | null {
    const clean = String(raw || '').trim();
    if (!clean) return null;
    return clean
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => `${part.slice(0, 1)}***`)
      .join(' ');
  }

  formatMatch(
    raw: VerificationRawMatch,
    query: string,
    actor?: VerificationActorContext,
  ): VerificationLookupResultDto {
    const isAdmin = this.isAdminActor(actor);
    const isParty = Boolean(
      actor?.id && (actor.id === raw.hostId || actor.id === raw.guestId),
    );
    const isAuthorizedFullView = isAdmin || isParty;

    const navigationPath = isAdmin
      ? raw.disputeId
        ? `/admin/disputes/${encodeURIComponent(raw.disputeId)}`
        : `/bookings/${encodeURIComponent(raw.bookingId)}/active`
      : isParty
        ? `/bookings/${encodeURIComponent(raw.bookingId)}/active`
        : null;

    const caseRef = raw.caseRef || raw.policeReportNumber || null;
    const bundleHash = raw.evidenceBundleHash || raw.evidenceSealHash || null;
    const verificationUrl =
      caseRef && bundleHash
        ? buildVerificationQrUrl({ caseRef, bundleHash })
        : null;

    return {
      verified: true,
      status: 'AUTHENTIC_VERIFIED',
      verificationStatus: 'VERIFIED_AUTHENTIC',
      matchType: raw.matchType,
      matchTypeLabelAr: MATCH_TYPE_LABELS_AR[raw.matchType],
      matchedHash: raw.matchedHash,
      query,
      verifiedAt: new Date().toISOString(),
      caseRef: isAuthorizedFullView ? caseRef : null,
      contractId: isAuthorizedFullView ? raw.contractId : null,
      bookingId: isAuthorizedFullView ? raw.bookingId : null,
      disputeId: isAuthorizedFullView ? raw.disputeId : null,
      policeReportNumber: isAuthorizedFullView ? raw.policeReportNumber : null,
      officialPoliceReportNumber: isAuthorizedFullView
        ? raw.officialPoliceReportNumber
        : null,
      officialPoliceStationAr: isAuthorizedFullView
        ? raw.officialPoliceStationAr
        : null,
      officialPoliceReportDateIso: isAuthorizedFullView
        ? raw.officialPoliceReportDateIso
        : null,
      incidentCategory: isAuthorizedFullView ? raw.incidentCategory : null,
      incidentCategoryLabelAr:
        isAuthorizedFullView && raw.incidentCategory
          ? getIncidentCategoryLabelAr(raw.incidentCategory)
          : null,
      propertyTitleAr: isAuthorizedFullView ? raw.propertyTitleAr : 'وحدة موثقة عبر رحال',
      governorateAr: raw.governorateAr,
      hostFullNameAr: isAuthorizedFullView
        ? raw.hostFullNameAr
        : this.maskName(raw.hostFullNameAr),
      guestFullNameAr: isAuthorizedFullView
        ? raw.guestFullNameAr
        : this.maskName(raw.guestFullNameAr),
      contractHashSha256: isAuthorizedFullView ? raw.contractHashSha256 : null,
      renterSignatureHash: isAuthorizedFullView ? raw.renterSignatureHash : null,
      ownerSignatureHash: isAuthorizedFullView ? raw.ownerSignatureHash : null,
      evidenceSealHash: isAuthorizedFullView ? raw.evidenceSealHash : null,
      evidenceBundleHash: isAuthorizedFullView ? bundleHash : null,
      evidenceFileHashes: isAuthorizedFullView
        ? raw.evidenceFileHashes
        : (raw.evidenceFileHashes || []).map((f) => ({ ...f, url: '' })),
      depositStatus: isAuthorizedFullView ? raw.depositStatus : null,
      disputeStatus: isAuthorizedFullView ? raw.disputeStatus : null,
      bookingStatus: isAuthorizedFullView ? raw.bookingStatus : null,
      issuedAtIso: raw.issuedAtIso,
      evidencePhotosCount: raw.evidencePhotosCount,
      isAuthorizedFullView,
      verificationUrl,
      navigationPath,
    };
  }

  async execute(
    hashQuery: string,
    actor?: VerificationActorContext,
  ): Promise<VerificationLookupResultDto> {
    const clean = String(hashQuery || '').trim();
    if (!clean || clean.length < 12) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'INVALID_VERIFICATION_HASH',
        messageAr:
          'يرجى إدخال بصمة تشفيرية (SHA-256) أو رقم محضر شرطة أو رقم عقد صالح (١٢ محرفاً على الأقل)',
        messageEn: 'Verification hash or reference must be at least 12 characters',
        moduleName: 'verification',
        useCaseName: LookupCryptographicHashUseCase.name,
      });
    }

    const match = await this.verificationRepository.findByHashOrReference(clean);
    if (!match) {
      return {
        verified: false,
        status: 'NOT_FOUND',
        verificationStatus: 'NOT_FOUND',
        matchType: null,
        matchTypeLabelAr: 'لم يتم العثور على سجل مطابق في قاعدة البيانات',
        matchedHash: null,
        query: clean,
        verifiedAt: new Date().toISOString(),
        caseRef: null,
        contractId: null,
        bookingId: null,
        disputeId: null,
        policeReportNumber: null,
        officialPoliceReportNumber: null,
        officialPoliceStationAr: null,
        officialPoliceReportDateIso: null,
        incidentCategory: null,
        incidentCategoryLabelAr: null,
        propertyTitleAr: null,
        governorateAr: null,
        hostFullNameAr: null,
        guestFullNameAr: null,
        contractHashSha256: null,
        renterSignatureHash: null,
        ownerSignatureHash: null,
        evidenceSealHash: null,
        evidenceBundleHash: null,
        evidenceFileHashes: [],
        depositStatus: null,
        disputeStatus: null,
        bookingStatus: null,
        issuedAtIso: null,
        evidencePhotosCount: 0,
        isAuthorizedFullView: this.isAdminActor(actor),
        verificationUrl: null,
        navigationPath: null,
      };
    }

    return this.formatMatch(match, clean, actor);
  }
}

// --- Merged from verify-uploaded-file-integrity.use-case.ts ---
@Injectable()
export class VerifyUploadedFileIntegrityUseCase {
  constructor(
    @Inject(VERIFICATION_REPOSITORY_PORT)
    private readonly verificationRepository: IVerificationRepository,
    private readonly lookupUseCase: LookupCryptographicHashUseCase,
  ) {}

  async execute(
    file: {
      readonly buffer: Buffer;
      readonly originalname: string;
      readonly mimetype: string;
      readonly size: number;
    },
    actor?: VerificationActorContext,
  ): Promise<VerifyFileResultDto> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'VERIFICATION_FILE_REQUIRED',
        messageAr: 'يرجى اختيار ملف دليل أو مستند PDF للتحقق من سلامته التشفيرية',
        messageEn: 'Uploaded file is required for integrity verification',
        moduleName: 'verification',
        useCaseName: VerifyUploadedFileIntegrityUseCase.name,
      });
    }

    const computedSha256 = crypto
      .createHash('sha256')
      .update(file.buffer)
      .digest('hex');

    const { match, matchSourceAr } =
      await this.verificationRepository.findByFileSha256(
        computedSha256,
        file.buffer,
      );

    if (!match) {
      return {
        verified: false,
        integrityStatus: 'NO_MATCH_OR_MODIFIED',
        verificationStatus: 'TAMPERED_OR_UNKNOWN',
        computedSha256,
        fileName: file.originalname || 'uploaded-file',
        fileSizeBytes: file.size || file.buffer.length,
        mimeType: file.mimetype || 'application/octet-stream',
        verifiedAt: new Date().toISOString(),
        matchSourceAr:
          'لم تتطابق البصمة الرقمية للملف مع أي دليل محفوظ أو عقد مسجل — قد يكون الملف معدّلاً أو غير صادر عن المنصة',
        matchedRecord: null,
      };
    }

    return {
      verified: true,
      integrityStatus: 'MATCH_CONFIRMED_UNALTERED',
      verificationStatus: 'AUTHENTIC_MATCH',
      computedSha256,
      fileName: file.originalname || 'uploaded-file',
      fileSizeBytes: file.size || file.buffer.length,
      mimeType: file.mimetype || 'application/octet-stream',
      verifiedAt: new Date().toISOString(),
      matchSourceAr,
      matchedRecord: this.lookupUseCase.formatMatch(
        match,
        computedSha256,
        actor,
      ),
    };
  }
}

// --- Merged from approve-payout-request.use-case.ts ---
/**
 * حالة استخدام حوكمة العمليات المالية للمنصة
 */
@Injectable()
export class ApprovePayoutRequestUseCase {
  constructor(
    @Inject(ADMIN_REPOSITORY_PORT)
    private readonly adminRepository: IAdminRepository,
  ) {}

  /**
   * استرجاع سجلات دفتر الأستاذ المالي وطلبات السحب المعلقة
   * @returns كائن يحتوي على مصفوفة قيود الدفتر ومصفوفة طلبات السحب بتنسيق آمن
   */
  async getFinancialLedger() {
    const {
      ledgerEntries,
      payoutRequests,
      depositRequests = [],
      bookingEscrowSummaries,
    } = await this.adminRepository.getFinancialLedgerAndPayouts();

    return {
      escrowSummaries: Array.isArray(bookingEscrowSummaries)
        ? bookingEscrowSummaries
        : [],
      ledgerEntries: ledgerEntries.map((e: any) => ({
        id: e.id,
        bookingId: e.bookingId,
        userId: e.userId,
        userName: e.user?.fullName || e.guestName || 'مستخدم',
        type: e.type,
        direction: e.direction,
        amountEgp: Number(e.amountEgp),
        balanceAfterEgp: Number(e.balanceAfterEgp),
        descriptionAr: e.descriptionAr,
        propertyTitle: e.propertyTitle || e.descriptionAr || 'قيد ضمان مالي',
        hostId: e.hostId || '',
        hostName: e.hostName || 'المالك الموثق',
        guestId: e.guestId || e.userId,
        guestName: e.guestName || e.user?.fullName || 'المستأجر الموثق',
        netRentEgp: Number(e.netRentEgp ?? e.amountEgp ?? 0),
        securityDepositEgp: Number(e.securityDepositEgp ?? 0),
        platformFeeEgp: Number(e.platformFeeEgp ?? 0),
        grossRentEgp: Number(e.grossRentEgp ?? e.amountEgp ?? 0),
        totalEscrowHoldEgp: Number(e.totalEscrowHoldEgp ?? e.balanceAfterEgp ?? 0),
        bookingStatus: e.bookingStatus || e.type,
        depositStatus: e.depositStatus || e.direction,
        rentEscrowStatus: e.rentEscrowStatus || '',
        paymentMethod: e.paymentMethod || 'INSTAPAY',
        createdAt: toSafeIso(e.createdAt),
      })),
      payoutRequests: payoutRequests.map((p: any) => ({
        id: p.id,
        hostId: p.hostId,
        hostName: p.host?.fullName || 'مستخدم',
        hostPhone: p.host?.phoneNumber || null,
        hostEmail: p.host?.email || null,
        amountEgp: Number(p.amountEgp),
        method: p.method,
        accountIdentifier: p.accountIdentifier,
        status: p.status,
        adminNotes: p.adminNotes,
        transactionRef: p.transactionRef || null,
        processedByName: p.processedBy?.fullName || null,
        processedAt: toSafeIsoOrNull(p.processedAt),
        createdAt: toSafeIso(p.createdAt),
      })),
      depositRequests: depositRequests.map((d: any) => ({
        id: d.id,
        userId: d.userId,
        userName: d.user?.fullName || 'مستخدم',
        userPhone: d.user?.phoneNumber || null,
        userEmail: d.user?.email || null,
        userRole: d.user?.role || 'GUEST',
        amountEgp: Number(d.amountEgp),
        method: d.method,
        senderIdentifier: d.senderIdentifier,
        receiptUrl: d.receiptUrl || null,
        status: d.status,
        adminNotes: d.adminNotes || null,
        transactionRef: d.transactionRef || null,
        processedByName: d.processedBy?.fullName || null,
        processedAt: toSafeIsoOrNull(d.processedAt),
        createdAt: toSafeIso(d.createdAt),
      })),
    };
  }

  /**
   * استرجاع قائمة طلبات الإيداع وشحن المحافظ
   */
  async listDeposits() {
    const deposits = await this.adminRepository.listDepositRequests();
    return deposits.map((d: any) => ({
      id: d.id,
      userId: d.userId,
      userName: d.user?.fullName || 'مستخدم',
      userPhone: d.user?.phoneNumber || null,
      userEmail: d.user?.email || null,
      userRole: d.user?.role || 'GUEST',
      amountEgp: Number(d.amountEgp),
      method: d.method,
      senderIdentifier: d.senderIdentifier,
      receiptUrl: d.receiptUrl || null,
      status: d.status,
      adminNotes: d.adminNotes || null,
      transactionRef: d.transactionRef || null,
      processedByName: d.processedBy?.fullName || null,
      processedAt: toSafeIsoOrNull(d.processedAt),
      createdAt: toSafeIso(d.createdAt),
    }));
  }

  /**
   * اتخاذ قرار بشأن طلب إيداع (قبول وإضافة الرصيد أو رفض)
   */
  async decideDeposit(params: {
    actorId: string;
    depositId: string;
    decision: 'APPROVE' | 'REJECT';
    adminNotes?: string;
    transactionRef?: string;
  }) {
    if (!params.depositId?.trim() || !params.actorId?.trim()) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_DEPOSIT_PARAMETERS',
        messageAr: 'معرف طلب الإيداع ومعرف المشرف مطلوبان لإتمام هذا القرار',
        messageEn: 'Deposit ID and actor ID are required to decide deposit',
        moduleName: 'admin',
        useCaseName: ApprovePayoutRequestUseCase.name,
      });
    }

    if (params.decision !== 'APPROVE' && params.decision !== 'REJECT') {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_DEPOSIT_DECISION',
        messageAr: 'قرار الإيداع يجب أن يكون إما APPROVE أو REJECT',
        messageEn: 'Deposit decision must be either APPROVE or REJECT',
        moduleName: 'admin',
        useCaseName: ApprovePayoutRequestUseCase.name,
      });
    }

    const updated = await this.adminRepository.decideDepositRequest(params);
    return {
      id: updated.id,
      userId: updated.userId,
      userName: updated.user?.fullName || 'مستخدم',
      amountEgp: Number(updated.amountEgp),
      method: updated.method,
      senderIdentifier: updated.senderIdentifier,
      status: updated.status,
      adminNotes: updated.adminNotes,
      transactionRef: updated.transactionRef,
      processedByName: updated.processedBy?.fullName || null,
      processedAt: toSafeIsoOrNull(updated.processedAt),
    };
  }

  /**
   * اتخاذ قرار بشأن طلب سحب مستحقات مضيف (موافقة أو رفض)
   * @param params كائن يتضمن معرف المشرف، ومعرف الطلب، والقرار، ورقم الحوالة، وملاحظات المشرف
   */
  async decidePayout(params: {
    actorId: string;
    payoutId: string;
    decision: 'APPROVE' | 'REJECT';
    adminNotes?: string;
    transactionRef?: string;
    receiptUrl?: string;
  }) {
    if (!params.payoutId?.trim() || !params.actorId?.trim()) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_PAYOUT_PARAMETERS',
        messageAr: 'معرف طلب السحب ومعرف المشرف مطلوبان لإتمام هذا القرار',
        messageEn: 'Payout ID and actor ID are required to decide payout',
        moduleName: 'admin',
        useCaseName: ApprovePayoutRequestUseCase.name,
      });
    }

    if (params.decision !== 'APPROVE' && params.decision !== 'REJECT') {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_PAYOUT_DECISION',
        messageAr: 'قرار السحب يجب أن يكون إما APPROVE أو REJECT',
        messageEn: 'Payout decision must be either APPROVE or REJECT',
        moduleName: 'admin',
        useCaseName: ApprovePayoutRequestUseCase.name,
      });
    }

    try {
      const updated = await this.adminRepository.decidePayoutRequest(params);
      return {
        id: updated.id,
        hostId: updated.hostId,
        amountEgp: Number(updated.amountEgp),
        method: updated.method,
        status: updated.status,
        adminNotes: updated.adminNotes,
        transactionRef: updated.transactionRef,
        receiptUrl: updated.receiptUrl,
        processedAt: toSafeIsoOrNull(updated.processedAt),
      };
    } catch (error: any) {
      if (error instanceof AppDomainException) {
        throw error;
      }
      if (error?.code === 'P2025') {
        throw AppDomainException.notFound({
          errorCode: 'ADMIN_PAYOUT_NOT_FOUND',
          messageAr: 'طلب السحب المالي غير موجود في قاعدة البيانات',
          messageEn: 'PayoutRequest record was not found',
          moduleName: 'admin',
          useCaseName: ApprovePayoutRequestUseCase.name,
        });
      }
      throw error;
    }
  }

  /**
   * استرجاع كافة مطالبات التأمين المالي مع تفاصيل الحجز والأطراف ومرفقات الأدلة
   */
  async listDepositClaims() {
    const claims = await this.adminRepository.listDepositClaims();
    return claims.map((c) => ({
      id: c.id,
      bookingId: c.bookingId,
      propertyId: c.booking?.property?.id,
      propertyTitle: c.booking?.property?.title || 'وحدة سكنية',
      hostId: c.hostId,
      hostName: c.host?.fullName || 'المضيف',
      guestId: c.guestId,
      guestName: c.guest?.fullName || 'الضيف',
      claimedAmountEgp: Number(c.claimedAmountEgp),
      resolvedAmountEgp: c.resolvedAmountEgp !== null ? Number(c.resolvedAmountEgp) : null,
      securityDepositEgp: Number(c.booking?.securityDeposit || 0),
      description: c.description,
      evidencePhotos: Array.isArray(c.evidencePhotos) ? c.evidencePhotos : [],
      status: c.status,
      adminNotes: c.adminNotes,
      resolvedAt: toSafeIsoOrNull(c.resolvedAt),
      createdAt: toSafeIso(c.createdAt),
    }));
  }

  /**
   * تسوية مطالبة تأمين مالي وتحديد المبلغ المستحق للمضيف أو المسترد للنزيل
   * @param params كائن يتضمن معرف المشرف، ومعرف المطالبة، والقرار، والمبلغ المسوى
   */
  async resolveDepositClaim(params: {
    actorId: string;
    claimId: string;
    decision: 'APPROVED_HOST_AWARD' | 'PARTIAL_SETTLEMENT' | 'REJECTED_REFUND_GUEST';
    resolvedAmountEgp?: number;
    adminNotes?: string;
  }) {
    const updated = await this.adminRepository.resolveDepositClaim(params);
    return {
      id: updated.id,
      bookingId: updated.bookingId,
      status: updated.status,
      claimedAmountEgp: Number(updated.claimedAmountEgp),
      resolvedAmountEgp: updated.resolvedAmountEgp !== null ? Number(updated.resolvedAmountEgp) : null,
      adminNotes: updated.adminNotes,
      resolvedAt: toSafeIsoOrNull(updated.resolvedAt),
    };
  }

  /**
   * استرجاع الاستفسارات والرسائل التي تم رصد مخالفات بها تلقائياً بواسطة المرشحات الأمنية
   */
  async listFlaggedInquiries() {
    const rows = await this.adminRepository.listFlaggedInquiries();
    const uniqueSenderIds = Array.from(
      new Set(rows.map((r) => r.senderId).filter(Boolean)),
    );
    const riskMap = await this.adminRepository.computeBatchUserRiskSummaries(
      uniqueSenderIds,
    );

    return rows.map((r) => {
      const originalText = String(r.messageText || '');
      const inspection = inspectInquiryChatMessage(originalText);
      const maskedText = maskInquiryChatMessage(originalText);
      const maskedContent =
        maskedText === originalText
          ? `[رسالة محجوبة] ${originalText.slice(0, 24)}...`
          : maskedText;
      const violations =
        inspection.violations.length > 0
          ? inspection.violations
          : [r.flaggedReason || 'محاولة مشاركة بيانات تواصل خارجية'];

      return {
        id: r.id,
        propertyId: r.propertyId,
        propertyTitle: r.property?.title || 'وحدة سكنية',
        propertyTitleAr: r.property?.title || 'وحدة سكنية',
        propertyIsActive: r.property?.isActive ?? true,
        propertyModerationStatus: r.property?.moderationStatus || 'APPROVED',
        senderId: r.senderId,
        senderName: r.sender?.fullName || 'مستخدم',
        senderNameAr: r.sender?.fullName || 'مستخدم',
        senderRole: String(r.sender?.role || 'GUEST').toLowerCase(),
        senderIsActive: r.sender?.isActive ?? true,
        senderAccountStatus:
          (r.sender as any)?.accountStatus ||
          (r.sender?.isActive === false ? 'SUSPENDED' : 'ACTIVE'),
        senderRiskSummary: riskMap.get(r.senderId) || null,
        receiverId: r.receiverId,
        receiverName: r.receiver?.fullName || 'مستخدم',
        messageText: originalText,
        maskedContent,
        sanitizedText: maskedContent,
        source: (r as any).source || 'INQUIRY_CHAT',
        reviewStatus: (r as any).reviewStatus || 'OPEN',
        reviewedById: (r as any).reviewedById || null,
        reviewedAt: toSafeIsoOrNull((r as any).reviewedAt),
        adminAction: (r as any).adminAction || null,
        adminNotes: (r as any).adminNotes || null,
        redactedCount: violations.length,
        violations,
        flaggedReason: r.flaggedReason,
        createdAt: toSafeIso(r.createdAt),
      };
    });
  }

  /**
   * اتخاذ إجراء إداري تجاه رسالة شات أو تعليق محجوب (مراجعة / تحذير / تعليق حساب أو إعلان / تجاهل)
   */
  async takeFlaggedInquiryAction(params: {
    actorId: string;
    actorPerms: string[];
    isRootSuperAdmin: boolean;
    inquiryId: string;
    action:
      | 'REVIEWED'
      | 'DISMISSED'
      | 'WARN_USER'
      | 'SUSPEND_USER'
      | 'SUSPEND_LISTING';
    notes?: string;
  }) {
    if (
      params.action === 'SUSPEND_USER' &&
      !params.isRootSuperAdmin &&
      !params.actorPerms.includes('manage_users')
    ) {
      throw new AppDomainException({
        statusCode: HttpStatus.FORBIDDEN,
        errorCode: 'ADMIN_PERMISSION_REQUIRED_MANAGE_USERS',
        messageAr:
          'تعليق حساب المستخدم يتطلب صلاحية إدارة المستخدمين (manage_users)',
        messageEn:
          'Access denied: manage_users permission is required to suspend user',
        moduleName: 'admin',
        useCaseName: ApprovePayoutRequestUseCase.name,
      });
    }
    if (
      params.action === 'SUSPEND_LISTING' &&
      !params.isRootSuperAdmin &&
      !params.actorPerms.includes('manage_properties')
    ) {
      throw new AppDomainException({
        statusCode: HttpStatus.FORBIDDEN,
        errorCode: 'ADMIN_PERMISSION_REQUIRED_MANAGE_PROPERTIES',
        messageAr:
          'تعليق الوحدة السكنية يتطلب صلاحية إدارة العقارات (manage_properties)',
        messageEn:
          'Access denied: manage_properties permission is required to suspend listing',
        moduleName: 'admin',
        useCaseName: ApprovePayoutRequestUseCase.name,
      });
    }
    return this.adminRepository.takeFlaggedInquiryAction({
      actorId: params.actorId,
      inquiryId: params.inquiryId,
      action: params.action,
      notes: params.notes,
    });
  }

  /**
   * استرجاع سياق المحادثة الكامل للإدارة لاتخاذ قرار دقيق بشأن البلاغ
   */
  async getInquiryThreadContext(
    propertyId: string,
    senderId: string,
    receiverId?: string,
  ) {
    const rows = await this.adminRepository.listInquiryThread(
      propertyId,
      senderId,
      receiverId,
    );
    const senderRiskSummary = senderId
      ? await this.adminRepository.computeUserRiskSummary(senderId)
      : null;

    return {
      propertyId,
      propertyTitle: rows[0]?.property?.title || 'وحدة سكنية',
      senderId,
      receiverId: receiverId || null,
      senderRiskSummary,
      messages: rows.map((m) => {
        const originalText = String(m.messageText || '');
        const inspection = inspectInquiryChatMessage(originalText);
        const maskedText = maskInquiryChatMessage(originalText);
        return {
          id: m.id,
          senderId: m.senderId,
          senderName: m.sender?.fullName || 'مستخدم',
          senderRole: String(m.sender?.role || 'GUEST').toLowerCase(),
          receiverId: m.receiverId,
          receiverName: m.receiver?.fullName || 'مستخدم',
          isFlagged: Boolean(m.isFlagged),
          flaggedReason: m.flaggedReason || null,
          source: (m as any).source || 'INQUIRY_CHAT',
          reviewStatus: (m as any).reviewStatus || null,
          violations: inspection.violations,
          originalText,
          sanitizedText: m.isFlagged
            ? maskedText === originalText
              ? `[رسالة محجوبة] ${originalText.slice(0, 24)}...`
              : maskedText
            : originalText,
          createdAt: toSafeIso(m.createdAt),
        };
      }),
    };
  }

  /**
   * استرجاع سجلات التدقيق التاريخية لجميع إجراءات المشرفين والمديرين
   */
  async listAuditLogs() {
    const rows = await this.adminRepository.listAuditLogs();
    return rows.map((a) => ({
      id: a.id,
      actorId: a.actorId,
      actorName: a.actor?.fullName || 'النظام الآلي',
      action: a.action,
      moduleName: a.moduleName,
      targetId: a.targetId,
      metadataJson: a.metadataJson,
      createdAt: toSafeIso(a.createdAt),
    }));
  }
}

// --- Merged from resolve-dispute.use-case.ts ---
/**
 * حالة استخدام الفصل والتحكيم في نزاعات الحجوزات
 */
@Injectable()
export class ResolveDisputeUseCase {
  constructor(
    @Inject(ADMIN_REPOSITORY_PORT)
    private readonly adminRepository: IAdminRepository,
  ) {}

  private serializeDisputeRow(d: any) {
    const booking = d.booking || null;
    const property = booking?.property || null;
    const host = property?.host || d.host || null;
    const guest = booking?.guest || d.guest || null;
    const initiator = d.initiator || null;
    const contract = booking?.digitalContract || booking?.contract || null;
    const evidenceList: string[] = Array.isArray(d.evidenceImageUrls)
      ? d.evidenceImageUrls
      : Array.isArray(d.evidencePhotos)
        ? d.evidencePhotos
        : [];
    const caseRef =
      (d.caseRef && String(d.caseRef).trim()) ||
      computeDisputeCaseRef(d.bookingId || d.id || '', d.createdAt);
    const incidentCategory = normalizeIncidentCategory(
      d.incidentCategory || d.reasonCode,
    );
    const officialPoliceReportNumber = d.officialPoliceReportNumber
      ? String(d.officialPoliceReportNumber).trim()
      : null;
    const fileHashes = Array.isArray(d.evidenceFileHashes)
      ? (d.evidenceFileHashes as any[])
          .map((x) => (typeof x === 'string' ? x : x?.sha256))
          .filter(Boolean)
      : [];
    const computedBundle = computeCanonicalEvidenceBundleHash({
      caseRef,
      bookingId: String(d.bookingId || ''),
      disputeId: String(d.id || ''),
      incidentCategory,
      description: String(d.description || ''),
      evidenceFileHashes: fileHashes,
      officialPoliceReportNumber,
    });
    const policeReportNumber =
      officialPoliceReportNumber ||
      (d.policeReportNumber && String(d.policeReportNumber).trim()) ||
      caseRef;
    const evidenceBundleHash =
      (d.evidenceBundleHash && String(d.evidenceBundleHash).trim()) ||
      (d.evidenceSealHash && String(d.evidenceSealHash).trim()) ||
      computedBundle;

    return {
      id: d.id,
      bookingId: d.bookingId,
      recordKind: d.recordKind || 'DISPUTE',
      caseRef,
      incidentCategory,
      incidentCategoryLabelAr: getIncidentCategoryLabelAr(incidentCategory),
      policeReportNumber,
      officialPoliceReportNumber,
      officialPoliceStationAr: d.officialPoliceStationAr || null,
      officialPoliceReportDate: d.officialPoliceReportDate
        ? d.officialPoliceReportDate instanceof Date
          ? d.officialPoliceReportDate.toISOString()
          : String(d.officialPoliceReportDate)
        : null,
      respondentDefenseAr: d.respondentDefenseAr || null,
      itemizedClaims: Array.isArray(d.itemizedClaimsJson)
        ? d.itemizedClaimsJson
        : [],
      contractId: contract?.id || null,
      contractHashSha256: contract?.contractHashSha256 || null,
      renterSignatureHash: contract?.guestSignatureHash || null,
      ownerSignatureHash: contract?.hostSignatureHash || null,
      evidenceSealHash: evidenceBundleHash,
      evidenceBundleHash,
      initiatorId: d.initiatorId || host?.id || '',
      initiatorName: initiator?.fullName || host?.fullName || 'مستخدم رحال',
      initiatorPhone: initiator?.phoneNumber || host?.phoneNumber || null,
      reasonCode: d.reasonCode || 'DAMAGE_CLAIM',
      description: d.description || 'مطالبة تعويض عن تلفيات أثناء الإقامة',
      claimedAmount: Number(d.claimedAmount ?? d.claimedAmountEgp ?? 0),
      evidenceImageUrls: Array.isArray(d.evidenceImageUrls)
        ? d.evidenceImageUrls
        : Array.isArray(d.evidencePhotos)
          ? d.evidencePhotos
          : [],
      status: d.status,
      resolutionType: d.resolutionType || d.decision || null,
      adminNotes: d.adminNotes || null,
      hostAwardAmountEgp:
        d.hostAwardAmountEgp !== undefined ? Number(d.hostAwardAmountEgp) : undefined,
      guestRefundAmountEgp:
        d.guestRefundAmountEgp !== undefined ? Number(d.guestRefundAmountEgp) : undefined,
      propertyId: booking?.propertyId || property?.id || '',
      propertyTitle: property?.title || 'وحدة سكنية موثقة',
      safeZoneName: property?.safeZoneName || property?.governorate || 'القاهرة',
      hostId: property?.hostId || host?.id || '',
      hostName: host?.fullName || 'المالك الموثق',
      hostPhone: host?.phoneNumber || null,
      hostTrustScore: host?.trustScore !== undefined ? Number(host.trustScore) : null,
      guestId: booking?.guestId || guest?.id || '',
      guestName: guest?.fullName || 'المستأجر الموثق',
      guestPhone: guest?.phoneNumber || null,
      guestTrustScore: guest?.trustScore !== undefined ? Number(guest.trustScore) : null,
      checkInDate: booking?.checkInDate
        ? String(booking.checkInDate).slice(0, 10)
        : null,
      checkOutDate: booking?.checkOutDate
        ? String(booking.checkOutDate).slice(0, 10)
        : null,
      grossRentEgp: Number(booking?.grossRent ?? 0),
      netHostRentEgp: Number(booking?.netHostRent ?? 0),
      platformFeeEgp: Number(booking?.platformFee ?? 0),
      securityDepositEgp: Number(booking?.securityDeposit ?? d.claimedAmount ?? d.claimedAmountEgp ?? 0),
      bookingStatus: booking?.status || 'DISPUTED',
      resolvedAt:
        d.resolvedAt instanceof Date
          ? d.resolvedAt.toISOString()
          : d.resolvedAt
            ? String(d.resolvedAt)
            : null,
      createdAt:
        d.createdAt instanceof Date
          ? d.createdAt.toISOString()
          : String(d.createdAt || new Date().toISOString()),
    };
  }

  /**
   * استرجاع قائمة بجميع النزاعات مع دعم البحث ببصمات SHA-256 ورقم المحضر والأطراف
   */
  async listDisputes(search?: string) {
    const rows = await this.adminRepository.listDisputes();
    const serialized = rows.map((d) => this.serializeDisputeRow(d));
    const q = String(search || '').trim();
    if (!q) return serialized;
    const qLower = q.toLowerCase();
    return serialized.filter((item) => {
      const hashCandidates = [
        item.id,
        item.bookingId,
        item.contractId,
        item.policeReportNumber,
        item.contractHashSha256,
        item.renterSignatureHash,
        item.ownerSignatureHash,
        item.evidenceSealHash,
      ]
        .filter(Boolean)
        .map((v) => String(v).toLowerCase());

      if (hashCandidates.some((c) => c.includes(qLower))) {
        return true;
      }

      return matchesSmartQuery(
        buildNormalizedHaystack(
          item.propertyTitle,
          item.hostName,
          item.hostPhone,
          item.guestName,
          item.guestPhone,
          item.initiatorName,
          item.description,
          item.reasonCode,
          item.status,
          item.policeReportNumber,
        ),
        q,
        true,
      );
    });
  }

  /**
   * استرجاع قائمة العقود الرقمية مع دعم البحث ببصمات SHA-256 والتوقيعات وأرقام المحاضر
   */
  async listContracts(search?: string) {
    const rows = this.adminRepository.listContracts
      ? await this.adminRepository.listContracts()
      : [];
    const serialized = rows.map((c: any) => {
      const booking = c.booking || null;
      const property = booking?.property || null;
      const host = property?.host || null;
      const guest = booking?.guest || null;
      const dispute = booking?.dispute || null;
      const contractVersion = c.contractVersion || null;
      const legalSnapshot = (c.legalTermsSnapshot ??
        booking?.legalTermsSnapshot ??
        {}) as Record<string, any>;
      const rawClauses = Array.isArray(legalSnapshot.clauses)
        ? legalSnapshot.clauses
        : Array.isArray(contractVersion?.content)
          ? contractVersion.content
          : DEFAULT_LEGAL_CONTRACT_CLAUSES;
      const clauses = rawClauses.map((clause: any, idx: number) => ({
        clauseNumber: Number(clause?.clauseNumber ?? clause?.number ?? idx + 1),
        titleAr: String(clause?.titleAr ?? clause?.title ?? `البند ${idx + 1}`),
        bodyAr: String(clause?.bodyAr ?? clause?.textAr ?? clause?.body ?? String(clause || '')),
      }));
      const ownerRules: string[] = Array.isArray(c.ownerRulesSnapshot)
        ? c.ownerRulesSnapshot.map((r: unknown) => String(r ?? '').trim()).filter(Boolean)
        : Array.isArray(booking?.ownerRulesSnapshot)
          ? booking.ownerRulesSnapshot.map((r: unknown) => String(r ?? '').trim()).filter(Boolean)
          : [];

      const evidenceList: string[] = Array.isArray(dispute?.evidenceImageUrls)
        ? dispute.evidenceImageUrls
        : [];
      const bookingId = c.bookingId || booking?.id || '';
      const evidenceSealHash = dispute
        ? (dispute.evidenceSealHash && String(dispute.evidenceSealHash).trim()) ||
          crypto
            .createHash('sha256')
            .update(`${bookingId}:${dispute.id}:${evidenceList.join(',')}`)
            .digest('hex')
        : null;
      const policeReportNumber = dispute
        ? (dispute.policeReportNumber && String(dispute.policeReportNumber).trim()) ||
          `EG-FORENSIC-${String(bookingId).slice(0, 8).toUpperCase()}`
        : null;

      const propertyTitle = property?.title || 'وحدة سكنية موثقة';
      const hostName = host?.fullName || 'المالك الموثق';
      const guestName = guest?.fullName || 'المستأجر الموثق';
      const safeZoneNameAr = property?.safeZoneName || property?.city || 'منطقة آمنة';
      const propertyExactAddressAr =
        c._decryptedExactAddress || property?.safeZoneName || property?.city || 'عنوان موثق';
      const rawImages = Array.isArray(property?.images) ? property.images : [];
      const propertyImageUrl =
        rawImages.length > 0
          ? resolvePublicAssetUrl(rawImages[0]?.imageUrl || rawImages[0])
          : resolvePublicAssetUrl(DEFAULT_PROPERTY_IMAGE_KEY);

      const checkInRaw = c.bookingStartDate || booking?.checkInDate || null;
      const checkOutRaw = c.bookingEndDate || booking?.checkOutDate || null;
      const checkInDate = checkInRaw ? new Date(checkInRaw).toISOString().slice(0, 10) : '';
      const checkOutDate = checkOutRaw ? new Date(checkOutRaw).toISOString().slice(0, 10) : '';
      const bookingStatus = String(booking?.status || 'CONFIRMED');
      const isHostSigned =
        bookingStatus !== BookingStatus.AWAITING_HOST_APPROVAL &&
        Boolean(c.hostSignatureHash) &&
        c.hostSignatureHash !== 'PENDING_HOST_APPROVAL';

      return {
        id: c.id,
        contractId: c.id,
        bookingId,
        disputeId: dispute?.id || null,
        policeReportNumber,
        contractVersionId: c.contractVersionId ?? booking?.contractVersionId ?? null,
        contractVersionNumber: Number(legalSnapshot.versionNumber ?? contractVersion?.versionNumber ?? 1),
        contractTitleAr: String(
          legalSnapshot.title ||
            contractVersion?.title ||
            'عقد إيجار إلكتروني محدد المدة (قانون رقم ٤ لسنة ١٩٩٦)',
        ),
        contractLawReferenceAr: String(
          legalSnapshot.lawReferenceAr ||
            contractVersion?.lawReferenceAr ||
            'قانون رقم ٤ لسنة ١٩٩٦ وقانون التوقيع الإلكتروني رقم ١٥ لسنة ٢٠٠٤',
        ),
        legalTextAr: String(c.legalTextAr || ''),
        clauses,
        legalTermsSnapshot: {
          ...legalSnapshot,
          clauses,
        },
        ownerRulesSnapshot: ownerRules,
        contractPdfUrl: c.contractPdfUrl || `/api/v1/contracts/${bookingId}/download`,
        contractHashSha256: c.contractHashSha256 || '',
        renterSignatureHash: c.guestSignatureHash || '',
        ownerSignatureHash: c.hostSignatureHash || '',
        isGuestSigned: true,
        isHostSigned,
        evidenceSealHash,
        propertyId: property?.id || booking?.propertyId || '',
        propertyTitle,
        propertyTitleAr: propertyTitle,
        propertyImageUrl,
        governorateAr: property?.governorate || '',
        cityAr: property?.city || '',
        safeZoneNameAr,
        propertyExactAddressAr,
        hostId: host?.id || property?.hostId || '',
        hostName,
        hostFullNameAr: hostName,
        hostAvatarUrl: host?.avatarUrl ? resolvePublicAssetUrl(host.avatarUrl) : null,
        hostPhone: host?.phoneNumber || null,
        hostIsKycVerified: Boolean(host?.isKycVerified),
        guestId: guest?.id || booking?.guestId || '',
        guestName,
        guestFullNameAr: guestName,
        guestAvatarUrl: guest?.avatarUrl ? resolvePublicAssetUrl(guest.avatarUrl) : null,
        guestPhone: guest?.phoneNumber || null,
        guestIsKycVerified: Boolean(guest?.isKycVerified),
        guestNationalIdMasked: guest?.kycVerification?.nationalIdMasked ?? null,
        checkInDate,
        checkOutDate,
        nightsCount: Number(booking?.nightsCount ?? 1),
        grossRentEgp: Number(booking?.grossRent ?? 0),
        netHostRentEgp: Number(booking?.netHostRent ?? 0),
        platformFeeEgp: Number(booking?.platformFee ?? 0),
        securityDepositEgp: Number(booking?.securityDeposit ?? 0),
        bookingStatus,
        disputeStatus: dispute?.status || null,
        signedAt:
          c.signedAt instanceof Date
            ? c.signedAt.toISOString()
            : String(c.signedAt || new Date().toISOString()),
      };
    });

    const q = String(search || '').trim();
    if (!q) return serialized;
    const qLower = q.toLowerCase();
    return serialized.filter((item) => {
      const hashCandidates = [
        item.id,
        item.bookingId,
        item.disputeId,
        item.policeReportNumber,
        item.contractHashSha256,
        item.renterSignatureHash,
        item.ownerSignatureHash,
        item.evidenceSealHash,
      ]
        .filter(Boolean)
        .map((v) => String(v).toLowerCase());

      if (hashCandidates.some((c) => c.includes(qLower))) {
        return true;
      }

      return matchesSmartQuery(
        buildNormalizedHaystack(
          item.propertyTitle,
          item.governorateAr,
          item.hostName,
          item.hostPhone,
          item.guestName,
          item.guestPhone,
          item.bookingStatus,
          item.policeReportNumber,
        ),
        q,
        true,
      );
    });
  }

  /**
   * استرجاع تفاصيل نزاع أو مطالبة تأمين واحدة بالمعرف لصفحة الفصل المستقلة
   */
  async getDisputeById(disputeId: string) {
    const cleanId = disputeId?.trim();
    if (!cleanId) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_DISPUTE_ID',
        messageAr: 'معرف النزاع مطلوب',
        messageEn: 'Dispute ID is required',
        moduleName: 'admin',
        useCaseName: ResolveDisputeUseCase.name,
      });
    }
    const matchedDispute =
      await this.adminRepository.findDisputeByIdOrBookingId(cleanId);
    if (matchedDispute) {
      return this.serializeDisputeRow(matchedDispute);
    }

    const matchedClaim =
      await this.adminRepository.findDepositClaimByIdOrBookingId(cleanId);
    if (matchedClaim) {
      const claimAny = matchedClaim as any;
      return this.serializeDisputeRow({
        ...claimAny,
        recordKind: 'DEPOSIT_CLAIM',
        description:
          claimAny.description ||
          claimAny.booking?.dispute?.description ||
          'مطالبة تعويض عن تلفيات من تأمين الإقامة',
        evidenceImageUrls:
          claimAny.evidencePhotos ||
          claimAny.booking?.dispute?.evidenceImageUrls ||
          [],
      });
    }

    throw AppDomainException.notFound({
      errorCode: 'ADMIN_DISPUTE_NOT_FOUND',
      messageAr: 'ملف النزاع المطلوب غير موجود',
      messageEn: 'Dispute case was not found',
      moduleName: 'admin',
      useCaseName: ResolveDisputeUseCase.name,
    });
  }

  /**
   * إصدار الحكم التحكيمي للنزاع وتوزيع المبالغ المالية
   * @param params كائن يحتوي على معرف المشرف، ومعرف النزاع، ونوع التسوية، والمبالغ المقررة
   */
  async resolve(params: {
    actorId: string;
    disputeId: string;
    resolutionType: DisputeResolutionType;
    adminNotes?: string;
    hostAwardAmountEgp?: number;
    guestRefundAmountEgp?: number;
  }) {
    if (!params.disputeId?.trim() || !params.actorId?.trim()) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_DISPUTE_RESOLUTION_PARAMS',
        messageAr: 'معرف النزاع ومعرف المشرف مطلوبان لإتمام التحكيم',
        messageEn: 'Dispute ID and actor ID are required to resolve arbitration',
        moduleName: 'admin',
        useCaseName: ResolveDisputeUseCase.name,
      });
    }

    if (
      (params.hostAwardAmountEgp !== undefined && params.hostAwardAmountEgp < 0) ||
      (params.guestRefundAmountEgp !== undefined && params.guestRefundAmountEgp < 0)
    ) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_AWARD_AMOUNTS',
        messageAr: 'المبالغ المالية المحكوم بها يجب أن تكون قيماً موجبة',
        messageEn: 'Dispute award or refund amounts cannot be negative',
        moduleName: 'admin',
        useCaseName: ResolveDisputeUseCase.name,
      });
    }

    try {
      const resolved =
        await this.adminRepository.resolveDisputeArbitration(params);
      return {
        id: resolved.id,
        bookingId: resolved.bookingId,
        status: resolved.status,
        resolutionType: resolved.resolutionType,
        adminNotes: resolved.adminNotes,
        appliedTrustPenalty:
          resolved.resolutionType === DisputeResolutionType.RELEASE_TO_HOST
            ? TRUST_SCORE_DELTAS.DISPUTE_DAMAGE_PENALTY
            : 0,
        resolvedAt: resolved.resolvedAt?.toISOString() || null,
      };
    } catch (error: any) {
      if (error instanceof AppDomainException) {
        throw error;
      }
      if (error?.code === 'P2025') {
        throw AppDomainException.notFound({
          errorCode: 'ADMIN_DISPUTE_NOT_FOUND',
          messageAr: 'النزاع المطلوب الفصل التحكيمي فيه غير موجود',
          messageEn: 'Dispute record for arbitration was not found',
          moduleName: 'admin',
          useCaseName: ResolveDisputeUseCase.name,
        });
      }
      throw error;
    }
  }
}
