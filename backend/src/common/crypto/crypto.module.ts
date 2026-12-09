import * as crypto from 'crypto';
import { Global, Injectable, InternalServerErrorException, Module, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

// --- Merged from canonical-hash.util.ts ---
export interface EvidenceFileFingerprint {
  readonly url: string;
  readonly sha256: string;
  readonly fileName?: string;
  readonly mimeType?: string;
  readonly sizeBytes?: number;
  readonly uploadedAtIso?: string;
  readonly uploaderRole?: string;
}

export interface ItemizedDamageClaim {
  readonly itemAr: string;
  readonly estimatedEgp: number;
  readonly notesAr?: string;
}

export type IncidentCategoryCode =
  | 'PROPERTY_DAMAGE'
  | 'CONTRACT_BREACH'
  | 'HANDOVER_ISSUE'
  | 'NOT_AS_DESCRIBED'
  | 'FINANCIAL_CLAIM'
  | 'OTHER';

export const INCIDENT_CATEGORY_LABELS_AR: Record<IncidentCategoryCode, string> = {
  PROPERTY_DAMAGE: 'تلفيات بالعين المؤجرة وممتلكاتها',
  CONTRACT_BREACH: 'إخلال بشروط التعاقد أو قواعد السكن',
  HANDOVER_ISSUE: 'مشكلة في الاستلام أو التسليم أو الامتناع عن الإخلاء',
  NOT_AS_DESCRIBED: 'عدم مطابقة الوحدة للمواصفات المعلنة',
  FINANCIAL_CLAIM: 'نزاع مالي أو مستحقات وتأمين',
  OTHER: 'بلاغ واقعة أخرى مرتبطة بالحجز',
};

export function normalizeIncidentCategory(
  raw?: string | null,
): IncidentCategoryCode {
  const upper = String(raw || '')
    .trim()
    .toUpperCase();
  if (upper in INCIDENT_CATEGORY_LABELS_AR) {
    return upper as IncidentCategoryCode;
  }
  if (upper.includes('DAMAGE') || upper.includes('تلف')) {
    return 'PROPERTY_DAMAGE';
  }
  if (upper.includes('BREACH') || upper.includes('RULE') || upper.includes('مخالف')) {
    return 'CONTRACT_BREACH';
  }
  if (upper.includes('HANDOVER') || upper.includes('CHECK') || upper.includes('تسليم')) {
    return 'HANDOVER_ISSUE';
  }
  if (upper.includes('DESCR') || upper.includes('مواصف')) {
    return 'NOT_AS_DESCRIBED';
  }
  if (upper.includes('FINANC') || upper.includes('DEPOSIT') || upper.includes('مال')) {
    return 'FINANCIAL_CLAIM';
  }
  return 'PROPERTY_DAMAGE';
}

export function getIncidentCategoryLabelAr(raw?: string | null): string {
  return INCIDENT_CATEGORY_LABELS_AR[normalizeIncidentCategory(raw)];
}

/**
 * تسلسل JSON حتمي مرتب المفاتيح لضمان ثبات بصمة SHA-256 عبر كل الاستدعاءات والبيئات.
 */
export function canonicalJsonStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const sortedKeys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${sortedKeys
    .map((k) => `${JSON.stringify(k)}:${canonicalJsonStringify(obj[k])}`)
    .join(',')}}`;
}

export function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function sha256CanonicalJson(payload: Record<string, unknown>): string {
  return sha256Hex(canonicalJsonStringify(payload));
}

/**
 * توليد رقم مرجعي بشري رسمي موحد لملف الواقعة والنزاع بصيغة `RHL-DSP-YYYY-XXXXXXXX`.
 */
export function computeDisputeCaseRef(
  bookingId: string,
  createdAt?: Date | string | null,
): string {
  const dt = createdAt ? new Date(createdAt) : new Date();
  const year = Number.isNaN(dt.getTime()) ? 2026 : dt.getUTCFullYear();
  const shortHex = String(bookingId || '')
    .replace(/[^a-fA-F0-9]/g, '')
    .slice(0, 8)
    .toUpperCase()
    .padEnd(8, '0');
  return `RHL-DSP-${year}-${shortHex}`;
}

/**
 * حساب بصمة العقد الرقمي الحتمية من شروط العقد وأطرافه وتواريخه.
 */
export function computeCanonicalContractHash(params: {
  readonly bookingId: string;
  readonly propertyId: string;
  readonly guestId: string;
  readonly hostId: string;
  readonly checkInDate: string;
  readonly checkOutDate: string;
  readonly grossRentEgp: number;
  readonly securityDepositEgp: number;
}): string {
  return sha256CanonicalJson({
    v: 'RAHAL-CONTRACT-V2',
    bookingId: params.bookingId,
    propertyId: params.propertyId,
    guestId: params.guestId,
    hostId: params.hostId,
    checkInDate: params.checkInDate.slice(0, 10),
    checkOutDate: params.checkOutDate.slice(0, 10),
    grossRentEgp: Number(params.grossRentEgp.toFixed(2)),
    securityDepositEgp: Number(params.securityDepositEgp.toFixed(2)),
  });
}

/**
 * حساب بصمة توقيع وقبول المستأجر أو المالك الحتمية المرتبطة بمعرف المستخدم والعقد ووقت الموافقة.
 */
export function computeAcceptanceSignatureHash(params: {
  readonly role: 'RENTER' | 'OWNER';
  readonly userId: string;
  readonly contractId: string;
  readonly bookingId: string;
  readonly signedAtIso: string;
}): string {
  return sha256CanonicalJson({
    v: 'RAHAL-ACCEPTANCE-V2',
    role: params.role,
    userId: params.userId,
    contractId: params.contractId,
    bookingId: params.bookingId,
    signedAtIso: params.signedAtIso,
  });
}

/**
 * حساب بصمة حزمة الأدلة والواقعة الكاملة (Evidence Bundle Hash) من بصمات الملفات ووصف الواقعة.
 */
export function computeCanonicalEvidenceBundleHash(params: {
  readonly caseRef: string;
  readonly bookingId: string;
  readonly disputeId: string;
  readonly incidentCategory: string;
  readonly description: string;
  readonly evidenceFileHashes: readonly string[];
  readonly officialPoliceReportNumber?: string | null;
}): string {
  const sortedFileHashes = [...params.evidenceFileHashes]
    .map((h) => String(h || '').trim().toLowerCase())
    .filter(Boolean)
    .sort();
  return sha256CanonicalJson({
    v: 'RAHAL-EVIDENCE-BUNDLE-V2',
    caseRef: params.caseRef.trim().toUpperCase(),
    bookingId: params.bookingId.trim(),
    disputeId: params.disputeId.trim(),
    incidentCategory: normalizeIncidentCategory(params.incidentCategory),
    description: params.description.trim(),
    evidenceFileHashes: sortedFileHashes,
    officialPoliceReportNumber:
      (params.officialPoliceReportNumber || '').trim() || null,
  });
}

/**
 * بناء رابط التحقق التشفيري المدمج داخل رمز QR في ملف المحضر PDF.
 */
export function buildVerificationQrUrl(params: {
  readonly caseRef: string;
  readonly bundleHash: string;
  readonly appBaseUrl?: string;
}): string {
  const base = (
    params.appBaseUrl ||
    process.env.APP_PUBLIC_URL ||
    'http://localhost:8080'
  ).replace(/\/+$/, '');
  return `${base}/verify?ref=${encodeURIComponent(params.caseRef)}&hash=${encodeURIComponent(params.bundleHash)}`;
}

// --- Merged from encryption.service.ts ---
/**
 * خدمة التشفير المركزية المعتمدة على معيار AES-256-GCM ودوال HMAC الآمنة.
 */
@Injectable()
export class EncryptionService implements OnModuleDestroy {
  private readonly algorithm = 'aes-256-gcm';
  private readonly ivLength = 12; // 96-bit IV recommended by NIST SP 800-38D for AES-GCM
  private readonly authTagLength = 16; // 128-bit authentication tag
  private readonly masterKey: Buffer;
  private readonly hashPepper: string;

  constructor(private readonly configService: ConfigService) {
    const hexKey = this.configService.getOrThrow<string>('ENCRYPTION_MASTER_KEY');
    if (!/^[0-9a-fA-F]{64}$/.test(hexKey)) {
      throw new Error(
        'ENCRYPTION_MASTER_KEY must be a 64-character hex string (256 bits) for AES-256-GCM.',
      );
    }
    this.masterKey = Buffer.from(hexKey, 'hex');
    this.hashPepper = this.configService.getOrThrow<string>('HASH_PEPPER_SECRET');
  }

  private readonly decryptCache = new Map<string, string>();
  private readonly hashCache = new Map<string, string>();
  private readonly MAX_CACHE_SIZE = 1000;

  /**
   * تخزين مؤقت محدد السعة لتسريع عمليات التشفير والهاش المتكررة.
   */
  private setBoundedCache(cache: Map<string, string>, key: string, val: string): void {
    if (cache.size >= this.MAX_CACHE_SIZE) {
      const firstKey = cache.keys().next().value;
      if (firstKey !== undefined) cache.delete(firstKey);
    }
    cache.set(key, val);
  }

  /**
   * تفريغ الذاكرة المؤقتة وتصفير مفتاح التشفير من الذاكرة العشوائية (RAM) عند إيقاف تشغيل الخادم.
   *
   * Securely wipes the master key buffer from process RAM upon module shutdown
   * to eliminate cryptographic key remanence.
   */
  onModuleDestroy(): void {
    this.decryptCache.clear();
    this.hashCache.clear();
    if (this.masterKey && Buffer.isBuffer(this.masterKey)) {
      this.masterKey.fill(0);
    }
  }

  /**
   * تشفير البيانات الحساسة باستخدام خوارزمية AES-256-GCM الموثقة مع متجه ابتدائي عشوائي 96 بت.
   * الصيغة الناتجة: `<iv_hex>:<auth_tag_hex>:<ciphertext_hex>`
   *
   * Encrypts sensitive plaintext (such as exact property street address or vault keys)
   * using authenticated AES-256-GCM.
   * Format: `<iv_hex>:<auth_tag_hex>:<ciphertext_hex>`
   *
   * @param plainText النص المراد تشفيره.
   * @returns النص المشفر ثلاثي الأجزاء.
   */
  encrypt(plainText: string): string {
    if (typeof plainText !== 'string' || plainText.length === 0) {
      throw new InternalServerErrorException('Cannot encrypt empty or non-string payload');
    }

    const iv = crypto.randomBytes(this.ivLength);
    const cipher = crypto.createCipheriv(this.algorithm, this.masterKey, iv);

    const ciphertext = Buffer.concat([
      cipher.update(plainText, 'utf8'),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();

    return `${iv.toString('hex')}:${authTag.toString('hex')}:${ciphertext.toString('hex')}`;
  }

  /**
   * دالة مساعدة مطابقة لتشفير النصوص والعناوين الدقيقة للعقارات.
   *
   * Alias for encrypt() used for encrypting exact street addresses.
   */
  encryptText(plainText: string): string {
    return this.encrypt(plainText);
  }

  /**
   * فك تشفير البيانات المشفرة بـ AES-256-GCM والتحقق من سلامة وسم التوثيق لمنع التلاعب.
   *
   * Decrypts an AES-256-GCM payload formatted as `<iv_hex>:<auth_tag_hex>:<ciphertext_hex>`
   * Verifies the 128-bit authentication tag to prevent tampering.
   *
   * @param encryptedPayload النص المشفر ثلاثي الأجزاء.
   * @returns النص الأصلي بعد فك التشفير.
   */
  decrypt(encryptedPayload: string): string {
    if (!encryptedPayload || typeof encryptedPayload !== 'string') {
      throw new InternalServerErrorException(
        'Invalid AES-256-GCM encrypted payload: value is empty',
      );
    }

    const cached = this.decryptCache.get(encryptedPayload);
    if (cached !== undefined) {
      return cached;
    }

    const parts = encryptedPayload.split(':');
    if (parts.length !== 3) {
      throw new InternalServerErrorException(
        'Invalid AES-256-GCM encrypted payload format',
      );
    }

    const [ivHex, authTagHex, cipherTextHex] = parts;
    if (
      !/^[0-9a-fA-F]+$/.test(ivHex) ||
      !/^[0-9a-fA-F]+$/.test(authTagHex) ||
      !/^[0-9a-fA-F]+$/.test(cipherTextHex)
    ) {
      throw new InternalServerErrorException(
        'Malformed AES-256-GCM encrypted payload: non-hex characters detected',
      );
    }

    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');
    const cipherText = Buffer.from(cipherTextHex, 'hex');

    if (iv.length !== this.ivLength || authTag.length !== this.authTagLength) {
      throw new InternalServerErrorException(
        'Invalid AES-256-GCM IV or authentication tag length',
      );
    }

    try {
      const decipher = crypto.createDecipheriv(this.algorithm, this.masterKey, iv);
      decipher.setAuthTag(authTag);

      const decrypted = Buffer.concat([
        decipher.update(cipherText),
        decipher.final(),
      ]);

      const result = decrypted.toString('utf8');
      this.setBoundedCache(this.decryptCache, encryptedPayload, result);
      return result;
    } catch {
      throw new InternalServerErrorException(
        'Failed to decrypt payload: integrity check (GCM auth tag) failed',
      );
    }
  }

  /**
   * دالة مساعدة لفك تشفير العنوان الدقيق للعقار بعد تأكيد الحجز وإيداع الضمان.
   *
   * Alias for decrypt() used for decrypting exact street addresses after booking confirmation.
   */
  decryptText(encryptedPayload: string): string {
    return this.decrypt(encryptedPayload);
  }

  /**
   * توليد قيمة تجزئة حتمية باستخدام HMAC-SHA256 والفلفل السري للمنصة.
   * تستخدم لحفظ أرقام بطاقات الرقم القومي المصرية بصورة غير قابلة للاسترجاع مع منع التكرار.
   *
   * Computes a deterministic HMAC-SHA256 hash using the platform pepper secret.
   * Used for hashing 14-digit Egyptian National IDs to enforce zero-duplicate accounts
   * without storing raw National IDs in plaintext.
   *
   * @param value القيمة المدخلة المراد تشفيرها وتجزئتها.
   * @returns البصمة المشفرة بصيغة Hexadecimal.
   */
  hashWithPepper(value: string): string {
    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new InternalServerErrorException('Cannot hash empty value with pepper');
    }
    const normalized = value.trim();
    const cached = this.hashCache.get(normalized);
    if (cached !== undefined) {
      return cached;
    }
    const hash = crypto
      .createHmac('sha256', this.hashPepper)
      .update(normalized, 'utf8')
      .digest('hex');
    this.setBoundedCache(this.hashCache, normalized, hash);
    return hash;
  }

  /**
   * حساب الهاش المشفر القياسي SHA-256.
   * يُستخدم للتوقيع الرقمي لعقود الإيجار، وتجزئة رموز OTP، وسجلات التدقيق غير القابلة للتعديل.
   *
   * Computes a standard cryptographic SHA-256 hex digest.
   * Used for immutable Digital Contract signatures, OTP secret hashing, and audit trails.
   *
   * @param payload البيانات المراد تجزئتها (نص أو بافر).
   * @returns بصمة الهاش بطول 64 حرفاً.
   */
  sha256(payload: string | Buffer): string {
    return crypto.createHash('sha256').update(payload).digest('hex');
  }

  /**
   * مقارنة سلسلتين مشفرتين في زمن ثابت لمنع هجمات التوقيت الجانبية (Timing Attacks).
   *
   * Constant-time comparison to prevent timing side-channel attacks.
   * Hashes both inputs to a fixed 256-bit digest prior to comparison to eliminate
   * early-exit timing leaks based on string length.
   *
   * @param hashA البصمة الأولى.
   * @param hashB البصمة الثانية.
   * @returns صواب إذا تطابقت البصمتان تماماً.
   */
  timingSafeEqualHex(hashA: string, hashB: string): boolean {
    if (typeof hashA !== 'string' || typeof hashB !== 'string') {
      return false;
    }
    const digestA = crypto.createHash('sha256').update(hashA).digest();
    const digestB = crypto.createHash('sha256').update(hashB).digest();
    const isEqual = crypto.timingSafeEqual(digestA, digestB);
    return isEqual && hashA === hashB;
  }
}

// --- Merged from crypto.module.ts ---
/**
 * الوحدة العالمية لخدمات التشفير (Global Cryptographic Module).
 *
 * تصدر `EncryptionService` وتتيحه لجميع وحدات التطبيق دون الحاجة لإعادة استيراده في كل وحدة.
 *
 * Global cryptographic module providing authenticated AES-256-GCM encryption,
 * deterministic HMAC-SHA256 peppered hashing, and constant-time verification primitives.
 */
@Global()
@Module({
  providers: [EncryptionService],
  exports: [EncryptionService],
})
export class CryptoModule {}
