import { Global, Injectable, Logger, Module, OnModuleInit, Optional } from '@nestjs/common';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { AppDomainException } from '../exceptions/app-domain.exception';
import { CloudStorageService } from './cloud-storage.service';

export { CloudStorageService } from './cloud-storage.service';
export type { CloudStorageFolder, CloudUploadOptions, CloudUploadResult } from './cloud-storage.service';

// --- Merged from disk-storage.service.ts ---
const ALLOWED_IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif']);
const ALLOWED_VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mov', 'm4v', 'avi', 'mkv']);
const MAX_MEDIA_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB max per uploaded image
const MAX_VIDEO_UPLOAD_MB = Math.max(
  100,
  Number(process.env.MAX_VIDEO_UPLOAD_MB) || 500,
);
const MAX_VIDEO_FILE_SIZE_BYTES = MAX_VIDEO_UPLOAD_MB * 1024 * 1024; // 500 MB default for videos

function detectVideoExtension(buffer: Buffer, fallbackExt = 'mp4'): string {
  if (buffer.length >= 12) {
    // MP4 / MOV / M4V: 'ftyp' at offset 4
    if (
      buffer[4] === 0x66 &&
      buffer[5] === 0x74 &&
      buffer[6] === 0x79 &&
      buffer[7] === 0x70
    ) {
      const brand = buffer.subarray(8, 12).toString('ascii');
      return brand === 'qt  ' ? 'mov' : 'mp4';
    }
    // WebM / MKV (EBML): 1A 45 DF A3
    if (
      buffer[0] === 0x1a &&
      buffer[1] === 0x45 &&
      buffer[2] === 0xdf &&
      buffer[3] === 0xa3
    ) {
      return fallbackExt === 'mkv' ? 'mkv' : 'webm';
    }
    // AVI: RIFF....AVI
    if (
      buffer[0] === 0x52 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x46 &&
      buffer[8] === 0x41 &&
      buffer[9] === 0x56 &&
      buffer[10] === 0x49
    ) {
      return 'avi';
    }
  }
  return ALLOWED_VIDEO_EXTENSIONS.has(fallbackExt) ? fallbackExt : 'mp4';
}

function detectStrictVideoExtension(buffer: Buffer): string {
  if (buffer.length >= 12) {
    if (
      buffer[4] === 0x66 &&
      buffer[5] === 0x74 &&
      buffer[6] === 0x79 &&
      buffer[7] === 0x70
    ) {
      const brand = buffer.subarray(8, 12).toString('ascii');
      return brand === 'qt  ' ? 'mov' : 'mp4';
    }
    if (
      buffer[0] === 0x1a &&
      buffer[1] === 0x45 &&
      buffer[2] === 0xdf &&
      buffer[3] === 0xa3
    ) {
      return 'webm';
    }
    if (
      buffer[0] === 0x52 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x46 &&
      buffer[8] === 0x41 &&
      buffer[9] === 0x56 &&
      buffer[10] === 0x49
    ) {
      return 'avi';
    }
  }
  throw AppDomainException.badRequest({
    errorCode: 'INVALID_VIDEO_MAGIC_BYTES',
    messageAr: 'محتوى الفيديو المرفوع غير صالح أو تالف',
    messageEn: 'Uploaded video buffer does not match supported video magic bytes',
    moduleName: 'storage',
    useCaseName: 'detectStrictVideoExtension',
  });
}

/**
 * اكتشاف امتداد الصورة الحقيقي من البايتات الأولى (Magic Bytes) لضمان حفظها بصيغتها الأصلية دون تعديل.
 */
function detectImageExtension(buffer: Buffer, fallbackExt = 'jpg'): string {
  if (buffer.length >= 8) {
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    ) {
      return 'png';
    }
    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return 'jpg';
    }
    // GIF: GIF87a / GIF89a
    if (
      buffer[0] === 0x47 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x38
    ) {
      return 'gif';
    }
    // WebP: RIFF....WEBP
    if (
      buffer.length >= 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP'
    ) {
      return 'webp';
    }
    if (buffer.length >= 12 && buffer.toString('ascii', 4, 12) === 'ftypavif') {
      return 'avif';
    }
  }
  throw AppDomainException.badRequest({
    errorCode: 'INVALID_IMAGE_MAGIC_BYTES',
    messageAr: 'محتوى الصورة المرفوعة غير صالح أو مزيف',
    messageEn: 'Uploaded image buffer does not match supported image magic bytes',
    moduleName: 'storage',
    useCaseName: 'detectImageExtension',
  });
}

@Injectable()
export class DiskStorageService implements OnModuleInit {
  private readonly logger = new Logger(DiskStorageService.name);
  public readonly uploadsRootDir = path.resolve(
    process.env.UPLOADS_DIR || path.resolve(process.cwd(), 'uploads'),
  );
  public readonly propertiesUploadDir = path.resolve(
    this.uploadsRootDir,
    'properties',
  );
  public readonly privateStorageRootDir = path.resolve(
    process.env.PRIVATE_STORAGE_DIR ||
      path.resolve(process.cwd(), 'private_storage'),
  );
  public readonly privateKycDir = path.resolve(
    this.privateStorageRootDir,
    'kyc',
  );

  constructor(
    @Optional() private readonly cloudStorage?: CloudStorageService,
  ) {}

  isCloudStorageEnabled(): boolean {
    return Boolean(this.cloudStorage?.isEnabled());
  }

  /**
   * تهيئة المجلدات اللازمة لرفع وسائط العقارات ووثائق KYC وإنشاء الصور التوضيحية الافتراضية.
   */
  async onModuleInit(): Promise<void> {
    await fs.promises.mkdir(this.propertiesUploadDir, { recursive: true });
    await fs.promises.mkdir(this.privateKycDir, { recursive: true });
    const defaultPropPath = path.join(
      this.propertiesUploadDir,
      'default-property.jpg',
    );
    if (!fs.existsSync(defaultPropPath)) {
      // Tiny valid 1x1 JPEG placeholder so legacy fallback references never return 404
      const tinyJpeg = Buffer.from(
        '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
        'base64',
      );
      await fs.promises.writeFile(defaultPropPath, tinyJpeg);
    }
    this.logger.log(
      `DiskStorageService initialized at ${this.propertiesUploadDir} (Private KYC at ${this.privateKycDir})`,
    );
  }

  getPropertiesUploadDir(): string {
    return this.propertiesUploadDir;
  }

  /**
   * حفظ فيديو معاينة الوحدة السكنية بصيغته الأصلية وبسقف حجم كبير (500 ميجابايت افتراضياً).
   */
  async persistPropertyVideo(
    input: string | Buffer,
    rawPrefix = 'video',
  ): Promise<string> {
    const prefix = rawPrefix.replace(/[^a-zA-Z0-9_-]/g, '') || 'video';

    if (Buffer.isBuffer(input)) {
      if (input.length > MAX_VIDEO_FILE_SIZE_BYTES) {
        throw AppDomainException.badRequest({
          errorCode: 'VIDEO_FILE_TOO_LARGE',
          messageAr: `حجم الفيديو يتجاوز الحد الأقصى المسموح به (${MAX_VIDEO_UPLOAD_MB} ميجابايت)`,
          messageEn: `Uploaded video exceeds maximum ${MAX_VIDEO_UPLOAD_MB}MB limit`,
          moduleName: 'storage',
          useCaseName: 'persistPropertyVideo',
        });
      }
      const ext = detectVideoExtension(input);
      const baseId = `${prefix}-${crypto.randomUUID()}`;
      if (this.cloudStorage?.isEnabled()) {
        const uploaded = await this.cloudStorage.uploadBuffer(input, {
          folder: 'rahal/properties',
          publicId: baseId,
          resourceType: 'auto',
        });
        return uploaded.secureUrl;
      }
      const fileName = `${baseId}.${ext}`;
      const absPath = path.join(this.propertiesUploadDir, fileName);
      await fs.promises.writeFile(absPath, input);
      return `/uploads/properties/${fileName}`;
    }

    const trimmed = (input || '').trim();
    if (!trimmed) {
      return '/uploads/properties/default-video.mp4';
    }
    const localVideoMatch = trimmed.match(
      /^https?:\/\/[^/]+(\/uploads\/properties\/[a-zA-Z0-9._-]+)$/i,
    );
    if (localVideoMatch) {
      return localVideoMatch[1];
    }
    if (
      (trimmed.startsWith('/uploads/properties/') && !trimmed.includes('..')) ||
      trimmed.startsWith('https://') ||
      (process.env.NODE_ENV !== 'production' && trimmed.startsWith('http://'))
    ) {
      return trimmed;
    }

    const videoDataUri = trimmed.match(
      /^data:video\/([a-zA-Z0-9+.-]+);base64,(.+)$/i,
    );
    if (!videoDataUri) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_VIDEO_URI',
        messageAr: 'رابط أو صيغة الفيديو غير صالحة',
        messageEn: 'Invalid video URL or data URI',
        moduleName: 'storage',
        useCaseName: 'persistPropertyVideo',
      });
    }
    const buffer = Buffer.from(videoDataUri[2], 'base64');
    if (buffer.length > MAX_VIDEO_FILE_SIZE_BYTES) {
      throw AppDomainException.badRequest({
        errorCode: 'VIDEO_FILE_TOO_LARGE',
        messageAr: `حجم الفيديو يتجاوز الحد الأقصى المسموح به (${MAX_VIDEO_UPLOAD_MB} ميجابايت)`,
        messageEn: `Uploaded video exceeds maximum ${MAX_VIDEO_UPLOAD_MB}MB limit`,
        moduleName: 'storage',
        useCaseName: 'persistPropertyVideo',
      });
    }
    const finalExt = detectStrictVideoExtension(buffer);
    const baseId = `${prefix}-${crypto.randomUUID()}`;
    if (this.cloudStorage?.isEnabled()) {
      const uploaded = await this.cloudStorage.uploadBuffer(buffer, {
        folder: 'rahal/properties',
        publicId: baseId,
        resourceType: 'auto',
      });
      return uploaded.secureUrl;
    }
    const fileName = `${baseId}.${finalExt}`;
    const absPath = path.join(this.propertiesUploadDir, fileName);
    await fs.promises.writeFile(absPath, buffer);
    return `/uploads/properties/${fileName}`;
  }

  /**
   * حفظ وثائق التحقق من الهوية (صورة البطاقة، سيلفي الكاميرا الحية) في مجلد خاص معزول أمنياً.
   * لا يمكن الوصول لهذه الملفات عبر الروابط الثابتة المباشرة لحماية خصوصية بيانات المستخدمين.
   *
   * Persists sensitive KYC documents (national ID, live camera frames) in isolated private storage
   * (never served statically by express).
   *
   * @param input مسار الملف أو بيانات Base64 أو كائن Buffer.
   * @param rawPrefix بادئة اسم الملف المميزة.
   * @param userId معرف المستخدم صاحب الوثيقة.
   * @returns المسار النسبي الآمن للوثيقة.
   */
  async persistPrivateKycDocument(
    input: string | Buffer,
    rawPrefix = 'kyc',
    userId?: string,
  ): Promise<string> {
    const cleanPrefix = rawPrefix.replace(/[^a-zA-Z0-9_-]/g, '') || 'kyc';
    const userTag = (userId || 'user').replace(/[^a-zA-Z0-9_-]/g, '');

    let buffer: Buffer;
    let fallbackExt = 'jpg';
    if (Buffer.isBuffer(input)) {
      buffer = input;
    } else {
      const trimmed = (input || '').trim();
      if (!trimmed) {
        return `/api/v1/kyc/documents/default-kyc.jpg`;
      }
      const dataUriMatch = trimmed.match(
        /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/i,
      );
      if (dataUriMatch) {
        fallbackExt = dataUriMatch[1].toLowerCase();
      }
      const base64Payload = dataUriMatch ? dataUriMatch[2] : trimmed;
      buffer = Buffer.from(base64Payload, 'base64');
    }

    if (buffer.length > MAX_MEDIA_FILE_SIZE_BYTES) {
      throw AppDomainException.badRequest({
        errorCode: 'MEDIA_FILE_TOO_LARGE',
        messageAr: 'حجم وثيقة الهوية يتجاوز الحد الأقصى (25 ميجابايت)',
        messageEn: 'KYC document exceeds maximum 25MB limit',
        moduleName: 'storage',
        useCaseName: 'persistPrivateKycDocument',
      });
    }

    const ext = detectImageExtension(buffer, fallbackExt);
    const baseId = `${cleanPrefix}-${userTag}-${crypto.randomUUID()}`;
    if (this.cloudStorage?.isEnabled()) {
      const uploaded = await this.cloudStorage.uploadBuffer(buffer, {
        folder: 'rahal/kyc',
        publicId: baseId,
        resourceType: 'auto',
      });
      return uploaded.secureUrl;
    }
    const fileName = `${baseId}.${ext}`;
    const absPath = path.join(this.privateKycDir, fileName);

    await fs.promises.writeFile(absPath, buffer);
    return `/api/v1/kyc/documents/${fileName}`;
  }

  /**
   * استرجاع المسار الفعلي الكامل لوثيقة KYC على القرص الصلب بعد التحقق من عدم وجود تلاعب بالمسار (Path Traversal).
   *
   * @param fileName اسم الملف المطلوب.
   * @returns المسار المطلق للملف على الخادم أو null في حال عدم وجوده.
   */
  getPrivateKycDocumentPath(fileName: string): string | null {
    const safeName = path.basename(fileName);
    if (
      !/^[a-zA-Z0-9._-]+$/.test(safeName) ||
      safeName === '.' ||
      safeName === '..'
    ) {
      return null;
    }
    const absPath = path.resolve(this.privateKycDir, safeName);
    if (
      absPath.startsWith(this.privateKycDir + path.sep) &&
      fs.existsSync(absPath) &&
      fs.statSync(absPath).isFile()
    ) {
      return absPath;
    }
    return null;
  }

  /**
   * حفظ وسائط وصور العقارات المرفوعة بعد فحص امتدادها وحجمها، وتوليد اسم فريد (UUID) بصيغة jpg/png/webp.
   * يمنع تخزين سلاسل Base64 الضخمة مباشرة في قاعدة بيانات PostgreSQL.
   *
   * Accepts a clean URL, Base64 data URI, or raw Buffer and returns
   * a clean relative URL `/uploads/properties/<filename>`.
   * Never allows Base64 blobs to be persisted inside PostgreSQL.
   *
   * @param input صورة العقار (رابط، بيانات Base64، أو Buffer).
   * @param rawPrefix بادئة اسم الملف.
   * @returns الرابط النسبي للصورة المحفوظة.
   */
  async persistPropertyMedia(
    input: string | Buffer,
    rawPrefix = 'prop',
  ): Promise<string> {
    // Sanitize prefix against path traversal attacks
    const prefix = rawPrefix.replace(/[^a-zA-Z0-9_-]/g, '') || 'prop';

    if (Buffer.isBuffer(input)) {
      if (input.length > MAX_MEDIA_FILE_SIZE_BYTES) {
        throw AppDomainException.badRequest({
          errorCode: 'MEDIA_FILE_TOO_LARGE',
          messageAr: 'حجم الملف يتجاوز الحد الأقصى المسموح به (25 ميجابايت)',
          messageEn: 'Uploaded media file exceeds maximum 25MB limit',
          moduleName: 'storage',
          useCaseName: 'persistPropertyMedia',
        });
      }
      const ext = detectImageExtension(input);
      const baseId = `${prefix}-${crypto.randomUUID()}`;
      if (this.cloudStorage?.isEnabled()) {
        const uploaded = await this.cloudStorage.uploadBuffer(input, {
          folder: this.cloudStorage.resolveFolderForPrefix(prefix),
          publicId: baseId,
          resourceType: 'auto',
        });
        return uploaded.secureUrl;
      }
      const fileName = `${baseId}.${ext}`;
      const absPath = path.join(this.propertiesUploadDir, fileName);
      await fs.promises.writeFile(absPath, input);
      return `/uploads/properties/${fileName}`;
    }

    const trimmed = (input || '').trim();
    if (!trimmed) {
      return '/uploads/properties/default-property.jpg';
    }

    // Normalize absolute local/API URLs back into clean relative /uploads/(properties|evidence|disputes)/... keys
    const localUploadsMatch = trimmed.match(
      /^https?:\/\/[^/]+(\/uploads\/(?:properties|evidence|disputes)\/[a-zA-Z0-9._-]+)$/i,
    );
    if (localUploadsMatch) {
      return localUploadsMatch[1];
    }

    if (
      trimmed.startsWith('/uploads/properties/') ||
      trimmed.startsWith('/uploads/evidence/') ||
      trimmed.startsWith('/uploads/disputes/') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('https://')
    ) {
      return trimmed;
    }

    let ext = 'jpg';
    let base64Payload = trimmed;

    const dataUriMatch = trimmed.match(
      /^data:image\/([a-zA-Z0-9+.-]+);base64,([\s\S]+)$/i,
    );
    if (dataUriMatch) {
      const mimeSub = dataUriMatch[1].toLowerCase();
      ext = mimeSub === 'jpeg' ? 'jpg' : mimeSub;
      base64Payload = dataUriMatch[2].replace(/\s+/g, '');
    } else if (
      trimmed.length < 128 ||
      /\.(jpg|jpeg|png|webp|mp4)$/i.test(trimmed)
    ) {
      if (prefix.startsWith('kyc-front')) {
        return '/uploads/properties/kyc-guest-front.jpg';
      }
      if (prefix.startsWith('kyc-back')) {
        return '/uploads/properties/kyc-guest-back.jpg';
      }
      if (prefix.startsWith('kyc-selfie')) {
        return '/uploads/properties/kyc-guest-selfie.jpg';
      }
      if (prefix.startsWith('kyc-intent')) {
        return '/uploads/properties/kyc-guest-intent.jpg';
      }
      return '/uploads/properties/default-property.jpg';
    }

    if (!ALLOWED_IMAGE_EXTENSIONS.has(ext)) {
      ext = 'jpg';
    }

    const buffer = Buffer.from(base64Payload, 'base64');
    if (buffer.length > MAX_MEDIA_FILE_SIZE_BYTES) {
      throw AppDomainException.badRequest({
        errorCode: 'MEDIA_FILE_TOO_LARGE',
        messageAr: 'حجم الملف يتجاوز الحد الأقصى المسموح به (25 ميجابايت)',
        messageEn: 'Uploaded media file exceeds maximum 25MB limit',
        moduleName: 'storage',
        useCaseName: 'persistPropertyMedia',
      });
    }

    const finalExt = detectImageExtension(buffer, ext);
    const baseId = `${prefix}-${crypto.randomUUID()}`;
    if (this.cloudStorage?.isEnabled()) {
      const uploaded = await this.cloudStorage.uploadBuffer(buffer, {
        folder: this.cloudStorage.resolveFolderForPrefix(prefix),
        publicId: baseId,
        resourceType: 'auto',
      });
      return uploaded.secureUrl;
    }
    const fileName = `${baseId}.${finalExt}`;
    const absPath = path.join(this.propertiesUploadDir, fileName);
    await fs.promises.writeFile(absPath, buffer);
    return `/uploads/properties/${fileName}`;
  }

  /**
   * حفظ دفعة من وسائط العقارات بشكل متزامن وبحد أقصى 8 صور في الطلب الواحد.
   *
   * Concurrently persists multiple media items using Promise.all with a maximum batch limit of 8.
   */
  async persistPropertyMediaBatch(
    inputs: string[],
    prefix = 'prop',
  ): Promise<string[]> {
    const cleaned = (inputs || []).slice(0, 8);
    if (cleaned.length === 0) {
      return ['/uploads/properties/default-property.jpg'];
    }
    return Promise.all(
      cleaned.map((item) => this.persistPropertyMedia(item, prefix)),
    );
  }

  /**
   * الحذف الآمن لملف الوسائط من القرص الصلب عند حذف العقار أو إلغاء المعاملة مع حماية الصور الافتراضية.
   *
   * Securely deletes an uploaded file from disk when a property is deleted
   * or a transaction is aborted to prevent storage bloat.
   */
  async deleteUploadedMedia(relativeUrl: string): Promise<boolean> {
    if (!relativeUrl) {
      return false;
    }
    if (this.cloudStorage?.isEnabled() && this.cloudStorage.isCloudinaryUrl(relativeUrl)) {
      return this.cloudStorage.deleteByUrl(relativeUrl);
    }
    if (!relativeUrl.startsWith('/uploads/properties/')) {
      return false;
    }
    const fileName = path.basename(relativeUrl);
    if (
      fileName === 'default-property.jpg' ||
      !/^[a-zA-Z0-9._-]+$/.test(fileName)
    ) {
      return false;
    }
    const absPath = path.resolve(this.propertiesUploadDir, fileName);
    if (!absPath.startsWith(this.propertiesUploadDir + path.sep)) {
      return false;
    }
    try {
      await fs.promises.unlink(absPath);
      return true;
    } catch (err: any) {
      if (err?.code !== 'ENOENT') {
        this.logger.warn(
          `Failed to unlink uploaded media ${fileName}: ${err?.message || String(err)}`,
        );
      }
      return false;
    }
  }
}

// --- Merged from storage.module.ts ---
/**
 * الوحدة العالمية لإدارة وسائط وتخزين الملفات (Storage Module).
 *
 * تتيح الوصول لخدمة التخزين في أي وحدة بالنظام دون الحاجة لإعادة استيرادها محلياً.
 *
 * Global storage module providing non-blocking file-system persistence,
 * Base64 payload sanitization, path traversal defenses, and media lifecycle management.
 */
@Global()
@Module({
  providers: [CloudStorageService, DiskStorageService],
  exports: [CloudStorageService, DiskStorageService],
})
export class StorageModule {}
