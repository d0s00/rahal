import { AppDomainException } from '../exceptions/app-domain.exception';
import { HttpStatus } from '@nestjs/common';
import * as crypto from 'crypto';
import { DEFAULT_INITIAL_TRUST_SCORE, MAX_TRUST_SCORE, MIN_TRUST_SCORE } from '../constants/platform.constants';

// --- Merged from arabic-search.util.ts ---
// أداة مساعدة مشتركة (PropertySortBy, normalizeArabicText, tokenizeSearchQuery, extractPhoneVariants): دوال وقواعد جاهزة بتستخدمها أكثر من وحدة في السيرفر.
/**
 * @fileoverview أدوات البحث الذكي وتطبيع النصوص العربية وأرقام الهواتف المصرية وترتيب الصلة.
 * Pure domain/application utility — zero framework or ORM dependencies.
 */

export type PropertySortBy =
  | 'relevance'
  | 'price_asc'
  | 'price_desc'
  | 'nearest'
  | 'newest'
  | 'rating';

const ARABIC_INDIC_DIGIT_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

/**
 * تطبيع النص العربي والإنجليزي والأرقام لتوحيد البحث (أ/إ/آ -> ا، ة -> ه، ى -> ي، إزالة التشكيل).
 */
export function normalizeArabicText(input: string | null | undefined): string {
  const raw = String(input ?? '');
  if (!raw) return '';

  let normalized = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ARABIC_INDIC_DIGIT_MAP[ch] !== undefined) {
      normalized += ARABIC_INDIC_DIGIT_MAP[ch];
    } else {
      normalized += ch;
    }
  }

  return normalized
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640\u200E\u200F]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

/**
 * تقسيم استعلام البحث إلى كلمات مفتاحية موحدة (AND tokens).
 */
export function tokenizeSearchQuery(query: string | null | undefined): string[] {
  const norm = normalizeArabicText(query);
  if (!norm) return [];
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const part of norm.split(/\s+/)) {
    if (part && !seen.has(part)) {
      seen.add(part);
      tokens.push(part);
    }
  }
  return tokens;
}

/**
 * استخراج الصيغ المكافئة لرقم هاتف مصري أو دولي (`010...` <-> `+2010...` <-> `2010...`).
 */
export function extractPhoneVariants(input: string | null | undefined): string[] {
  const digitsOnly = normalizeArabicText(input).replace(/[\s\-().]/g, '');
  if (!digitsOnly) return [];
  const variants = new Set<string>([digitsOnly]);
  if (/^\+?20(1[0125]\d{8})$/.test(digitsOnly)) {
    const local = digitsOnly.replace(/^\+?20/, '0');
    variants.add(local);
    variants.add(`+2${local}`);
    variants.add(`2${local}`);
  } else if (/^0(1[0125]\d{8})$/.test(digitsOnly)) {
    variants.add(`+2${digitsOnly}`);
    variants.add(`2${digitsOnly}`);
  } else if (digitsOnly.startsWith('01')) {
    variants.add(`+2${digitsOnly}`);
    variants.add(`2${digitsOnly}`);
  } else if (digitsOnly.startsWith('+201')) {
    variants.add(digitsOnly.slice(2));
  } else if (digitsOnly.startsWith('201')) {
    variants.add(`+${digitsOnly}`);
    variants.add(`0${digitsOnly.slice(2)}`);
  }
  return Array.from(variants);
}

/**
 * بناء نص تجميعي موحد للبحث يتضمن الصيغ البديلة لأرقام الهواتف.
 */
export function buildNormalizedHaystack(
  ...parts: Array<string | number | boolean | null | undefined | readonly string[]>
): string {
  const flattened: string[] = [];
  for (const part of parts) {
    if (part === null || part === undefined) continue;
    if (Array.isArray(part)) {
      for (const sub of part) {
        if (sub !== null && sub !== undefined) {
          flattened.push(String(sub));
        }
      }
      continue;
    }
    const str = String(part);
    flattened.push(str);
    if (/^\+?\d[\d\s\-()]{5,}$/.test(str.trim())) {
      for (const v of extractPhoneVariants(str)) {
        flattened.push(v);
      }
    }
  }
  return normalizeArabicText(flattened.join(' '));
}

/**
 * التحقق من مطابقة كل كلمات الاستعلام داخل النص التجميعي مع دعم تطبيع العربية والهواتف المصرية.
 */
export function matchesSmartQuery(
  haystack: string,
  query: string | null | undefined,
  haystackAlreadyNormalized = false,
): boolean {
  const tokens = tokenizeSearchQuery(query);
  if (tokens.length === 0) return true;

  const normalizedHaystack = haystackAlreadyNormalized
    ? haystack
    : normalizeArabicText(haystack);
  if (!normalizedHaystack) return false;

  for (const tok of tokens) {
    if (normalizedHaystack.includes(tok)) {
      continue;
    }
    if (/^\+?\d{3,}$/.test(tok)) {
      const variants = extractPhoneVariants(tok);
      if (variants.some((v) => normalizedHaystack.includes(v))) {
        continue;
      }
    }
    return false;
  }
  return true;
}

/**
 * حساب درجة صلة العقار باستعلام البحث النصي لترتيب النتائج الأكثر دقة أولاً.
 */
export function computePropertyRelevanceScore(
  prop: {
    id?: string;
    title?: string;
    titleAr?: string;
    description?: string;
    subtitleAr?: string;
    governorate?: string;
    governorateAr?: string;
    city?: string;
    safeZoneName?: string;
    safeZoneNameAr?: string;
    amenities?: readonly string[];
    amenitiesAr?: readonly string[];
    host?: { fullName?: string; fullNameAr?: string; trustScore?: number };
  },
  query: string | null | undefined,
): number {
  const normQ = normalizeArabicText(query);
  if (!normQ) return 0;

  const tokens = tokenizeSearchQuery(normQ);
  const id = normalizeArabicText(prop.id);
  const title = normalizeArabicText(prop.titleAr || prop.title);
  const safeZone = normalizeArabicText(prop.safeZoneNameAr || prop.safeZoneName);
  const govCity = normalizeArabicText(
    `${prop.governorateAr || prop.governorate || ''} ${prop.city || ''}`,
  );
  const amenities = normalizeArabicText(
    [...(prop.amenities || []), ...(prop.amenitiesAr || [])].join(' '),
  );
  const desc = normalizeArabicText(prop.subtitleAr || prop.description);
  const hostName = normalizeArabicText(prop.host?.fullNameAr || prop.host?.fullName);

  let score = 0;

  if (id === normQ || (id && id.includes(normQ))) score += 120;
  if (title === normQ) score += 100;
  else if (title.startsWith(normQ)) score += 70;
  else if (title.includes(normQ)) score += 50;

  if (safeZone.includes(normQ)) score += 45;
  if (govCity.includes(normQ)) score += 40;

  for (const tok of tokens) {
    if (title.includes(tok)) score += 35;
    if (safeZone.includes(tok)) score += 28;
    if (govCity.includes(tok)) score += 24;
    if (amenities.includes(tok)) score += 18;
    if (desc.includes(tok)) score += 12;
    if (hostName.includes(tok)) score += 12;
  }

  score += Number(prop.host?.trustScore ?? 0);
  return score;
}

// --- Merged from chat-sanitizer.util.ts ---
/**
 * واجهة تمثل نتيجة فحص وتنقية رسالة المحادثة والمخالفات المرصودة إن وُجدت.
 */
export interface ChatSanitizationResult {
  readonly isClean: boolean;
  readonly violations: string[];
  readonly reason?: string;
}

const ARABIC_TO_WESTERN_DIGITS: Readonly<Record<string, string>> = Object.freeze({
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
});

/**
 * Spoken Arabic number words and Egyptian mobile prefix words used to bypass digit filters.
 */
const SPOKEN_NUMBER_PATTERNS: readonly RegExp[] = Object.freeze([
  /(زيرو|صفر)\s*(عشرة|عشره|حداشر|إحداشر|احداشر|اتناشر|إتناشر|خمسة\s*عشر|خمستاشر)/i,
  /(zero)\s*(ten|eleven|twelve|fifteen)/i,
  /(?:(zero|one|two|three|four|five|six|seven|eight|nine)[\s,.-]*){4,}/i,
  /(?:(زيرو|صفر|واحد|اتنين|إتنين|اثنين|تلاتة|تلاته|ثلاثة|اربعة|أربعة|اربعه|خمسة|خمسه|ستة|سته|سبعة|سبعه|تمانية|تمانيه|ثمانية|تسعة|تسعه|عشرة|عشره|حداشر|اتناشر|خمستاشر)[\s،,-]*){3,}/i,
]);

/**
 * External communication & off-platform payment bypass keywords strictly prohibited prior to booking confirmation.
 */
const BYPASS_KEYWORD_PATTERNS: ReadonlyArray<{ readonly pattern: RegExp; readonly label: string }> = Object.freeze([
  {
    pattern: /(واتس|واتساب|وتساب|whatsapp|whats\s*app|w\.a\.me|wa\.me)/i,
    label: 'External messaging app reference (WhatsApp)',
  },
  {
    pattern: /(تليجرام|تلجرام|telegram|t\.me|فيسبوك|فيس\s*بوك|facebook|ماسنجر|messenger|انستجرام|instagram|سناب|snapchat|تيك\s*توك|tiktok)/i,
    label: 'External social/messaging platform reference',
  },
  {
    pattern: /(كاش\s*بره|فودافون\s*كاش|vodafone\s*cash|اورانج\s*كاش|أورانج\s*كاش|orange\s*cash|اتصالات\s*كاش|etisalat\s*cash|وي\s*باي|we\s*pay|فوري|fawry|انستاباي|إنستاباي|انستا\s*باي|instapay|تحويل\s*بنكي|دفع\s*خارجي)/i,
    label: 'Off-platform cash or direct wallet transfer attempt',
  },
  {
    pattern: /(بره\s*التطبيق|برا\s*التطبيق|خارج\s*التطبيق|خارج\s*المنصة|بدون\s*عمول[هة]|من\s*غير\s*التطبيق)/i,
    label: 'Platform escrow circumvention attempt',
  },
  {
    pattern: /(كلمني\s*فون|رن\s*عليا|اتصل\s*بيا|ابعت\s*رقمك|هات\s*رقمك|رقمي\s*اهو|تليفوني)/i,
    label: 'Direct phone contact solicitation prior to booking confirmation',
  },
  {
    pattern: /(https?:\/\/|www\.|@[a-zA-Z0-9._-]+\.[a-zA-Z]{2,}|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i,
    label: 'External URL or email handle sharing prior to booking confirmation',
  },
]);

/**
 * تطبيع النص للفحص: تحويل الأرقام المشرقية (٠-٩) إلى أرقام غربية، وإزالة التشكيل وحروف التطويل (التطويل/الكشيدة).
 *
 * Normalizes Eastern Arabic numerals (٠-٩) to Western digits (0-9) and strips diacritics/tatweel.
 */
function normalizeTextForInspection(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => ARABIC_TO_WESTERN_DIGITS[d] ?? d)
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[０-９]/g, (d) => String(d.charCodeAt(0) - 0xff10))
    .replace(/[\u0640\u064B-\u065F\u200B-\u200F\u202A-\u202E\uFEFF\u00AD]/g, '');
}

/**
 * فحص رسالة الاستفسار بدقة للتحقق من خلوها من أرقام الهواتف، الكلمات المنطوقة، ووسائل الدفع الخارجي.
 *
 * Inspects a pre-booking inquiry chat message for:
 * 1. Egyptian mobile numbers (010, 011, 012, 015, +201...) even when obfuscated with spaces/dashes/dots
 * 2. Any sequence of 8+ digits (phone numbers / national IDs)
 * 3. Spoken Arabic word numbers ("زيرو عشرة", "صفر حداشر", etc.)
 * 4. Off-platform bypass keywords ("واتساب", "كاش", "بره التطبيق", etc.)
 *
 * @param rawMessage النص الأصلي للرسالة.
 * @returns {ChatSanitizationResult} كائن يوضح ما إذا كانت الرسالة نظيفة وقائمة المخالفات المرصودة.
 */
export function inspectInquiryChatMessage(
  rawMessage: string,
): ChatSanitizationResult {
  const trimmed = (rawMessage || '').trim();
  const violations: string[] = [];

  if (!trimmed) {
    return {
      isClean: false,
      violations: ['Message cannot be empty'],
      reason: 'Inquiry message cannot be empty.',
    };
  }

  // Bounded input length defense against memory/CPU exhaustion attacks
  if (trimmed.length > 2000) {
    return {
      isClean: false,
      violations: ['Message exceeds maximum 2000 characters limit'],
      reason: 'Inquiry message exceeds maximum allowable length of 2000 characters.',
    };
  }

  const normalized = normalizeTextForInspection(trimmed);
  const digitsOnly = normalized.replace(/[^0-9]/g, '');

  // 1. Linear-time Egyptian mobile number detection (010, 011, 012, 015 or 201...)
  const isEgyptianMobile =
    /(?:^|[^0-9])(?:0?1[0125]\d{8}|201[0125]\d{8})(?:[^0-9]|$)/.test(digitsOnly) ||
    /(?:010|011|012|015)\d{5,}/.test(digitsOnly) ||
    digitsOnly.length >= 8;

  if (isEgyptianMobile) {
    violations.push(
      'Egyptian phone numbers or long numeric sequences are blocked prior to booking confirmation',
    );
  }

  // 2. Check for spoken Arabic word numbers (e.g., "زيرو عشرة", "صفر حداشر")
  for (const regex of SPOKEN_NUMBER_PATTERNS) {
    if (regex.test(normalized)) {
      violations.push(
        'Spoken phone number words (e.g., "زيرو عشرة") are blocked prior to booking confirmation',
      );
      break;
    }
  }

  // 3. Check for bypass & external contact keywords
  for (const rule of BYPASS_KEYWORD_PATTERNS) {
    if (rule.pattern.test(normalized)) {
      violations.push(rule.label);
    }
  }

  if (violations.length > 0) {
    return {
      isClean: false,
      violations,
      reason: `Security Policy Violation: Pre-booking inquiry blocked because sharing phone numbers, external contact methods, or off-platform payment terms (${violations.join('; ')}) is strictly prohibited before booking confirmation.`,
    };
  }

  return {
    isClean: true,
    violations: [],
  };
}

/**
 * إخفاء أو تعمية أرقام الهواتف والروابط وعبارات الالتفاف الأمني للعرض التحقيقي في لوحة الإدارة.
 *
 * Masks digits, spoken phone patterns, URLs, emails, and off-platform keywords consistently across layers.
 */
export function maskInquiryChatMessage(rawMessage: string): string {
  let masked = normalizeTextForInspection(rawMessage || '');
  masked = masked
    .replace(/(\+?\d[\d\s\-._()]{5,}\d)/g, '[رقم محجوب]')
    .replace(/\d{6,}/g, '[أرقام محجوبة]')
    .replace(/https?:\/\/\S+|www\.\S+/gi, '[رابط محجوب]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi, '[بريد محجوب]');

  for (const regex of SPOKEN_NUMBER_PATTERNS) {
    const globalRegex = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : `${regex.flags}g`);
    masked = masked.replace(globalRegex, '[رقم منطوق محجوب]');
  }
  for (const rule of BYPASS_KEYWORD_PATTERNS) {
    const globalRegex = new RegExp(
      rule.pattern.source,
      rule.pattern.flags.includes('g') ? rule.pattern.flags : `${rule.pattern.flags}g`,
    );
    masked = masked.replace(globalRegex, '[تواصل خارجي محجوب]');
  }
  return masked;
}

/**
 * التأكد الصارم من سلامة رسالة الاستفسار ورمي استثناء `AppDomainException` فوري في حال رصد أي مخالفة.
 *
 * Validates that a pre-booking inquiry message is clean, or throws a standardized AppDomainException.
 *
 * @param rawMessage النص الأصلي للرسالة.
 * @returns {string} النص بعد التهذيب والتنظيف.
 * @throws {AppDomainException} عند مخالفة سياسات الأمان ومنع التواصل الخارجي.
 */
export function assertCleanInquiryMessage(rawMessage: string): string {
  const result = inspectInquiryChatMessage(rawMessage);
  if (!result.isClean) {
    throw AppDomainException.badRequest({
      errorCode: 'INQUIRY_POLICY_VIOLATION',
      messageAr: 'مخالفة لسياسة الأمان: يُمنع تبادل أرقام الهواتف أو وسائل التواصل الخارجي قبل تأكيد الحجز',
      messageEn: result.reason || 'Pre-booking inquiry violates off-platform communication policies',
      moduleName: 'inquiries',
      useCaseName: 'assertCleanInquiryMessage',
      details: { violations: result.violations },
    });
  }
  return rawMessage.trim();
}

// --- Merged from date-integrity.util.ts ---
/**
 * Parses a date string (`YYYY-MM-DD` or ISO timestamp) into UTC midnight (`00:00:00.000Z`)
 * without local timezone shifts.
 */
export function parseUtcDateOnly(raw: string | Date): Date {
  if (raw instanceof Date) {
    if (isNaN(raw.getTime())) return new Date(NaN);
    return new Date(
      Date.UTC(raw.getUTCFullYear(), raw.getUTCMonth(), raw.getUTCDate()),
    );
  }

  const trimmed = String(raw ?? '').trim();
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    return new Date(Date.UTC(year, month - 1, day));
  }

  const parsed = new Date(trimmed);
  if (isNaN(parsed.getTime())) return new Date(NaN);
  return new Date(
    Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()),
  );
}

/**
 * Validates that `end > start` and both dates are valid.
 */
export function assertValidDateRange(
  start: Date,
  end: Date,
  moduleName = 'bookings',
  useCaseName = 'DateIntegrity',
): void {
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) {
    throw new AppDomainException({
      statusCode: HttpStatus.BAD_REQUEST,
      errorCode: 'INVALID_DATE_RANGE',
      messageAr: 'تاريخ النهاية يجب أن يكون بعد تاريخ البداية',
      messageEn: 'endDate must be strictly after startDate',
      moduleName,
      useCaseName,
    });
  }
}

/**
 * Formats a UTC date for display in Egypt/Cairo (`Africa/Cairo`) in Arabic.
 */
export function formatCairoDateAr(date: Date | string): string {
  const parsed = date instanceof Date ? date : new Date(date);
  if (isNaN(parsed.getTime())) return '';
  return new Intl.DateTimeFormat('ar-EG', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(parsed);
}

/**
 * Formats a UTC datetime for display in Egypt/Cairo (`Africa/Cairo`) in Arabic.
 */
export function formatCairoDateTimeAr(date: Date | string): string {
  const parsed = date instanceof Date ? date : new Date(date);
  if (isNaN(parsed.getTime())) return '';
  return new Intl.DateTimeFormat('ar-EG', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

/**
 * Returns UTC midnight of the current day in `Africa/Cairo` (or UTC) for expiry checks.
 */
export function getStartOfTodayUtc(now: Date = new Date()): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
}

// --- Merged from dto-transforms.util.ts ---
// أداة مساعدة مشتركة (normalizeEgyptianPhone, trimString, emptyToUndefined, emptyOrNanToUndefined): دوال وقواعد جاهزة بتستخدمها أكثر من وحدة في السيرفر.
/**
 * دوال تحويل ومعايرة المدخلات للـ DTOs (تنظيف القيم الاختيارية الفارغة وتوحيد أرقام الهواتف المصرية).
 */

/**
 * توحيد رقم الهاتف المحمول المصري وتحويل الأرقام العربية إلى لاتينية وإضافة البادئة الدولية (+20).
 */
export function normalizeEgyptianPhone(val: unknown): string | unknown {
  if (typeof val !== 'string') return val;
  const arabicIndic = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  const converted = val
    .replace(/[٠-٩]/g, (d) => String(arabicIndic.indexOf(d)))
    .trim();
  let digits = converted.replace(/[\s\-\(\)\.]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('0020')) digits = digits.slice(4);
  else if (digits.startsWith('20')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = digits.slice(1);
  if (/^1[0125]\d{8}$/.test(digits)) {
    return `+20${digits}`;
  }
  return val;
}

/**
 * قص المسافات الطرفية للسلاسل النصية الإجبارية.
 */
export function trimString(val: unknown): unknown {
  return typeof val === 'string' ? val.trim() : val;
}

/**
 * تحويل القيم النصية الفارغة أو null إلى undefined كي لا تفشل حقول @IsOptional() عند إرسال "".
 */
export function emptyToUndefined(val: unknown): unknown {
  if (val === null || val === undefined) return undefined;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed.length === 0 ? undefined : trimmed;
  }
  return val;
}

/**
 * تحويل الأرقام الفارغة أو NaN أو النصوص الفارغة إلى undefined للحقول الرقمية الاختيارية،
 * مع فحص القيمة الخام الأصلية (obj[key]) قبل التحويل الضمني لـ NestJS enableImplicitConversion الذي يحوّل "" إلى 0.
 */
export function emptyOrNanToUndefined(val: unknown, rawObjVal?: unknown): unknown {
  const source = rawObjVal !== undefined ? rawObjVal : val;
  if (source === null || source === undefined) return undefined;
  if (typeof source === 'string') {
    const trimmed = source.trim();
    if (trimmed.length === 0) return undefined;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : source;
  }
  if (typeof source === 'number') {
    return Number.isFinite(source) ? source : undefined;
  }
  return val;
}

/**
 * تحويل رقم الهاتف الاختياري الفارغ إلى undefined، أو معايرته لصيغة (+20) عند وجود قيمة.
 */
export function emptyPhoneToUndefined(val: unknown): unknown {
  const cleaned = emptyToUndefined(val);
  if (cleaned === undefined) return undefined;
  return normalizeEgyptianPhone(cleaned);
}

// --- Merged from geo-obfuscator.util.ts ---
/**
 * واجهة تمثل نتيجة تشويش الإحداثيات الجغرافية مع مسافة وزاوية الإزاحة ونصف قطر دائرة الأمان.
 */
export interface ObfuscatedCoordinatesResult {
  readonly approxLatitude: number;
  readonly approxLongitude: number;
  readonly shiftDistanceMeters: number;
  readonly bearingDegrees: number;
  readonly safeCircleRadiusMeters: number;
}

const EARTH_RADIUS_METERS = 6371008.8; // Mean Earth radius (IUGG)

/**
 * توليد إحداثيات جغرافية تقريبية مشوشة عشوائياً لحماية خصوصية الموقع الدقيق للعقار على الخرائط العامة.
 *
 * Generates an obfuscated coordinate pair (`approxLocation`) shifted randomly
 * between 150m and 350m from the real property `location` so public searches
 * only ever see a 500m safe privacy circle.
 *
 * @param exactLatitude خط العرض الدقيق.
 * @param exactLongitude خط الطول الدقيق.
 * @param minOffsetMeters الحد الأدنى للإزاحة بالمتر (افتراضياً 150 متر).
 * @param maxOffsetMeters الحد الأقصى للإزاحة بالمتر (افتراضياً 350 متر).
 * @returns {ObfuscatedCoordinatesResult} كائن الإحداثيات التقريبية ومعلومات الإزاحة.
 */
export function obfuscateCoordinates(
  exactLatitude: number,
  exactLongitude: number,
  minOffsetMeters = 150,
  maxOffsetMeters = 350,
): ObfuscatedCoordinatesResult {
  if (
    !Number.isFinite(exactLatitude) ||
    !Number.isFinite(exactLongitude) ||
    exactLatitude < -90 ||
    exactLatitude > 90 ||
    exactLongitude < -180 ||
    exactLongitude > 180
  ) {
    throw new Error('Invalid WGS84 GPS coordinates provided for obfuscation');
  }

  // Cryptographically random distance with boundary safety checks
  const lower = Math.min(minOffsetMeters, maxOffsetMeters);
  const upper = Math.max(minOffsetMeters, maxOffsetMeters);
  const safeMin = Math.max(10, Math.ceil(lower));
  const safeMax = Math.max(safeMin + 1, Math.floor(upper));

  const shiftDistanceMeters = crypto.randomInt(safeMin, safeMax + 1);
  const bearingDegrees = crypto.randomInt(0, 360);

  const angularDistance = shiftDistanceMeters / EARTH_RADIUS_METERS;
  const bearingRad = (bearingDegrees * Math.PI) / 180;
  const lat1Rad = (exactLatitude * Math.PI) / 180;
  const lng1Rad = (exactLongitude * Math.PI) / 180;

  const sinLat2 =
    Math.sin(lat1Rad) * Math.cos(angularDistance) +
    Math.cos(lat1Rad) * Math.sin(angularDistance) * Math.cos(bearingRad);
  const lat2Rad = Math.asin(Math.max(-1, Math.min(1, sinLat2)));

  const y =
    Math.sin(bearingRad) * Math.sin(angularDistance) * Math.cos(lat1Rad);
  const x =
    Math.cos(angularDistance) - Math.sin(lat1Rad) * Math.sin(lat2Rad);
  const lng2Rad = lng1Rad + Math.atan2(y, x);

  const approxLatitude = Number(((lat2Rad * 180) / Math.PI).toFixed(6));
  const approxLongitude = Number(((lng2Rad * 180) / Math.PI).toFixed(6));

  return Object.freeze({
    approxLatitude,
    approxLongitude,
    shiftDistanceMeters,
    bearingDegrees,
    safeCircleRadiusMeters: 500,
  });
}

/**
 * حساب المسافة الفعلية بالمتر بين إحداثيتين جغرافيتين وفق صيغة هافرسين الكروية.
 *
 * Computes the exact Haversine distance in meters between two WGS84 coordinates.
 *
 * @param lat1 خط عرض النقطة الأولى.
 * @param lng1 خط طول النقطة الأولى.
 * @param lat2 خط عرض النقطة الثانية.
 * @param lng2 خط طول النقطة الثانية.
 * @returns {number} المسافة الفاصلة بالأمتار بدقة منزلتين عشريتين.
 */
export function calculateHaversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lng1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lng2)
  ) {
    return 0;
  }

  const toRad = (deg: number): number => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  const clampedA = Math.max(0, Math.min(1, a));
  const c = 2 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA));
  return Number((EARTH_RADIUS_METERS * c).toFixed(2));
}

// --- Merged from public-asset-url.util.ts ---
// أداة مساعدة مشتركة (resolvePublicAssetUrl, maskPhoneNumber): دوال وقواعد جاهزة بتستخدمها أكثر من وحدة في السيرفر.
/**
 * @fileoverview أدوات معالجة روابط الوسائط العامة وحجب أرقام الهواتف (Public Asset URL & Privacy Masking Utilities).
 *
 * يوفر هذا الملف دوال مساعدة لخدمة العميل وتأمين البيانات:
 * 1. تحويل المسارات النسبية للملفات المرفوعة إلى روابط مطلقة كاملة (Absolute URLs) قابلة للعرض في تطبيقات الويب والجوال (Flutter/Next.js).
 * 2. دعم التخزين المؤقت للرابط الأساسي (Memoized Base URL) والتوافق مع بيئات التشغيل المحلية والسحابية.
 * 3. حجب أرقام الهواتف (Phone Masking) لحماية خصوصية الملاك والضيوف قبل الحجز المؤكد (مثل `+2010****1234`).
 *
 * Resolves a stored relative asset key (e.g. `/uploads/properties/x.jpg`) into an absolute
 * public URL served by the backend static handler. Base URL is memoized and env-driven so the same API
 * works for Web, Flutter, or any other client in any environment.
 */

/**
 * مسار الصورة التوضيحية الافتراضية للعقارات في حال عدم توفر صور مخصصة.
 */
export const DEFAULT_PROPERTY_IMAGE_KEY = '' as const;

let cachedBaseUrl: string | null = null;

/**
 * استخراج وتخزين الرابط الأساسي للوسائط العامة من متغيرات البيئة.
 */
function getPublicAssetBaseUrl(): string {
  if (cachedBaseUrl) return cachedBaseUrl;
  const base = (
    process.env.PUBLIC_ASSET_BASE_URL ||
    `http://localhost:${process.env.PORT || 3000}`
  ).replace(/\/+$/, '');
  cachedBaseUrl = base;
  return base;
}

/**
 * تحويل مسار الملف النسبي إلى رابط إنترنت مطلق كامل.
 *
 * @param assetKey مسار الملف أو رابطه النسبي.
 * @returns الرابط المطلق الكامل المتاح للجمهور.
 */
export function resolvePublicAssetUrl(assetKey: string | null | undefined): string {
  const key = assetKey && assetKey.trim() ? assetKey.trim() : '';
  if (!key) return '';
  if (/^https?:\/\//i.test(key) || key.startsWith('data:')) {
    return key;
  }
  const base = getPublicAssetBaseUrl();
  return `${base}${key.startsWith('/') ? key : `/${key}`}`;
}

/**
 * حجب جزء من رقم الهاتف للحفاظ على خصوصية الضيف والمضيف (مثال: `+2010****1234`).
 *
 * Masks a phone number for guest/host privacy keeping country/provider prefix and last 4 digits (e.g. `+2010****1234`).
 *
 * @param phone رقم الهاتف المراد حجبه.
 * @returns رقم الهاتف بعد تطبيق قناع الخصوصية.
 */
export function maskPhoneNumber(phone: string | null | undefined): string {
  const raw = String(phone || '').trim();
  if (raw.length < 8) {
    return '****';
  }
  const prefix = raw.slice(0, Math.min(5, Math.floor(raw.length / 2)));
  const suffix = raw.slice(-4);
  return `${prefix}****${suffix}`;
}

// --- Merged from safe-formatting.util.ts ---
// أداة مساعدة مشتركة (toSafeIso, toSafeIsoOrNull, toSafeNumber): دوال وقواعد جاهزة بتستخدمها أكثر من وحدة في السيرفر.
/**
 * @fileoverview أدوات التنسيق الآمن للتواريخ والأرقام (Safe Formatting Utilities).
 *
 * توفر دوال حتمية لتحويل التواريخ والقيم الرقمية بأمان ومنع انهيار الخادم (TypeError Crashes)
 * عند ورود قيم غير معرفة أو نصوص غير صالحة أو كائنات Decimal من قاعدة البيانات.
 *
 * Shared Safe Formatting Utilities
 * Prevents TypeError crashes when dates/numbers arrive as strings, nulls, or Decimals.
 */

/**
 * تحويل القيمة المدخلة إلى نص تاريخ بصيغة ISO 8601 بأمان تام مع استخدام التاريخ الحالي كبديل عند الخطأ.
 *
 * @param val القيمة المراد تحويلها (Date، نص، أو غير معرف).
 * @returns نص التاريخ بصيغة ISO.
 */
export function toSafeIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? new Date().toISOString() : val.toISOString();
  }
  if (typeof val === 'string') {
    const d = new Date(val);
    return isNaN(d.getTime()) ? val : d.toISOString();
  }
  return new Date().toISOString();
}

/**
 * تحويل القيمة إلى نص تاريخ بصيغة ISO أو إرجاع null إذا كانت القيمة غير صالحة أو غير متوفرة.
 *
 * @param val القيمة المدخلة.
 * @returns نص التاريخ بصيغة ISO أو null.
 */
export function toSafeIsoOrNull(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? null : val.toISOString();
  }
  if (typeof val === 'string') {
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }
  return null;
}

/**
 * تحويل القيمة إلى رقم عشري بأمان مع توفير قيمة احتياطية عند عدم الصلاحية (NaN / Infinity).
 *
 * @param val القيمة المراد تحويلها.
 * @param fallback القيمة الاحتياطية (افتراضياً 0).
 * @returns الرقم المحول بأمان.
 */
export function toSafeNumber(val: unknown, fallback = 0): number {
  if (val === null || val === undefined || val === '') return fallback;
  const num = Number(val);
  return !Number.isFinite(num) ? fallback : num;
}

// --- Merged from trust-score.util.ts ---
/**
 * قيم التغير (Deltas) المعتمدة لدرجات الثقة بحسب الوقائع التشغيلية.
 */
export const TRUST_SCORE_DELTAS = Object.freeze({
  COMPLETED_STAY_BONUS: 0.05,
  DISPUTE_DAMAGE_PENALTY: -0.75,
  HOST_UNRESPONSIVE_PENALTY: -0.10,
});

/**
 * احتساب درجة الثقة المحدثة مع ضمان بقائها ضمن النطاق المسموح [1.00 إلى 5.00].
 *
 * Computes an updated user trust score bounded strictly within [MIN_TRUST_SCORE, MAX_TRUST_SCORE] (1.00 - 5.00).
 * - Undisputed completed stay: +0.05 bonus
 * - Proven damage / security dispute: -0.75 penalty
 * - Host unresponsiveness / cancellation: -0.10 penalty
 *
 * @param currentScore درجة الثقة الحالية للمستخدم.
 * @param delta قيمة التغير (موجبة للمكافأة أو سالبة للعقوبة).
 * @returns {number} درجة الثقة الجديدة مقربة لمنزلتين عشريتين.
 */
export function calculateUpdatedTrustScore(
  currentScore: number | string | unknown,
  delta: number,
): number {
  const numericCurrent = Number(currentScore);
  const base = Number.isFinite(numericCurrent)
    ? numericCurrent
    : DEFAULT_INITIAL_TRUST_SCORE;
  const safeDelta = Number.isFinite(delta) ? delta : 0;
  const updated = Math.min(
    MAX_TRUST_SCORE,
    Math.max(MIN_TRUST_SCORE, base + safeDelta),
  );
  return Number(updated.toFixed(2));
}
