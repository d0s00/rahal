

// --- Merged from admin-permissions.constants.ts ---
// أداة مساعدة مشتركة (AdminPermissionKey, getDefaultPermissionsForTier, resolveEffectiveAdminPermissions): دوال وقواعد جاهزة بتستخدمها أكثر من وحدة في السيرفر.
/**
 * @fileoverview ثوابت ومفاتيح الصلاحيات الإدارية التفصيلية (Granular Admin Permissions).
 *
 * يتيح هذا الملف للمدير التنفيذي الأعلى (Super Admin) فتح أو قفل أي صلاحية فردية
 * لأي مشرف أو موظف إداري تحته بنقرة واحدة، مع الحفاظ على الرتب الافتراضية الأربعة.
 */

export const ADMIN_PERMISSION_KEYS = [
  'manage_users',
  'manage_properties',
  'manage_disputes',
  'manage_finances',
  'manage_financial_config',
  'manage_notifications',
  'view_audit_logs',
  'manage_staff',
] as const;

export type AdminPermissionKey = (typeof ADMIN_PERMISSION_KEYS)[number];

export const DEFAULT_TIER_PERMISSIONS: Record<string, AdminPermissionKey[]> = {
  super_admin: [...ADMIN_PERMISSION_KEYS],
  finance_admin: ['manage_finances', 'manage_financial_config', 'view_audit_logs'],
  trust_safety_admin: [
    'manage_users',
    'manage_properties',
    'manage_disputes',
    'view_audit_logs',
  ],
  ops_moderator: ['manage_properties', 'manage_notifications'],
};

/**
 * استرجاع قائمة الصلاحيات الافتراضية لرتبة إدارية محددة.
 */
export function getDefaultPermissionsForTier(
  tier?: string | null,
): AdminPermissionKey[] {
  const normalized = String(tier || 'super_admin').toLowerCase();
  return [...(DEFAULT_TIER_PERMISSIONS[normalized] ?? DEFAULT_TIER_PERMISSIONS.ops_moderator)];
}

/**
 * دمج الصلاحيات المخصصة للموظف مع القيم الافتراضية لرتبته.
 */
export function resolveEffectiveAdminPermissions(
  tier?: string | null,
  explicitPermissions?: string[] | null,
): AdminPermissionKey[] {
  if (Array.isArray(explicitPermissions)) {
    const allowedSet = new Set<string>(ADMIN_PERMISSION_KEYS);
    return explicitPermissions.filter((p): p is AdminPermissionKey =>
      allowedSet.has(p),
    );
  }
  return getDefaultPermissionsForTier(tier);
}

// --- Merged from financial-policy.constants.ts ---
// أداة مساعدة مشتركة (LegalContractClauseSnapshot, PlatformFinancialConfigSnapshot, PromoCouponSnapshot): دوال وقواعد جاهزة بتستخدمها أكثر من وحدة في السيرفر.
/**
 * @fileoverview ثوابت السياسة المالية والتشغيلية الموحدة لمنصة رحال (Rahal Financial Policy Constants).
 *
 * يمثل هذا الملف النواة الحسابية المركزية غير القابلة للتغيير (Single Source of Truth) لكافة العمليات المالية:
 * 1. نسب عمولات المنصة القياسية وخصومات المسؤولية المجتمعية (CSR Discounts).
 * 2. النوافذ الزمنية للحجز والإلغاء وحجز الضمان (Escrow Hold) وفترة الإبلاغ عن التلفيات (48 ساعة).
 * 3. الحدود الدنيا والقصوى لدرجات الثقة (Trust Score) ونصاب النشر التلقائي للمضيفين.
 * 4. بنود عقد الإيجار القانوني الإلكتروني الموحد وفق القانون المصري رقم ٤ لسنة ١٩٩٦ وقانون التوقيع الإلكتروني ١٥ لسنة ٢٠٠٤.
 * 5. الدوال الحسابية الحتمية الخالية من الآثار الجانبية لحساب العمولات، الخصومات المجتمعية، وصافي مستحقات المضيفين.
 *
 * Locked Rahal financial & operational policy constants (shared kernel).
 * Single source of truth consumed by Bookings, Properties, Payments, and Contracts modules.
 * Strictly immutable, sealed, and engineered for high-concurrency financial determinism.
 */

// 1. Commission & Discount Rates
export const PLATFORM_COMMISSION_RATE = 0.08 as const; // 8% default commission
export const PLATFORM_COMMISSION_BPS = 800 as const; // 800 Basis Points (1 bp = 0.01%)

export const CSR_DISCOUNT_RATE = 0.35 as const; // 35% default discount off platform commission
export const CSR_DISCOUNT_BPS = 3500 as const; // 3500 Basis Points

// 2. Operational & Escrow Timing Windows
export const BOOKING_SOFT_LOCK_TTL_MINUTES = 30 as const; // Host response window before dates are released
export const BOOKING_SOFT_LOCK_TTL_MS = BOOKING_SOFT_LOCK_TTL_MINUTES * 60 * 1000; // 1,800,000 ms

export const ESCROW_RELEASE_DELAY_HOURS = 24 as const; // Hours after check-in handshake before host payout unlocks
export const ESCROW_RELEASE_DELAY_MS = ESCROW_RELEASE_DELAY_HOURS * 60 * 60 * 1000;

export const DAMAGE_CLAIM_WINDOW_HOURS = 48 as const; // Window after checkout to submit damage claims

// 3. Trust Score & Reputation Thresholds
export const HOST_INSTANT_PUBLISH_MIN_TRUST_SCORE = 4.0 as const; // Smart Hybrid Trust Rule threshold for auto-publish
export const MIN_TRUST_SCORE = 1.0 as const;
export const MAX_TRUST_SCORE = 5.0 as const;
export const DEFAULT_INITIAL_TRUST_SCORE = 5.0 as const;

// 4. Payout & Currency Guardrails
export const MINIMUM_PAYOUT_AMOUNT_EGP = 100 as const; // Prevents micro-payout spam and fee depletion
export const MAXIMUM_PAYOUT_AMOUNT_EGP = 250_000 as const; // Requires secondary compliance approval
export const FINANCIAL_ROUNDING_DECIMALS = 2 as const;
export const BASE_CURRENCY = 'EGP' as const;

/**
 * واجهة تمثل بنداً قانونياً من بنود عقد الإيجار السكني الموحد.
 */
export interface LegalContractClauseSnapshot {
  clauseNumber: string;
  titleAr: string;
  bodyAr: string;
}

/**
 * واجهة تمثل لقطة إعدادات السياسة المالية المركزية للمنصة (العمولات، التأمين، قنوات الصرف).
 */
export interface PlatformFinancialConfigSnapshot {
  commissionType: 'PERCENTAGE' | 'FIXED' | string;
  commissionValue: number;
  securityDepositMode: 'HOST_DEFINED' | 'FIXED_GLOBAL' | 'PERCENTAGE_OF_RENT' | string;
  defaultSecurityDepositValue: number;
  minSecurityDepositEgp: number;
  maxSecurityDepositEgp: number;
  csrDiscountEnabled: boolean;
  csrCommissionDiscountType: 'PERCENTAGE' | 'FIXED' | string;
  csrCommissionDiscountValue: number;
  minPayoutAmountEgp: number;
  maxPayoutAmountEgp: number;
  hostDefaultPenaltyPercent: number;
  hostDefaultMinPenaltyEgp: number;

  // Dynamic Contract Template
  contractTitleAr?: string;
  contractLawReferenceAr?: string;
  contractPreambleAr?: string;
  contractClauses?: LegalContractClauseSnapshot[];

  // Dynamic Payment Channels
  defaultInstapayHandle?: string;
  defaultVodafoneCashPhone?: string;
  defaultOrangeCashPhone?: string;
  defaultEtisalatCashPhone?: string;
  defaultWePayPhone?: string;
  inspectionWindowMinutes?: number;
  hostApprovalTimeoutMinutes?: number;
}

export const DEFAULT_LEGAL_CONTRACT_CLAUSES: LegalContractClauseSnapshot[] = [
  {
    clauseNumber: 'البند الأول',
    titleAr: 'الأساس القانوني وطبيعة الإقامة المحددة المدة',
    bodyAr:
      'يخضع هذا العقد لأحكام القانون المدني المصري رقم ٤ لسنة ١٩٩٦ بشأن إيجار الأماكن المفروشة محددة المدة، ويُعد ترخيصاً بالإقامة المؤقتة المرنة عبر منصة "رحال".',
  },
  {
    clauseNumber: 'البند الثاني',
    titleAr: 'التحقق من الهوية الرقمية والأمن العام',
    bodyAr:
      'يُقر الطرف الثاني (المستأجر) بصحة بيانات بطاقة الرقم القومي المصرية الموثقة آلياً عبر الكاميرا الحية (Zero-Human KYC)، ويلتزم بعدم استضافة أي أشخاص غير مسجلين في هذا العقد.',
  },
  {
    clauseNumber: 'البند الثالث',
    titleAr: 'محفظة الضمان البنكي (Escrow) واسترداد التأمين',
    bodyAr:
      'يتم احتجاز قيمة الإيجار ومبلغ التأمين النقدي المسترد في حساب الضمان الوسيط (Paymob Pre-Auth Escrow). لا يتم صرف الإيجار للمالك إلا بعد مسح رمز الدخول المشفر (QR / OTP)، ويُرد مبلغ التأمين تلقائياً للمستأجر بعد ساعتين (١٢٠ دقيقة) من تسجيل المغادرة ما لم يثبت المالك وجود تلفيات موثقة بالكاميرا الحية.',
  },
  {
    clauseNumber: 'البند الرابع',
    titleAr: 'حظر الكاميرات الداخلية وحماية الخصوصية',
    bodyAr:
      'يتعهد الطرف الأول (المالك) بخلو الوحدة السكنية والغرف والحمامات تماماً من أي كاميرات مراقبة أو أجهزة تنصت، ويقتصر التأمين البصري على المدخل الخارجي للعقار فقط تحت طائلة المساءلة الجنائية الفورية.',
  },
  {
    clauseNumber: 'البند الخامس',
    titleAr: 'حجية التوقيع الإلكتروني الرسمي',
    bodyAr:
      'يتمتع هذا العقد الموقع إلكترونياً بالحجية القانونية الكاملة في الإثبات أمام المحاكم المصرية وفقاً لقانون التوقيع الإلكتروني المصري رقم ١٥ لسنة ٢٠٠٤.',
  },
];

export const DEFAULT_FINANCIAL_CONFIG: PlatformFinancialConfigSnapshot = Object.freeze({
  commissionType: 'PERCENTAGE',
  commissionValue: 8.0,
  securityDepositMode: 'HOST_DEFINED',
  defaultSecurityDepositValue: 500.0,
  minSecurityDepositEgp: 0.0,
  maxSecurityDepositEgp: 50000.0,
  csrDiscountEnabled: true,
  csrCommissionDiscountType: 'PERCENTAGE',
  csrCommissionDiscountValue: 35.0,
  minPayoutAmountEgp: 100.0,
  maxPayoutAmountEgp: 250000.0,
  hostDefaultPenaltyPercent: 15.0,
  hostDefaultMinPenaltyEgp: 100.0,

  contractTitleAr: 'عقد إيجار إلكتروني محدد المدة (قانون رقم ٤ لسنة ١٩٩٦) — منصة رحال',
  contractLawReferenceAr: 'قانون رقم ٤ لسنة ١٩٩٦ وقانون التوقيع الإلكتروني رقم ١٥ لسنة ٢٠٠٤',
  contractPreambleAr: 'يخضع هذا العقد لأحكام القانون المدني المصري رقم ٤ لسنة ١٩٩٦ بشأن إيجار الأماكن المفروشة محددة المدة، ويُعد ترخيصاً بالإقامة المؤقتة المرنة عبر منصة "رحال".',
  contractClauses: DEFAULT_LEGAL_CONTRACT_CLAUSES,

  defaultInstapayHandle: '',
  defaultVodafoneCashPhone: '',
  defaultOrangeCashPhone: '',
  defaultEtisalatCashPhone: '',
  defaultWePayPhone: '',
  inspectionWindowMinutes: 120,
  hostApprovalTimeoutMinutes: 30,
});

/**
 * واجهة تمثل كوبون الخصم الترويجي وقواعد استخدامه.
 */
export interface PromoCouponSnapshot {
  code: string;
  discountType: 'PERCENTAGE' | 'FIXED' | string;
  discountValue: number;
  isActive?: boolean;
  validFrom?: Date | string;
  validUntil?: Date | string;
  maxUses?: number | null;
  usedCount?: number;
}

/**
 * كائن السياسة المالية المركزية: يضم كافة الثوابت المحمية والدوال الحسابية الحتمية
 * مع ضمان دقة الأرقام وفق معيار IEEE 754 وتدوير الكسور بدقة منزلتين عشريتين.
 *
 * Pure deterministic financial calculator helpers (IEEE 754 precision guarded).
 */
export const FinancialPolicy = Object.freeze({
  PLATFORM_COMMISSION_RATE,
  PLATFORM_COMMISSION_BPS,
  CSR_DISCOUNT_RATE,
  CSR_DISCOUNT_BPS,
  BOOKING_SOFT_LOCK_TTL_MINUTES,
  BOOKING_SOFT_LOCK_TTL_MS,
  ESCROW_RELEASE_DELAY_HOURS,
  ESCROW_RELEASE_DELAY_MS,
  DAMAGE_CLAIM_WINDOW_HOURS,
  HOST_INSTANT_PUBLISH_MIN_TRUST_SCORE,
  MIN_TRUST_SCORE,
  MAX_TRUST_SCORE,
  DEFAULT_INITIAL_TRUST_SCORE,
  MINIMUM_PAYOUT_AMOUNT_EGP,
  MAXIMUM_PAYOUT_AMOUNT_EGP,
  FINANCIAL_ROUNDING_DECIMALS,
  BASE_CURRENCY,
  DEFAULT_FINANCIAL_CONFIG,

  /**
   * حساب عمولة المنصة بشكل حتمي دقيق بناءً على الإعدادات (نسبة مئوية أو قيمة ثابتة).
   *
   * Deterministically calculates platform commission.
   *
   * @param listRent قيمة الإيجار الأساسية.
   * @param config إعدادات السياسة المالية (اختياري).
   * @returns قيمة العمولة المحسوبة بالجنيه المصري.
   */
  calculateCommission(
    listRent: number,
    config: Partial<PlatformFinancialConfigSnapshot> = DEFAULT_FINANCIAL_CONFIG,
  ): number {
    if (!Number.isFinite(listRent) || listRent <= 0) return 0;
    const type = config.commissionType || DEFAULT_FINANCIAL_CONFIG.commissionType;
    const val = Number(config.commissionValue ?? DEFAULT_FINANCIAL_CONFIG.commissionValue);

    if (type === 'FIXED') {
      return Number(val.toFixed(FINANCIAL_ROUNDING_DECIMALS));
    }
    return Number(((listRent * val) / 100).toFixed(FINANCIAL_ROUNDING_DECIMALS));
  },

  /**
   * حساب عمولة المنصة لكامل مدة الإقامة مع دعم خيار العمولة الثابتة لكل ليلة.
   *
   * Deterministically calculates platform commission including FIXED_PER_NIGHT support.
   *
   * @param listRent قيمة الإيجار الأساسية.
   * @param nightsCount عدد ليالي الإقامة.
   * @param config إعدادات السياسة المالية.
   * @returns إجمالي عمولة المنصة.
   */
  calculateCommissionForStay(
    listRent: number,
    nightsCount: number,
    config: Partial<PlatformFinancialConfigSnapshot> = DEFAULT_FINANCIAL_CONFIG,
  ): number {
    if (!Number.isFinite(listRent) || listRent <= 0) return 0;
    const type = config.commissionType || DEFAULT_FINANCIAL_CONFIG.commissionType;
    const val = Number(config.commissionValue ?? DEFAULT_FINANCIAL_CONFIG.commissionValue);
    const nights = Math.max(1, Math.floor(nightsCount || 1));

    if (type === 'FIXED_PER_NIGHT' || type === 'DAILY_FIXED') {
      return Number((val * nights).toFixed(FINANCIAL_ROUNDING_DECIMALS));
    }
    if (type === 'FIXED') {
      return Number(val.toFixed(FINANCIAL_ROUNDING_DECIMALS));
    }
    return Number(((listRent * val) / 100).toFixed(FINANCIAL_ROUNDING_DECIMALS));
  },

  /**
   * حساب خصم المسؤولية المجتمعية (CSR) المقتطع من عمولة المنصة فقط.
   *
   * Deterministically calculates CSR subsidy discount off platform commission.
   *
   * @param baseCommission عمولة المنصة الأساسية قبل الخصم.
   * @param config إعدادات السياسة المالية.
   * @returns قيمة الخصم المجتمعي.
   */
  calculateCsrDiscount(
    baseCommission: number,
    config: Partial<PlatformFinancialConfigSnapshot> = DEFAULT_FINANCIAL_CONFIG,
  ): number {
    if (!Number.isFinite(baseCommission) || baseCommission <= 0) return 0;
    if (config.csrDiscountEnabled === false) return 0;
    const type = config.csrCommissionDiscountType || DEFAULT_FINANCIAL_CONFIG.csrCommissionDiscountType;
    const val = Number(config.csrCommissionDiscountValue ?? DEFAULT_FINANCIAL_CONFIG.csrCommissionDiscountValue);

    if (type === 'FIXED') {
      return Number(Math.min(baseCommission, val).toFixed(FINANCIAL_ROUNDING_DECIMALS));
    }
    return Number(((baseCommission * val) / 100).toFixed(FINANCIAL_ROUNDING_DECIMALS));
  },

  /**
   * حساب صافي مستحقات المضيف: يحصل المضيف دوماً على 100% من سعر الإيجار الأساسي.
   *
   * Calculates net host payout: Host ALWAYS receives 100% of base rental price!
   *
   * @param listRent قيمة الإيجار الأساسية.
   * @returns صافي مستحقات المضيف.
   */
  calculateNetHostPayout(listRent: number): number {
    if (!Number.isFinite(listRent) || listRent <= 0) return 0;
    return Number(listRent.toFixed(FINANCIAL_ROUNDING_DECIMALS));
  },
});
