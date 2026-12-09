import * as crypto from 'crypto';
import { AppDomainException } from '../../common/exceptions/app-domain.exception';
import { HttpStatus, Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { AuditLog, Booking, BookingInquiry, BookingStatus, ContractTemplate, ContractTemplateStatus, CsrContribution, DepositClaim, DigitalContract, Dispute, DisputeResolutionType, KycVerification, LedgerEntry, PayoutRequest, PlatformFinancialConfig, Prisma, PromoCoupon, Property, PropertyImage, User, UserRole, WalletDepositRequest } from '@prisma/client';
import { DEFAULT_PROPERTY_IMAGE_KEY, TRUST_SCORE_DELTAS, assertValidDateRange, buildNormalizedHaystack, formatCairoDateTimeAr, inspectInquiryChatMessage, maskInquiryChatMessage, maskPhoneNumber, matchesSmartQuery, resolvePublicAssetUrl, toSafeIso, toSafeIsoOrNull, toSafeNumber } from '../../common/utils/common.utils';
import { BOOKING_SOFT_LOCK_TTL_MINUTES, CSR_DISCOUNT_RATE, DEFAULT_FINANCIAL_CONFIG, DEFAULT_LEGAL_CONTRACT_CLAUSES, PLATFORM_COMMISSION_RATE, PlatformFinancialConfigSnapshot, PromoCouponSnapshot, resolveEffectiveAdminPermissions } from '../../common/constants/platform.constants';
import { EncryptionService, buildVerificationQrUrl, computeCanonicalEvidenceBundleHash, computeDisputeCaseRef, getIncidentCategoryLabelAr, normalizeIncidentCategory } from '../../common/crypto/crypto.module';
import { evaluateAudienceLiabilityRequirement, normalizeTargetAudience } from '../member_2_properties_discovery/properties_discovery.service';
import { DiskStorageService } from '../../common/storage/storage.module';
import { ReleaseEscrowUseCase } from '../member_5_wallet_disputes_verify/wallet_disputes_verify.service';
import { BOOKING_REPOSITORY_PORT, BookingNotFoundException, BookingOwnershipException, IBookingRepository, InvalidBookingStateException, InvalidHandshakeTokenException, SerializedBookingDto, serializeBookingRecord } from '../member_3_bookings_engine/bookings_engine.service';
import { ADMIN_REPOSITORY_PORT, IAdminRepository } from '../member_6_admin_governance/admin_governance.service';

// --- Merged from inquiries.service.ts ---

// --- Merged from inquiry-domain.exception.ts ---
/**
 * استثناء يُرمى عند انتهاك جدار الحماية الأمني ومحاولة تبادل أرقام الهواتف أو وسائل الدفع الخارجية.
 */
export class InquirySanitizerViolationException extends AppDomainException {
  constructor(violations: string[], useCaseName: string) {
    super({
      statusCode: HttpStatus.BAD_REQUEST,
      errorCode: 'INQUIRY_CONTACT_LEAK_BLOCKED',
      messageAr:
        'تم حظر الرسالة أمنياً: يُمنع تبادل أرقام الهواتف أو حسابات التواصل الخارجي (واتساب/كاش) قبل تأكيد الحجز رسمياً عبر نظام الضمان',
      messageEn: `Inquiry message blocked by security firewall: ${violations.join('; ')}`,
      moduleName: 'inquiries',
      useCaseName,
    });
  }
}

/**
 * استثناء يُرمى عند محاولة إرسال استفسار حول عقار غير مسجل بقاعدة البيانات.
 */
export class InquiryPropertyNotFoundException extends AppDomainException {
  constructor(useCaseName: string) {
    super({
      statusCode: HttpStatus.NOT_FOUND,
      errorCode: 'INQUIRY_PROPERTY_NOT_FOUND',
      messageAr: 'الوحدة السكنية المراد الاستفسار عنها غير موجودة',
      messageEn: 'Property not found for inquiry chat',
      moduleName: 'inquiries',
      useCaseName,
    });
  }
}

/**
 * استثناء يُرمى عندما يكون معرف المستخدم المستلم مفقوداً في طلب المراسلة.
 */
export class InquiryReceiverRequiredException extends AppDomainException {
  constructor(useCaseName: string) {
    super({
      statusCode: HttpStatus.BAD_REQUEST,
      errorCode: 'INQUIRY_RECEIVER_REQUIRED',
      messageAr: 'معرف المستلم مطلوب لبدء المحادثة أو الرد عليها',
      messageEn: 'Receiver user ID is required to route the inquiry message',
      moduleName: 'inquiries',
      useCaseName,
    });
  }
}

// --- Merged from inquiry.repository.port.ts ---
/** رمز حقن التبعيات لمستودع الاستفسارات */
export const INQUIRY_REPOSITORY_PORT = Symbol('INQUIRY_REPOSITORY_PORT');

/** نوع رسالة الاستفسار متضمنة بيانات المستخدم المرسل والمستلم والوحدة السكنية */
export type InquiryWithUsers = BookingInquiry & {
  sender: User;
  receiver: User;
  property?: Property | null;
};

/** معلمات حفظ استفسار جديد */
export interface CreateInquiryParams {
  readonly propertyId: string;
  readonly senderId: string;
  readonly receiverId: string;
  readonly messageText: string;
  readonly isSanitized: boolean;
  readonly isFlagged: boolean;
  readonly flaggedReason?: string;
  readonly source?: 'INQUIRY_CHAT' | 'PUBLIC_COMMENT';
}

export interface RecordSecurityChatAlertParams {
  readonly inquiryId: string;
  readonly propertyId: string;
  readonly senderId: string;
  readonly messageText: string;
  readonly violations: string[];
  readonly source: 'INQUIRY_CHAT' | 'PUBLIC_COMMENT';
}

/**
 * واجهة مستودع الاستفسارات والدردشة المسبقة.
 */
export interface IInquiryRepository {
  /**
   * البحث عن معرف المضيف المالك لعقار معين.
   */
  findPropertyHostId(propertyId: string): Promise<string | null>;

  /**
   * إنشاء وحفظ رسالة استفسار جديدة.
   */
  createInquiry(data: CreateInquiryParams): Promise<InquiryWithUsers>;

  /**
   * توثيق تنبيه أمني للإدارة عند محاولة تسريب بيانات تواصل أو روابط خارجية.
   */
  recordSecurityChatViolationAlert?(
    params: RecordSecurityChatAlertParams,
  ): Promise<void>;

  /**
   * سرد رسائل الاستفسار الخاصة بعقار محدد، مع إمكانية الفلترة بمشارك معين.
   */
  listByProperty(
    propertyId: string,
    participantUserId?: string,
  ): Promise<InquiryWithUsers[]>;

  /**
   * سرد كافة رسائل الاستفسارات الواردة لمضيف معين عبر جميع عقاراته.
   */
  listByHost(hostId: string): Promise<InquiryWithUsers[]>;
}

// --- Merged from list-host-inquiries.use-case.ts ---
/**
 * كائن نقل بيانات الاستفسار بعد المعالجة وتنسيق التواريخ والأسماء.
 */
export interface SerializedInquiryDto {
  readonly id: string;
  readonly propertyId: string;
  readonly propertyTitle: string;
  readonly propertyTitleAr: string;
  readonly senderId: string;
  readonly senderName: string;
  readonly senderRole: string;
  readonly receiverId: string;
  readonly receiverName: string;
  readonly messageText: string;
  readonly isSanitized: boolean;
  readonly isFlagged: boolean;
  readonly flaggedReason: string | null;
  readonly createdAt: string;
}

/**
 * خدمة حالة الاستخدام لجلب رسائل الاستفسار الواردة للمضيف.
 */
@Injectable()
export class ListHostInquiriesUseCase {
  constructor(
    @Inject(INQUIRY_REPOSITORY_PORT)
    private readonly inquiryRepository: IInquiryRepository,
  ) {}

  /**
   * تنفيذ استعلام كافة رسائل الاستفسار الخاصة بمضيف معين.
   * @param hostId معرف المضيف
   * @returns قائمة برسائل الاستفسار المنسقة
   */
  async execute(hostId: string): Promise<SerializedInquiryDto[]> {
    const cleanHostId = hostId?.trim();
    if (!cleanHostId || cleanHostId === 'ALL') {
      return [];
    }

    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        cleanHostId,
      );

    if (!isUuid) {
      return [];
    }

    const rows = await this.inquiryRepository.listByHost(cleanHostId);
    return (rows || []).map((row) => {
      const rawRole = String(row.sender?.role || 'GUEST').toUpperCase();
      const senderRole =
        rawRole === 'HOST'
          ? 'host'
          : rawRole === 'SUPER_ADMIN'
            ? 'admin'
            : 'guest';
      const propTitle =
        row.property?.title ||
        (row as any).propertyTitle ||
        'وحدة سكنية';
      return {
        id: row.id,
        propertyId: row.propertyId,
        propertyTitle: propTitle,
        propertyTitleAr: propTitle,
        senderId: row.senderId,
        senderName: row.sender?.fullName || 'مستخدم',
        senderRole,
        receiverId: row.receiverId,
        receiverName: row.receiver?.fullName || 'مستضيف',
        messageText: row.isFlagged
          ? '[رسالة محظورة أمنياً لاحتوائها على بيانات تواصل خارجية]'
          : row.messageText,
        isSanitized: row.isSanitized,
        isFlagged: row.isFlagged,
        flaggedReason: row.flaggedReason,
        createdAt: toSafeIso(row.createdAt),
      };
    });
  }
}

// --- Merged from list-property-inquiries.use-case.ts ---
/**
 * خدمة حالة الاستخدام لجلب رسائل الاستفسار الخاصة بعقار معين مع عزل محادثات النزلاء.
 */
@Injectable()
export class ListPropertyInquiriesUseCase {
  constructor(
    @Inject(INQUIRY_REPOSITORY_PORT)
    private readonly inquiryRepository: IInquiryRepository,
  ) {}

  /**
   * تنفيذ جلب قائمة الاستفسارات وتطبيق ضوابط الرؤية والخصوصية للمحادثة.
   * @param propertyId معرف العقار
   * @param participantUserId معرف المستخدم المشارك (اختياري)
   * @param requesterUserId معرف المستخدم مقدم الطلب
   * @param requesterRole دور المستخدم مقدم الطلب
   * @returns قائمة بالرسائل المنسقة
   * @throws {AppDomainException} في حال عدم صحة معرف العقار
   */
  async execute(
    propertyId: string,
    participantUserId?: string,
    requesterUserId?: string,
    requesterRole?: UserRole,
  ): Promise<SerializedInquiryDto[]> {
    const cleanPropertyId = propertyId?.trim();
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        cleanPropertyId,
      );

    if (!isUuid) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'INVALID_PROPERTY_ID_FORMAT',
        messageAr: 'معرف العقار غير صالح',
        messageEn: 'Property ID format is invalid',
        moduleName: 'inquiries',
        useCaseName: ListPropertyInquiriesUseCase.name,
      });
    }

    const hostId = await this.inquiryRepository.findPropertyHostId(cleanPropertyId);
    const isPropertyOwnerOrAdmin =
      requesterRole === UserRole.SUPER_ADMIN ||
      (Boolean(requesterUserId) && requesterUserId === hostId);

    const effectiveParticipantId = isPropertyOwnerOrAdmin
      ? participantUserId?.trim()
      : requesterUserId?.trim() || participantUserId?.trim();

    const rows = await this.inquiryRepository.listByProperty(
      cleanPropertyId,
      effectiveParticipantId,
    );
    return (rows || []).map((row) => {
      const rawRole = String(row.sender?.role || 'GUEST').toUpperCase();
      const senderRole =
        rawRole === 'HOST'
          ? 'host'
          : rawRole === 'SUPER_ADMIN'
            ? 'admin'
            : 'guest';
      const propTitle =
        row.property?.title ||
        (row as any).propertyTitle ||
        'وحدة سكنية';
      return {
        id: row.id,
        propertyId: row.propertyId,
        propertyTitle: propTitle,
        propertyTitleAr: propTitle,
        senderId: row.senderId,
        senderName: row.sender?.fullName || 'مستأجر',
        senderRole,
        receiverId: row.receiverId,
        receiverName: row.receiver?.fullName || 'مستضيف',
        messageText: row.isFlagged
          ? '[رسالة محظورة أمنياً لاحتوائها على بيانات تواصل خارجية]'
          : row.messageText,
        isSanitized: row.isSanitized,
        isFlagged: row.isFlagged,
        flaggedReason: row.flaggedReason,
        createdAt: toSafeIso(row.createdAt),
      };
    });
  }
}

// --- Merged from send-inquiry.use-case.ts ---
/**
 * أمر إرسال استفسار جديد يتضمن العقار والمرسل والمستقبل ونصه.
 */
export interface SendInquiryCommand {
  readonly propertyId: string;
  readonly senderId: string;
  readonly senderRole?: string;
  readonly receiverId?: string;
  readonly messageText: string;
}

/**
 * كائن نقل بيانات نتيجة إرسال الاستفسار وتفاصيل المرسل والمستلم وحالة الأمان.
 */
export interface SentInquiryResultDto {
  readonly id: string;
  readonly propertyId: string;
  readonly propertyTitle: string;
  readonly propertyTitleAr: string;
  readonly senderId: string;
  readonly senderName: string;
  readonly senderRole: string;
  readonly receiverId: string;
  readonly recipientId: string;
  readonly receiverName: string;
  readonly messageText: string;
  readonly isSanitized: boolean;
  readonly isFlagged: boolean;
  readonly createdAt: string;
}

/**
 * خدمة حالة الاستخدام لإرسال الاستفسارات والتحقق الأمني من محتواها في منصة رحال.
 */
@Injectable()
export class SendInquiryUseCase {
  constructor(
    @Inject(INQUIRY_REPOSITORY_PORT)
    private readonly inquiryRepository: IInquiryRepository,
  ) {}

  /**
   * تنفيذ إرسال الاستفسار والتحقق من جدار الحماية ضد تسريب بيانات الاتصال.
   * @param params أمر إرسال الاستفسار
   * @returns تفاصيل الاستفسار المنشأ بنجاح
   * @throws {AppDomainException} عند خطأ صيغة المعرف أو فراغ الرسالة
   * @throws {InquiryPropertyNotFoundException} إذا لم يوجد العقار
   * @throws {InquiryReceiverRequiredException} في حال تعذر تحديد المستلم
   * @throws {InquirySanitizerViolationException} عند اكتشاف أرقام اتصال أو روابط محظورة
   */
  async execute(params: SendInquiryCommand): Promise<SentInquiryResultDto> {
    const cleanPropertyId = params.propertyId?.trim();
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        cleanPropertyId,
      );

    if (!isUuid) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'INVALID_PROPERTY_ID_FORMAT',
        messageAr: 'معرف العقار غير صالح',
        messageEn: 'Property ID format is invalid',
        moduleName: 'inquiries',
        useCaseName: SendInquiryUseCase.name,
      });
    }

    const hostId = await this.inquiryRepository.findPropertyHostId(cleanPropertyId);
    if (!hostId) {
      throw new InquiryPropertyNotFoundException(SendInquiryUseCase.name);
    }

    let receiverId = params.receiverId?.trim();
    const isSuperAdmin = params.senderRole === 'SUPER_ADMIN';
    if (params.senderId !== hostId && !isSuperAdmin) {
      // Non-host, non-admin senders can only send inquiries to the property's host
      receiverId = hostId;
    } else if (!receiverId) {
      const existingMsgs = await this.inquiryRepository.listByProperty(
        cleanPropertyId,
      );
      const latestGuestMsg = [...existingMsgs]
        .reverse()
        .find((m) => m.senderId !== hostId || m.receiverId !== hostId);

      receiverId = latestGuestMsg
        ? latestGuestMsg.senderId !== hostId
          ? latestGuestMsg.senderId
          : latestGuestMsg.receiverId
        : isSuperAdmin
          ? hostId
          : undefined;

      if (!receiverId) {
        throw new InquiryReceiverRequiredException(SendInquiryUseCase.name);
      }
    }

    if (
      !receiverId ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        receiverId,
      )
    ) {
      throw new InquiryReceiverRequiredException(SendInquiryUseCase.name);
    }

    if (receiverId === params.senderId) {
      throw AppDomainException.badRequest({
        errorCode: 'INQUIRY_SELF_MESSAGE_FORBIDDEN',
        messageAr: 'لا يمكنك إرسال رسالة استفسار لنفسك',
        messageEn: 'Cannot send an inquiry message to yourself',
        moduleName: 'inquiries',
        useCaseName: SendInquiryUseCase.name,
      });
    }

    const cleanMessage = params.messageText?.trim();
    if (!cleanMessage) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'EMPTY_INQUIRY_MESSAGE',
        messageAr: 'نص رسالة الاستفسار مطلوب ولا يمكن أن يكون فارغاً',
        messageEn: 'Inquiry message text cannot be empty',
        moduleName: 'inquiries',
        useCaseName: SendInquiryUseCase.name,
      });
    }

    const inspection = inspectInquiryChatMessage(cleanMessage);
    if (!inspection.isClean) {
      const flaggedRow = await this.inquiryRepository.createInquiry({
        propertyId: cleanPropertyId,
        senderId: params.senderId,
        receiverId,
        messageText: cleanMessage,
        isSanitized: true,
        isFlagged: true,
        flaggedReason: inspection.violations.join('; '),
        source: 'INQUIRY_CHAT',
      });

      await this.inquiryRepository.recordSecurityChatViolationAlert?.({
        inquiryId: flaggedRow.id,
        propertyId: cleanPropertyId,
        senderId: params.senderId,
        messageText: cleanMessage,
        violations: inspection.violations,
        source: 'INQUIRY_CHAT',
      });

      throw new InquirySanitizerViolationException(
        inspection.violations,
        SendInquiryUseCase.name,
      );
    }

    const saved = await this.inquiryRepository.createInquiry({
      propertyId: cleanPropertyId,
      senderId: params.senderId,
      receiverId,
      messageText: cleanMessage,
      isSanitized: true,
      isFlagged: false,
    });

    const rawRole = String(saved.sender?.role || 'GUEST').toUpperCase();
    const senderRole =
      rawRole === 'HOST'
        ? 'host'
        : rawRole === 'SUPER_ADMIN'
          ? 'admin'
          : 'guest';
    const propTitle =
      (saved as any).property?.title ||
      (saved as any).propertyTitle ||
      'وحدة سكنية';

    return {
      id: saved.id,
      propertyId: saved.propertyId,
      propertyTitle: propTitle,
      propertyTitleAr: propTitle,
      senderId: saved.senderId,
      senderName: saved.sender?.fullName || 'مستأجر',
      senderRole,
      receiverId: saved.receiverId,
      recipientId: saved.receiverId,
      receiverName: saved.receiver?.fullName || 'مستضيف',
      messageText: saved.messageText,
      isSanitized: saved.isSanitized,
      isFlagged: saved.isFlagged,
      createdAt: toSafeIso(saved.createdAt),
    };
  }
}

// --- Merged from contracts.service.ts ---

// --- Merged from contract.repository.port.ts ---
/**
 * الرمز التعريفي لحقن تبعية مستودع العقود في حاوية NestJS.
 */
export const CONTRACT_REPOSITORY_PORT = Symbol('CONTRACT_REPOSITORY_PORT');

/**
 * معلمات إصدار قسيمة المسؤولية المجتمعية (CSR Voucher).
 */
export interface IssueCsrVoucherParams {
  /** معرف الحجز المرتبط بالمساهمة */
  readonly bookingId: string;
  /** معرف المستخدم الشريك أو المانح */
  readonly partnerUserId: string;
  /** اسم المؤسسة أو الجهة الشريكة */
  readonly partnerOrganizationName: string;
  /** مبلغ التبرع بالجنيه المصري */
  readonly amountEgp: number;
  /** اسم المستشفى أو الجهة المستفيدة */
  readonly beneficiaryHospital: string;
}

/**
 * نتيجة إصدار قسيمة المسؤولية المجتمعية مع بصمتها التشفيرية.
 */
export interface CsrVoucherResult {
  /** سجل المساهمة المنشأ في قاعدة البيانات */
  readonly contribution: CsrContribution;
  /** البصمة التشفيرية SHA-256 للتحقق من مصداقية القسيمة */
  readonly contractHashSha256: string;
}

export interface ContractClauseItem {
  readonly clauseNumber: string;
  readonly titleAr: string;
  readonly bodyAr: string;
  readonly isMandatory?: boolean;
}

export interface ContractTemplateWithCount extends ContractTemplate {
  readonly _count?: {
    readonly bookings?: number;
    readonly digitalContracts?: number;
  };
}

export interface CreateContractVersionParams {
  readonly title: string;
  readonly lawReferenceAr?: string;
  readonly preambleAr?: string;
  readonly content: readonly ContractClauseItem[];
  readonly effectiveFrom: Date;
  readonly effectiveTo?: Date | null;
  readonly createdByAdminId?: string | null;
  readonly status?: ContractTemplateStatus;
}

export interface UpdateContractVersionParams {
  readonly title?: string;
  readonly lawReferenceAr?: string;
  readonly preambleAr?: string;
  readonly content?: readonly ContractClauseItem[];
  readonly effectiveFrom?: Date;
  readonly effectiveTo?: Date | null;
}

/**
 * واجهة منفذ مستودع العقود الرقمية (IContractRepository):
 * تحدد العمليات اللازمة للوصول إلى العقود ومساهمات الـ CSR.
 */
export interface IContractRepository {
  /**
   * البحث عن العقد الرقمي بواسطة معرف الحجز.
   * @param bookingId معرف الحجز المرتبط.
   * @returns العقد الرقمي أو null في حال عدم وجوده.
   */
  findByBookingId(bookingId: string): Promise<DigitalContract | null>;

  /**
   * إصدار قسيمة مساهمة مجتمعية جديدة لحجز محدد.
   * @param params بيانات ومعلمات القسيمة والمستفيد.
   * @returns كائن يحتوي على سجل المساهمة والبصمة التشفيرية.
   */
  issueCsrVoucher(params: IssueCsrVoucherParams): Promise<CsrVoucherResult>;

  /**
   * جلب إعدادات نموذج العقد الرقمي وبنوده القانونية المعتمدة.
   */
  getContractTemplateConfig?(): Promise<{
    readonly contractTitleAr?: string;
    readonly contractLawReferenceAr?: string;
    readonly contractPreambleAr?: string;
    readonly contractClauses?: unknown;
  }>;

  /**
   * جلب معرفي الضيف والمضيف للحجز للتحقق من صلاحية الوصول للعقد الرقمي.
   */
  findBookingParticipants?(bookingId: string): Promise<{
    readonly guestId: string;
    readonly hostId: string;
  } | null>;

  listContractVersions?(): Promise<ContractTemplateWithCount[]>;
  findContractVersionById?(id: string): Promise<ContractTemplateWithCount | null>;
  resolveActiveContractVersion?(atDate?: Date): Promise<ContractTemplateWithCount | null>;
  createContractVersion?(
    params: CreateContractVersionParams,
  ): Promise<ContractTemplateWithCount>;
  updateContractVersion?(
    id: string,
    params: UpdateContractVersionParams,
  ): Promise<ContractTemplateWithCount>;
  publishContractVersion?(
    id: string,
    actorId?: string,
  ): Promise<ContractTemplateWithCount>;
  archiveContractVersion?(
    id: string,
    actorId?: string,
  ): Promise<ContractTemplateWithCount>;
}

// --- Merged from get-digital-contract.use-case.ts ---
/**
 * أمر إصدار قسيمة المسؤولية المجتمعية.
 */
export interface IssueCsrVoucherCommand {
  readonly bookingId: string;
  readonly partnerUserId: string;
  readonly actorRole?: string;
  readonly partnerOrganizationName?: string;
  readonly amountEgp?: number;
  readonly beneficiaryHospital?: string;
}

export interface SerializedContractClauseDto {
  readonly clauseNumber: number;
  readonly titleAr: string;
  readonly bodyAr: string;
}

/**
 * كائن نقل البيانات (DTO) المسلسل للعقد الرقمي.
 */
export interface SerializedDigitalContractDto {
  readonly id: string;
  readonly bookingId: string;
  readonly contractVersionId: string | null;
  readonly contractVersionNumber: number;
  readonly contractTitleAr: string;
  readonly contractLawReferenceAr: string;
  readonly contractPreambleAr: string;
  readonly clauses: readonly SerializedContractClauseDto[];
  readonly legalTextAr: string;
  readonly contractPdfUrl: string;
  readonly termsJsonSnapshot: unknown;
  readonly legalTermsSnapshot: unknown;
  readonly ownerRulesSnapshot: readonly string[];
  readonly ownerRules: readonly string[];
  // Parties (Human-Readable Names, Avatars & Verification)
  readonly hostId: string;
  readonly hostName: string;
  readonly hostFullNameAr: string;
  readonly hostAvatarUrl: string | null;
  readonly hostPhone: string;
  readonly hostEmail: string | null;
  readonly hostIsKycVerified: boolean;
  readonly hostNationalIdMasked: string | null;
  readonly guestId: string;
  readonly guestName: string;
  readonly guestFullNameAr: string;
  readonly guestAvatarUrl: string | null;
  readonly guestPhone: string;
  readonly guestEmail: string | null;
  readonly guestIsKycVerified: boolean;
  readonly guestNationalIdMasked: string | null;
  // Property & Decrypted Location
  readonly propertyId: string;
  readonly propertyTitle: string;
  readonly propertyTitleAr: string;
  readonly propertyImageUrl: string;
  readonly governorateAr: string;
  readonly cityAr: string;
  readonly safeZoneNameAr: string;
  readonly propertyExactAddressAr: string;
  // Booking & Financial Terms
  readonly bookingStatus: string;
  readonly bookingStartDate: string | null;
  readonly bookingEndDate: string | null;
  readonly checkInDate: string | null;
  readonly checkOutDate: string | null;
  readonly nightsCount: number;
  readonly roomsBooked: number;
  readonly companionsCount: number;
  readonly occupantRelation: string;
  readonly acceptedLegalLiability: boolean;
  readonly grossRentEgp: number;
  readonly netHostRentEgp: number;
  readonly platformFeeEgp: number;
  readonly securityDepositEgp: number;
  readonly totalEscrowHoldEgp: number;
  readonly paymentMethod: string;
  // Signature State & Secondary Verification Hashes
  readonly isGuestSigned: boolean;
  readonly isHostSigned: boolean;
  readonly signedAt: string;
  readonly contractHashSha256: string;
  readonly guestSignatureHash: string;
  readonly hostSignatureHash: string;
}

/**
 * كائن نقل البيانات (DTO) المسلسل لقسيمة المسؤولية المجتمعية.
 */
export interface SerializedCsrVoucherDto {
  readonly id: string;
  readonly voucherCode: string;
  readonly bookingId: string;
  readonly partnerOrganizationName: string;
  readonly amountEgp: number;
  readonly beneficiaryHospital: string;
  readonly sha256TaxSeal: string;
  readonly status: string;
  readonly createdAtIso: string;
}

/**
 * حالة استخدام استرجاع العقد الرقمي وإصدار قسائم CSR.
 */
@Injectable()
export class GetDigitalContractUseCase {
  constructor(
    @Inject(CONTRACT_REPOSITORY_PORT)
    private readonly contractRepository: IContractRepository,
  ) {}

  /**
   * استرجاع تفاصيل العقد الرقمي لحجز محدد والتحقق من صحته.
   * @param bookingId معرف الحجز بصيغة UUID.
   * @returns بيانات العقد الرقمي الموثقة والمسلسلة.
   */
  async execute(
    bookingId: string,
    actor?: { readonly id: string; readonly role?: string },
  ): Promise<SerializedDigitalContractDto> {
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
        moduleName: 'contracts',
        useCaseName: GetDigitalContractUseCase.name,
      });
    }

    const contract = await this.contractRepository.findByBookingId(cleanBookingId);
    if (!contract) {
      throw new AppDomainException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: 'DIGITAL_CONTRACT_NOT_FOUND',
        messageAr: 'العقد الرقمي المرتبط بهذا الحجز غير موجود في قاعدة البيانات',
        messageEn: 'DigitalContract record was not found for this booking',
        moduleName: 'contracts',
        useCaseName: GetDigitalContractUseCase.name,
      });
    }

    if (!actor) {
      throw AppDomainException.forbidden({
        errorCode: 'CONTRACT_OWNERSHIP_FORBIDDEN',
        messageAr: 'غير مصرح: يرجى تسجيل الدخول للاطلاع على العقد الرقمي',
        messageEn: 'Authentication required to access digital contract',
        moduleName: 'contracts',
        useCaseName: GetDigitalContractUseCase.name,
      });
    }
    if (
      actor.role !== 'SUPER_ADMIN' &&
      this.contractRepository.findBookingParticipants
    ) {
      const participants =
        await this.contractRepository.findBookingParticipants(cleanBookingId);
      if (
        !participants ||
        (participants.guestId !== actor.id &&
          participants.hostId !== actor.id)
      ) {
        throw AppDomainException.forbidden({
          errorCode: 'CONTRACT_OWNERSHIP_FORBIDDEN',
          messageAr:
            'غير مصرح: يقتصر الاطلاع على العقد الرقمي أو تحميله على طرفي التعاقد (المستأجر والمالك) أو الإدارة العليا فقط',
          messageEn:
            'Access denied: only booking participants or super admin can access this digital contract',
          moduleName: 'contracts',
          useCaseName: GetDigitalContractUseCase.name,
        });
      }
    }

    const cAny = contract as any;
    const booking = cAny.booking || null;
    const currentBookingStatus = String(booking?.status ?? '').toUpperCase();
    const canViewDigitalContract =
      Boolean(booking?.actualCheckInAt) ||
      currentBookingStatus === 'CONFIRMED' ||
      currentBookingStatus === 'CHECKED_IN' ||
      currentBookingStatus === 'CHECKOUT_PENDING_INSPECTION' ||
      currentBookingStatus === 'COMPLETED' ||
      currentBookingStatus === 'DISPUTED';

    if (!canViewDigitalContract) {
      throw AppDomainException.forbidden({
        errorCode: 'CONTRACT_NOT_ISSUED_UNTIL_CONFIRMED',
        messageAr:
          'يصدر العقد الإيجاري الموثق ويُتاح للعرض والتحميل فور موافقة المالك وتأكيد الحجز.',
        messageEn:
          'Digital contract is issued and viewable as soon as the booking is confirmed.',
        moduleName: 'contracts',
        useCaseName: GetDigitalContractUseCase.name,
      });
    }

    const property = booking?.property || null;
    const host = property?.host || null;
    const guest = booking?.guest || null;
    const contractVersion = cAny.contractVersion || null;
    const legalSnapshot = (cAny.legalTermsSnapshot ??
      booking?.legalTermsSnapshot ??
      {}) as Record<string, any>;

    const ownerRules = Array.isArray(cAny.ownerRulesSnapshot)
      ? (cAny.ownerRulesSnapshot as unknown[])
          .map((r) => String(r ?? '').trim())
          .filter(Boolean)
      : Array.isArray(booking?.ownerRulesSnapshot)
        ? (booking.ownerRulesSnapshot as unknown[])
            .map((r) => String(r ?? '').trim())
            .filter(Boolean)
        : Array.isArray(cAny.termsJsonSnapshot?.hostHouseRules)
          ? (cAny.termsJsonSnapshot.hostHouseRules as unknown[])
              .map((r) => String(r ?? '').trim())
              .filter(Boolean)
          : [];

    const rawClauses = Array.isArray(legalSnapshot.clauses)
      ? legalSnapshot.clauses
      : Array.isArray(contractVersion?.content)
        ? contractVersion.content
        : DEFAULT_LEGAL_CONTRACT_CLAUSES;

    const clauses: SerializedContractClauseDto[] = rawClauses.map(
      (clause: any, idx: number) => {
        if (typeof clause === 'string') {
          return {
            clauseNumber: idx + 1,
            titleAr: `البند ${idx + 1}`,
            bodyAr: clause,
          };
        }
        return {
          clauseNumber: Number(clause?.clauseNumber ?? clause?.number ?? idx + 1),
          titleAr: String(clause?.titleAr ?? clause?.title ?? `البند ${idx + 1}`),
          bodyAr: String(clause?.bodyAr ?? clause?.textAr ?? clause?.body ?? ''),
        };
      },
    );

    const contractVersionNumber = toSafeNumber(
      legalSnapshot.versionNumber ?? contractVersion?.versionNumber,
      1,
    );
    const contractTitleAr = String(
      legalSnapshot.title ||
        contractVersion?.title ||
        'عقد إيجار إلكتروني محدد المدة (قانون رقم ٤ لسنة ١٩٩٦) — منصة رحال',
    );
    const contractLawReferenceAr = String(
      legalSnapshot.lawReferenceAr ||
        contractVersion?.lawReferenceAr ||
        'قانون رقم ٤ لسنة ١٩٩٦ وقانون التوقيع الإلكتروني رقم ١٥ لسنة ٢٠٠٤',
    );
    const contractPreambleAr = String(
      legalSnapshot.preambleAr ||
        contractVersion?.preambleAr ||
        'يخضع هذا العقد لأحكام القانون المدني المصري رقم ٤ لسنة ١٩٩٦ بشأن إيجار الأماكن المفروشة محددة المدة، ويُعد ترخيصاً بالإقامة المؤقتة المرنة عبر منصة "رحال".',
    );

    const hostName = String(host?.fullName || 'المُضيف الموثق');
    const guestName = String(guest?.fullName || 'المستأجر الموثق');
    const propertyTitle = String(property?.title || 'وحدة سكنية موثقة');
    const governorateAr = String(property?.governorate || 'القاهرة');
    const cityAr = String(property?.city || governorateAr);
    const safeZoneNameAr = String(property?.safeZoneName || cityAr);

    const bookingStatus = String(booking?.status || 'CONFIRMED');
    const isConfirmedOrLater = (
      [
        BookingStatus.CONFIRMED,
        BookingStatus.CHECKED_IN,
        BookingStatus.CHECKOUT_PENDING_INSPECTION,
        BookingStatus.COMPLETED,
        BookingStatus.DISPUTED,
      ] as string[]
    ).includes(bookingStatus);
    const isHostOrAdmin =
      actor.role === 'SUPER_ADMIN' || (host?.id && actor.id === host.id);
    const isGuestOrAdmin =
      actor.role === 'SUPER_ADMIN' || (guest?.id && actor.id === guest.id);

    const canRevealExactAddress = isConfirmedOrLater || isHostOrAdmin;
    const propertyExactAddressAr = canRevealExactAddress
      ? String(cAny._decryptedExactAddress || safeZoneNameAr)
      : `${safeZoneNameAr} — (يُكشف العنوان التفصيلي فور موافقة المالك وتأكيد الحجز)`;

    const hostPhone =
      isConfirmedOrLater || isHostOrAdmin
        ? String(host?.phoneNumber || '')
        : host?.phoneNumber
          ? `${maskPhoneNumber(host.phoneNumber)} (يُفتح فور تأكيد الحجز)`
          : '';
    const guestPhone =
      isConfirmedOrLater || isGuestOrAdmin
        ? String(guest?.phoneNumber || '')
        : guest?.phoneNumber
          ? `${maskPhoneNumber(guest.phoneNumber)} (يُفتح فور تأكيد الحجز)`
          : '';

    const rawImages = Array.isArray(property?.images) ? property.images : [];
    const propertyImageUrl =
      rawImages.length > 0
        ? resolvePublicAssetUrl(rawImages[0]?.imageUrl || rawImages[0])
        : resolvePublicAssetUrl(DEFAULT_PROPERTY_IMAGE_KEY);

    const startDate = cAny.bookingStartDate || booking?.checkInDate || null;
    const endDate = cAny.bookingEndDate || booking?.checkOutDate || null;
    const checkInDate = startDate ? toSafeIso(startDate).slice(0, 10) : null;
    const checkOutDate = endDate ? toSafeIso(endDate).slice(0, 10) : null;

    const grossRentEgp = toSafeNumber(
      booking?.grossRent ?? cAny.termsJsonSnapshot?.grossRent,
      0,
    );
    const netHostRentEgp = toSafeNumber(
      booking?.netHostRent ?? cAny.termsJsonSnapshot?.netHostRent,
      grossRentEgp,
    );
    const platformFeeEgp = toSafeNumber(
      booking?.platformFee ?? cAny.termsJsonSnapshot?.platformFee,
      0,
    );
    const securityDepositEgp = toSafeNumber(
      booking?.securityDeposit ?? cAny.termsJsonSnapshot?.securityDeposit,
      0,
    );

    const clausesTextBlock = clauses
      .map((c) => `البند (${c.clauseNumber}) — ${c.titleAr}:\n${c.bodyAr}`)
      .join('\n\n');
    const ownerRulesBlock =
      ownerRules.length > 0
        ? `\n\nشروط المالك وقواعد المنزل الإلزامية:\n${ownerRules
            .map((r, idx) => `${idx + 1}. ${r}`)
            .join('\n')}`
        : '';
    const storedLegalText = String(contract.legalTextAr || '').trim();
    const enrichedLegalTextAr =
      storedLegalText.includes('البند (1)') || storedLegalText.length > 350
        ? storedLegalText
        : `${contractTitleAr}\n${contractLawReferenceAr}\n\nالتمهيد:\n${contractPreambleAr}\n\nالمُؤجِّر: ${hostName} | المُستأجر: ${guestName}\nالعين المؤجرة: ${propertyTitle} (${safeZoneNameAr} — ${governorateAr})\nفترة الإيجار: ${checkInDate || '-'} إلى ${checkOutDate || '-'}\n\n${clausesTextBlock}${ownerRulesBlock}`;

    const isHostSigned =
      bookingStatus !== BookingStatus.AWAITING_HOST_APPROVAL &&
      Boolean(contract.hostSignatureHash) &&
      contract.hostSignatureHash !== 'PENDING_HOST_APPROVAL';

    return {
      id: contract.id,
      bookingId: contract.bookingId,
      contractVersionId: cAny.contractVersionId ?? null,
      contractVersionNumber,
      contractTitleAr,
      contractLawReferenceAr,
      contractPreambleAr,
      clauses,
      legalTextAr: enrichedLegalTextAr,
      contractPdfUrl:
        contract.contractPdfUrl || `/api/v1/contracts/${cleanBookingId}/download`,
      termsJsonSnapshot: contract.termsJsonSnapshot,
      legalTermsSnapshot: {
        ...legalSnapshot,
        versionNumber: contractVersionNumber,
        title: contractTitleAr,
        lawReferenceAr: contractLawReferenceAr,
        preambleAr: contractPreambleAr,
        clauses,
      },
      ownerRulesSnapshot: ownerRules,
      ownerRules,
      hostId: String(host?.id || property?.hostId || ''),
      hostName,
      hostFullNameAr: hostName,
      hostAvatarUrl: host?.avatarUrl
        ? resolvePublicAssetUrl(host.avatarUrl)
        : null,
      hostPhone,
      hostEmail: host?.email ?? null,
      hostIsKycVerified: Boolean(host?.isKycVerified),
      hostNationalIdMasked: host?.kycVerification?.nationalIdMasked ?? null,
      guestId: String(guest?.id || booking?.guestId || ''),
      guestName,
      guestFullNameAr: guestName,
      guestAvatarUrl: guest?.avatarUrl
        ? resolvePublicAssetUrl(guest.avatarUrl)
        : null,
      guestPhone,
      guestEmail: guest?.email ?? null,
      guestIsKycVerified: Boolean(guest?.isKycVerified),
      guestNationalIdMasked: guest?.kycVerification?.nationalIdMasked ?? null,
      propertyId: String(property?.id || booking?.propertyId || ''),
      propertyTitle,
      propertyTitleAr: propertyTitle,
      propertyImageUrl,
      governorateAr,
      cityAr,
      safeZoneNameAr,
      propertyExactAddressAr,
      bookingStatus,
      bookingStartDate: checkInDate,
      bookingEndDate: checkOutDate,
      checkInDate,
      checkOutDate,
      nightsCount: Math.max(1, toSafeNumber(booking?.nightsCount, 1)),
      roomsBooked: Math.max(1, toSafeNumber(booking?.roomsBooked, 1)),
      companionsCount: Math.max(1, toSafeNumber(booking?.companionsCount, 1)),
      occupantRelation: String(booking?.occupantRelation || 'لنفسي'),
      acceptedLegalLiability: Boolean(booking?.acceptedLegalLiability),
      grossRentEgp,
      netHostRentEgp,
      platformFeeEgp,
      securityDepositEgp,
      totalEscrowHoldEgp: Number((grossRentEgp + securityDepositEgp).toFixed(2)),
      paymentMethod: String(booking?.paymentMethod || 'WALLET'),
      isGuestSigned: true,
      isHostSigned,
      signedAt: toSafeIso(contract.signedAt),
      contractHashSha256: contract.contractHashSha256,
      guestSignatureHash: contract.guestSignatureHash,
      hostSignatureHash: contract.hostSignatureHash,
    };
  }

  /**
   * إصدار قسيمة مساهمة مجتمعية موثقة (CSR Voucher) مرتبطة بالحجز.
   * @param params معلمات وبيانات القسيمة والجهة المستفيدة.
   * @returns كائن القسيمة الموثق ببصمة ضريبية رقمية.
   */
  async issueCsrVoucher(
    params: IssueCsrVoucherCommand,
  ): Promise<SerializedCsrVoucherDto> {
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
        moduleName: 'contracts',
        useCaseName: GetDigitalContractUseCase.name,
      });
    }

    if (
      params.actorRole !== 'SUPER_ADMIN' &&
      this.contractRepository.findBookingParticipants
    ) {
      const participants =
        await this.contractRepository.findBookingParticipants(cleanBookingId);
      if (
        !participants ||
        (participants.guestId !== params.partnerUserId &&
          participants.hostId !== params.partnerUserId)
      ) {
        throw AppDomainException.forbidden({
          errorCode: 'CSR_VOUCHER_OWNERSHIP_FORBIDDEN',
          messageAr:
            'غير مصرح: يقتصر إصدار قسيمة الدعم المجتمعي على طرفي التعاقد أو الإدارة العليا فقط',
          messageEn:
            'Access denied: only booking participants or super admin can issue CSR vouchers',
          moduleName: 'contracts',
          useCaseName: GetDigitalContractUseCase.name,
        });
      }
    }

    const rawAmount = Number(params.amountEgp ?? 150);
    const boundedAmount = Math.min(
      50000,
      Math.max(1, Number.isFinite(rawAmount) ? rawAmount : 150),
    );

    const { contribution, contractHashSha256 } =
      await this.contractRepository.issueCsrVoucher({
        bookingId: cleanBookingId,
        partnerUserId: params.partnerUserId,
        partnerOrganizationName:
          params.partnerOrganizationName?.trim() ||
          'صندوق رحال للرعاية الطبية CSR',
        amountEgp: boundedAmount,
        beneficiaryHospital:
          params.beneficiaryHospital?.trim() ||
          'مستشفيات قصر العيني ومعهد الأورام',
      });

    return {
      id: contribution.id,
      voucherCode:
        contribution.taxCertificateReference ||
        `CSR-TAX-2026-${contribution.id.slice(0, 6).toUpperCase()}`,
      bookingId: contribution.bookingId || cleanBookingId,
      partnerOrganizationName:
        params.partnerOrganizationName?.trim() ||
        'صندوق رحال للرعاية الطبية CSR',
      amountEgp: Number(contribution.monetaryValue),
      beneficiaryHospital:
        contribution.hospitalOrUniversityName ||
        params.beneficiaryHospital?.trim() ||
        'مستشفيات قصر العيني ومعهد الأورام',
      sha256TaxSeal: contractHashSha256,
      status: contribution.status,
      createdAtIso: contribution.createdAt.toISOString(),
    };
  }

  async getContractTemplate() {
    const activeVersion = this.contractRepository.resolveActiveContractVersion
      ? await this.contractRepository.resolveActiveContractVersion(new Date())
      : null;

    if (activeVersion) {
      return {
        id: activeVersion.id,
        versionNumber: activeVersion.versionNumber,
        title: activeVersion.title,
        status: activeVersion.status,
        effectiveFrom: activeVersion.effectiveFrom.toISOString(),
        effectiveTo: activeVersion.effectiveTo
          ? activeVersion.effectiveTo.toISOString()
          : null,
        contractTitleAr: activeVersion.title,
        contractLawReferenceAr:
          activeVersion.lawReferenceAr ||
          'قانون رقم ٤ لسنة ١٩٩٦ وقانون التوقيع الإلكتروني رقم ١٥ لسنة ٢٠٠٤',
        contractPreambleAr:
          activeVersion.preambleAr ||
          'يخضع هذا العقد لأحكام القانون المدني المصري رقم ٤ لسنة ١٩٩٦ بشأن إيجار الأماكن المفروشة محددة المدة، ويُعد ترخيصاً بالإقامة المؤقتة المرنة عبر منصة "رحال".',
        contractClauses: Array.isArray(activeVersion.content)
          ? activeVersion.content
          : DEFAULT_LEGAL_CONTRACT_CLAUSES,
      };
    }

    const config = this.contractRepository.getContractTemplateConfig
      ? await this.contractRepository.getContractTemplateConfig()
      : undefined;
    return {
      id: null,
      versionNumber: 1,
      title:
        config?.contractTitleAr ||
        'عقد إيجار إلكتروني محدد المدة (قانون رقم ٤ لسنة ١٩٩٦) — منصة رحال',
      status: 'ACTIVE',
      effectiveFrom: '2025-01-01T00:00:00.000Z',
      effectiveTo: null,
      contractTitleAr:
        config?.contractTitleAr ||
        'عقد إيجار إلكتروني محدد المدة (قانون رقم ٤ لسنة ١٩٩٦) — منصة رحال',
      contractLawReferenceAr:
        config?.contractLawReferenceAr ||
        'قانون رقم ٤ لسنة ١٩٩٦ وقانون التوقيع الإلكتروني رقم ١٥ لسنة ٢٠٠٤',
      contractPreambleAr:
        config?.contractPreambleAr ||
        'يخضع هذا العقد لأحكام القانون المدني المصري رقم ٤ لسنة ١٩٩٦ بشأن إيجار الأماكن المفروشة محددة المدة، ويُعد ترخيصاً بالإقامة المؤقتة المرنة عبر منصة "رحال".',
      contractClauses:
        config?.contractClauses || DEFAULT_LEGAL_CONTRACT_CLAUSES,
    };
  }
}

// --- Merged from manage-contract-versions.use-case.ts ---
export interface SerializedContractVersionDto {
  readonly id: string;
  readonly versionNumber: number;
  readonly title: string;
  readonly lawReferenceAr: string;
  readonly preambleAr: string;
  readonly content: readonly ContractClauseItem[];
  readonly effectiveFrom: string;
  readonly effectiveFromCairoAr: string;
  readonly effectiveTo: string | null;
  readonly effectiveToCairoAr: string | null;
  readonly status: ContractTemplateStatus;
  readonly createdByAdminId: string | null;
  readonly publishedAt: string | null;
  readonly createdAt: string;
  readonly bookingsCount: number;
}

export interface CreateContractVersionCommand {
  readonly title: string;
  readonly lawReferenceAr?: string;
  readonly preambleAr?: string;
  readonly content: readonly ContractClauseItem[];
  readonly effectiveFrom: string;
  readonly effectiveTo?: string | null;
  readonly createdByAdminId?: string;
  readonly publishImmediately?: boolean;
}

export interface UpdateContractVersionCommand {
  readonly id: string;
  readonly title?: string;
  readonly lawReferenceAr?: string;
  readonly preambleAr?: string;
  readonly content?: readonly ContractClauseItem[];
  readonly effectiveFrom?: string;
  readonly effectiveTo?: string | null;
}

@Injectable()
export class ManageContractVersionsUseCase {
  constructor(
    @Inject(CONTRACT_REPOSITORY_PORT)
    private readonly contractRepository: IContractRepository,
  ) {}

  private serialize(row: ContractTemplateWithCount): SerializedContractVersionDto {
    const clauses = Array.isArray(row.content)
      ? (row.content as unknown as ContractClauseItem[])
      : [];
    return {
      id: row.id,
      versionNumber: row.versionNumber,
      title: row.title,
      lawReferenceAr:
        row.lawReferenceAr ||
        'قانون رقم ٤ لسنة ١٩٩٦ وقانون التوقيع الإلكتروني رقم ١٥ لسنة ٢٠٠٤',
      preambleAr: row.preambleAr || '',
      content: clauses,
      effectiveFrom: row.effectiveFrom.toISOString(),
      effectiveFromCairoAr: formatCairoDateTimeAr(row.effectiveFrom),
      effectiveTo: row.effectiveTo ? row.effectiveTo.toISOString() : null,
      effectiveToCairoAr: row.effectiveTo
        ? formatCairoDateTimeAr(row.effectiveTo)
        : null,
      status: row.status,
      createdByAdminId: row.createdByAdminId ?? null,
      publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      bookingsCount:
        row._count?.bookings ?? row._count?.digitalContracts ?? 0,
    };
  }

  async listVersions(): Promise<SerializedContractVersionDto[]> {
    const rows = this.contractRepository.listContractVersions
      ? await this.contractRepository.listContractVersions()
      : [];
    return rows.map((r) => this.serialize(r));
  }

  async getActiveVersion(): Promise<SerializedContractVersionDto | null> {
    if (!this.contractRepository.resolveActiveContractVersion) return null;
    const active = await this.contractRepository.resolveActiveContractVersion(
      new Date(),
    );
    return active ? this.serialize(active) : null;
  }

  async createVersion(
    cmd: CreateContractVersionCommand,
  ): Promise<SerializedContractVersionDto> {
    if (!this.contractRepository.createContractVersion) {
      throw new AppDomainException({
        statusCode: HttpStatus.NOT_IMPLEMENTED,
        errorCode: 'CONTRACT_VERSIONING_NOT_SUPPORTED',
        messageAr: 'إدارة إصدارات العقود غير مفعلة',
        messageEn: 'Contract versioning repository method not available',
        moduleName: 'contracts',
        useCaseName: ManageContractVersionsUseCase.name,
      });
    }

    // [خطوة 1] التحقق من صلاحية العنوان وتاريخ بدء/انتهاء السريان (assertValidDateRange).
    const title = cmd.title?.trim();
    if (!title) {
      throw AppDomainException.badRequest({
        errorCode: 'CONTRACT_TITLE_REQUIRED',
        messageAr: 'عنوان إصدار العقد القانوني مطلوب',
        messageEn: 'Contract version title is required',
        moduleName: 'contracts',
        useCaseName: ManageContractVersionsUseCase.name,
      });
    }

    const effectiveFrom = new Date(cmd.effectiveFrom);
    if (isNaN(effectiveFrom.getTime())) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_EFFECTIVE_FROM',
        messageAr: 'تاريخ بدء السريان (effectiveFrom) غير صالح',
        messageEn: 'Invalid effectiveFrom date',
        moduleName: 'contracts',
        useCaseName: ManageContractVersionsUseCase.name,
      });
    }

    let effectiveTo: Date | null = null;
    if (cmd.effectiveTo) {
      effectiveTo = new Date(cmd.effectiveTo);
      assertValidDateRange(
        effectiveFrom,
        effectiveTo,
        'contracts',
        ManageContractVersionsUseCase.name,
      );
    }

    // [خطوة 2] تنقية البنود القانونية وإلزام وجود بند واحد على الأقل بتعقيد خطي O(C) لعدد البنود C.
    const sanitizedClauses = (cmd.content || [])
      .filter((c) => c && (c.titleAr?.trim() || c.bodyAr?.trim()))
      .map((c, idx) => ({
        clauseNumber: c.clauseNumber?.trim() || `البند ${idx + 1}`,
        titleAr: c.titleAr?.trim() || '',
        bodyAr: c.bodyAr?.trim() || '',
        isMandatory: c.isMandatory ?? true,
      }));

    if (sanitizedClauses.length === 0) {
      throw AppDomainException.badRequest({
        errorCode: 'CONTRACT_CLAUSES_REQUIRED',
        messageAr: 'يجب إضافة بند قانوني واحد على الأقل في إصدار العقد',
        messageEn: 'At least one legal clause is required',
        moduleName: 'contracts',
        useCaseName: ManageContractVersionsUseCase.name,
      });
    }

    // [خطوة 3] حفظ الإصدار كمسودة (DRAFT) ثم نشره فوراً إذا طُلب دون المساس بأي عقود تاريخية موقعة.
    const created = await this.contractRepository.createContractVersion({
      title,
      lawReferenceAr: cmd.lawReferenceAr?.trim(),
      preambleAr: cmd.preambleAr?.trim(),
      content: sanitizedClauses,
      effectiveFrom,
      effectiveTo,
      createdByAdminId: cmd.createdByAdminId ?? null,
      status: ContractTemplateStatus.DRAFT,
    });

    if (cmd.publishImmediately && this.contractRepository.publishContractVersion) {
      // [خطوة 4] نشر الإصدار الجديد ذرياً عند الطلب دون المساس بأي عقود تاريخية موقعة.
      const published = await this.contractRepository.publishContractVersion(
        created.id,
        cmd.createdByAdminId,
      );
      return this.serialize(published);
    }

    return this.serialize(created);
  }

  async updateVersion(
    cmd: UpdateContractVersionCommand,
  ): Promise<SerializedContractVersionDto> {
    if (
      !this.contractRepository.findContractVersionById ||
      !this.contractRepository.updateContractVersion
    ) {
      throw AppDomainException.badRequest({
        errorCode: 'CONTRACT_VERSIONING_NOT_SUPPORTED',
        messageAr: 'تعديل إصدارات العقود غير مدعوم',
        messageEn: 'Update contract version not supported',
        moduleName: 'contracts',
        useCaseName: ManageContractVersionsUseCase.name,
      });
    }

    const existing = await this.contractRepository.findContractVersionById(
      cmd.id,
    );
    if (!existing) {
      throw new AppDomainException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: 'CONTRACT_VERSION_NOT_FOUND',
        messageAr: 'إصدار العقد المطلوب غير موجود',
        messageEn: 'Contract version not found',
        moduleName: 'contracts',
        useCaseName: ManageContractVersionsUseCase.name,
      });
    }

    // [خطوة 5] حارس الثبات القانوني (Immutability Guard): منع تعديل أي إصدار ACTIVE أو ARCHIVED حفاظاً على عدم الرجعية.
    if (
      existing.status === ContractTemplateStatus.ACTIVE ||
      existing.status === ContractTemplateStatus.ARCHIVED
    ) {
      throw AppDomainException.conflict({
        errorCode: 'CONTRACT_VERSION_IMMUTABLE',
        messageAr:
          'لا يمكن تعديل إصدار عقد منشور أو مؤرشف حفاظاً على مبدأ عدم الأثر الرجعي. يرجى إنشاء إصدار جديد.',
        messageEn:
          'Published (ACTIVE) or ARCHIVED contract versions are immutable to preserve non-retroactivity. Create a new version instead.',
        moduleName: 'contracts',
        useCaseName: ManageContractVersionsUseCase.name,
      });
    }

    const nextFrom = cmd.effectiveFrom
      ? new Date(cmd.effectiveFrom)
      : existing.effectiveFrom;
    if (isNaN(nextFrom.getTime())) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_EFFECTIVE_FROM',
        messageAr: 'تاريخ بدء السريان غير صالح',
        messageEn: 'Invalid effectiveFrom date',
        moduleName: 'contracts',
        useCaseName: ManageContractVersionsUseCase.name,
      });
    }

    let nextTo =
      cmd.effectiveTo === null
        ? null
        : cmd.effectiveTo
          ? new Date(cmd.effectiveTo)
          : existing.effectiveTo;
    if (nextTo) {
      assertValidDateRange(
        nextFrom,
        nextTo,
        'contracts',
        ManageContractVersionsUseCase.name,
      );
    }

    const updated = await this.contractRepository.updateContractVersion(
      cmd.id,
      {
        title: cmd.title?.trim(),
        lawReferenceAr: cmd.lawReferenceAr?.trim(),
        preambleAr: cmd.preambleAr?.trim(),
        content: cmd.content,
        effectiveFrom: cmd.effectiveFrom ? nextFrom : undefined,
        effectiveTo: cmd.effectiveTo !== undefined ? nextTo : undefined,
      },
    );
    return this.serialize(updated);
  }

  async publishVersion(
    id: string,
    actorId?: string,
  ): Promise<SerializedContractVersionDto> {
    if (!this.contractRepository.publishContractVersion) {
      throw AppDomainException.badRequest({
        errorCode: 'CONTRACT_VERSIONING_NOT_SUPPORTED',
        messageAr: 'نشر إصدارات العقود غير مدعوم',
        messageEn: 'Publish contract version not supported',
        moduleName: 'contracts',
        useCaseName: ManageContractVersionsUseCase.name,
      });
    }
    // [خطوة 6] نشر الإصدار ذرياً وتفعيله للحجوزات الجديدة فقط مع الحفاظ على لقطات الحجوزات السابقة.
    const published = await this.contractRepository.publishContractVersion(
      id,
      actorId,
    );
    return this.serialize(published);
  }

  async archiveVersion(
    id: string,
    actorId?: string,
  ): Promise<SerializedContractVersionDto> {
    if (!this.contractRepository.archiveContractVersion) {
      throw AppDomainException.badRequest({
        errorCode: 'CONTRACT_VERSIONING_NOT_SUPPORTED',
        messageAr: 'أرشفة إصدارات العقود غير مدعوم',
        messageEn: 'Archive contract version not supported',
        moduleName: 'contracts',
        useCaseName: ManageContractVersionsUseCase.name,
      });
    }
    // [خطوة 7] أرشفة الإصدار للقراءة فقط بتعقيد O(1) مع صيانة العقود المبرمة بموجبه تاريخياً.
    const archived = await this.contractRepository.archiveContractVersion(
      id,
      actorId,
    );
    return this.serialize(archived);
  }
}

// --- Merged from handshake-token.policy.ts ---
export type HandshakePhase = 'CHECK_IN' | 'CHECK_OUT';

export interface VerifyHandshakeSecretParams {
  readonly expectedPhase: HandshakePhase;
  readonly bookingId: string;
  readonly expectedOtp?: string | null;
  readonly expectedQrToken?: string | null;
  readonly providedInput?: string | null;
}

function normalizeOtp(value?: string | null): string {
  return String(value ?? '')
    .trim()
    .replace(/[\s-]+/g, '');
}

function normalizeToken(value?: string | null): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, '');
}

function safeEquals(a: string, b: string): boolean {
  if (!a || !b) {
    return false;
  }
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

/**
 * التحقق من صحة كود الاستلام أو المغادرة المقدم من المستأجر بمقابلته مع أسرار المالك المخزنة بالخادم.
 */
export function verifyHandshakeSecret(
  params: VerifyHandshakeSecretParams,
): boolean {
  const rawInput = String(params.providedInput ?? '').trim();
  if (!rawInput) {
    return false;
  }

  const expectedOtp = normalizeOtp(params.expectedOtp);
  const expectedQrToken = normalizeToken(params.expectedQrToken);
  if (!expectedOtp && !expectedQrToken) {
    return false;
  }

  if (rawInput.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawInput) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') {
        return false;
      }
      if (parsed.schema !== 'RAHAL_HANDSHAKE_V1') {
        return false;
      }
      if (
        parsed.bookingId !== undefined &&
        String(parsed.bookingId).trim() !== params.bookingId.trim()
      ) {
        return false;
      }
      if (
        parsed.phase !== undefined &&
        String(parsed.phase).trim().toUpperCase() !== params.expectedPhase
      ) {
        return false;
      }

      const parsedOtp = normalizeOtp(
        parsed.otp !== undefined ? String(parsed.otp) : undefined,
      );
      const parsedToken = normalizeToken(
        parsed.token !== undefined ? String(parsed.token) : undefined,
      );

      return (
        safeEquals(parsedOtp, expectedOtp) ||
        safeEquals(parsedToken, expectedQrToken)
      );
    } catch {
      return false;
    }
  }

  const cleanOtpInput = normalizeOtp(rawInput);
  const cleanTokenInput = normalizeToken(rawInput);

  return (
    safeEquals(cleanOtpInput, expectedOtp) ||
    safeEquals(cleanTokenInput, expectedQrToken)
  );
}

// --- Merged from verify-check-in.use-case.ts ---
/**
 * أمر التحقق من مصافحة تسجيل الوصول.
 */
export interface VerifyCheckInCommand {
  readonly bookingId: string;
  readonly actorId?: string;
  readonly actorRole?: UserRole;
  readonly checkInOtp?: string;
  readonly checkInQrToken?: string;
}

/**
 * حالة استخدام التحقق من استلام المفتاح ومصافحة الدخول.
 */
@Injectable()
export class VerifyCheckInUseCase {
  constructor(
    @Inject(BOOKING_REPOSITORY_PORT)
    private readonly bookingRepository: IBookingRepository,
    private readonly encryptionService: EncryptionService,
  ) {}

  /**
   * مطابقة كود OTP أو رمز QR وتسجيل الدخول الفعلي وتحديث حالة الحجز.
   * @param params بيانات ومعلمات رمز التحقق وأطراف العملية.
   * @returns سجل الحجز المحدث بعد إتمام تسجيل الوصول.
   */
  async execute(params: VerifyCheckInCommand): Promise<SerializedBookingDto> {
    const cleanBookingId = params.bookingId?.trim();
    if (!cleanBookingId) {
      throw AppDomainException.badRequest({
        errorCode: 'BOOKING_ID_REQUIRED',
        messageAr: 'معرف الحجز مطلوب لتنفيذ مصافحة استلام المفتاح',
        messageEn: 'Booking ID is required to verify check-in handshake',
        moduleName: 'bookings',
        useCaseName: VerifyCheckInUseCase.name,
      });
    }

    const booking = await this.bookingRepository.findById(cleanBookingId);
    if (!booking) {
      throw new BookingNotFoundException(VerifyCheckInUseCase.name);
    }

    if (
      params.actorId &&
      params.actorRole !== UserRole.SUPER_ADMIN &&
      params.actorId !== booking.guestId
    ) {
      if (params.actorId === booking.property.hostId) {
        throw new AppDomainException({
          statusCode: HttpStatus.FORBIDDEN,
          errorCode: 'BOOKING_CHECKIN_GUEST_ONLY',
          messageAr:
            'توثيق استلام الشقة يتم من حساب المستأجر فقط بعد مسح رمز QR أو إدخال الكود السري من صاحب الشقة لحماية الطرفين من النصب',
          messageEn:
            'Only the guest can verify the check-in QR/OTP issued by the property owner',
          moduleName: 'bookings',
          useCaseName: VerifyCheckInUseCase.name,
        });
      }
      throw new AppDomainException({
        statusCode: HttpStatus.FORBIDDEN,
        errorCode: 'BOOKING_HANDSHAKE_FORBIDDEN',
        messageAr: 'غير مصرح لك بتنفيذ مصافحة تسجيل الدخول لهذا الحجز',
        messageEn:
          'Only the booking guest or super admin can execute check-in handshake',
        moduleName: 'bookings',
        useCaseName: VerifyCheckInUseCase.name,
      });
    }

    if (
      booking.status === BookingStatus.CHECKED_IN ||
      booking.status === BookingStatus.CHECKOUT_PENDING_INSPECTION ||
      booking.status === BookingStatus.COMPLETED
    ) {
      throw AppDomainException.conflict({
        errorCode: 'CHECKIN_ALREADY_COMPLETED',
        messageAr:
          'تم توثيق استلام هذه الشقة مسبقاً ولا يمكن إعادة استخدام رمز الاستلام مرة أخرى',
        messageEn:
          'Check-in has already been completed; handshake code cannot be replayed',
        moduleName: 'bookings',
        useCaseName: VerifyCheckInUseCase.name,
      });
    }

    if (booking.status !== BookingStatus.CONFIRMED) {
      throw new InvalidBookingStateException(
        booking.status,
        BookingStatus.CONFIRMED,
        VerifyCheckInUseCase.name,
      );
    }

    // التحقق من نافذة تاريخ الوصول الفعلية (لا يُسمح بعمل Check-In قبل يوم الوصول بأسابيع أو بعد انتهاء الحجز)
    if (params.actorRole !== UserRole.SUPER_ADMIN) {
      const cairoNow = new Date(Date.now() + 2 * 60 * 60 * 1000);
      const todayCairoUtc = new Date(
        Date.UTC(
          cairoNow.getUTCFullYear(),
          cairoNow.getUTCMonth(),
          cairoNow.getUTCDate(),
        ),
      );
      const checkInStart = new Date(booking.checkInDate);
      checkInStart.setUTCHours(0, 0, 0, 0);
      const checkOutEnd = new Date(booking.checkOutDate);
      checkOutEnd.setUTCHours(23, 59, 59, 999);

      if (todayCairoUtc.getTime() < checkInStart.getTime()) {
        throw AppDomainException.badRequest({
          errorCode: 'CHECKIN_TOO_EARLY',
          messageAr: `لا يمكن تنفيذ استلام الوحدة قبل موعد بداية الحجز المحدد (${checkInStart.toISOString().slice(0, 10)})`,
          messageEn: 'Check-in cannot be performed before the scheduled checkInDate',
          moduleName: 'bookings',
          useCaseName: VerifyCheckInUseCase.name,
        });
      }
      if (cairoNow.getTime() > checkOutEnd.getTime()) {
        throw AppDomainException.badRequest({
          errorCode: 'CHECKIN_BOOKING_EXPIRED',
          messageAr: 'انتهت مدة هذا الحجز ولا يمكن تنفيذ تسجيل الدخول الآن',
          messageEn: 'Booking checkout date has already passed',
          moduleName: 'bookings',
          useCaseName: VerifyCheckInUseCase.name,
        });
      }
    }

    const tokenInput = (
      params.checkInOtp ||
      params.checkInQrToken ||
      ''
    ).trim();

    const isValidToken = verifyHandshakeSecret({
      expectedPhase: 'CHECK_IN',
      bookingId: booking.id,
      expectedOtp: booking.checkInOtp,
      expectedQrToken: booking.checkInQrToken,
      providedInput: tokenInput,
    });

    if (!isValidToken) {
      throw new InvalidHandshakeTokenException(VerifyCheckInUseCase.name);
    }

    const updated =
      await this.bookingRepository.verifyCheckInHandshakeTransaction(
        booking.id,
      );

    return serializeBookingRecord(updated, this.encryptionService, {
      id: params.actorId,
      role: params.actorRole,
    });
  }
}

// --- Merged from verify-checkout-clearance.use-case.ts ---
/**
 * أمر التحقق من إخلاء الطرف ومصافحة المغادرة أو التحرير التلقائي للإسكرو.
 */
export interface VerifyCheckoutClearanceCommand {
  readonly bookingId: string;
  readonly actorId?: string;
  readonly actorRole?: UserRole;
  readonly checkOutOtp?: string;
  readonly checkOutQrToken?: string;
  readonly isAutomatedEscrowRelease?: boolean;
}

/**
 * حالة استخدام إنهاء الحجز وتحرير وديعة التأمين ومصافحة المغادرة.
 */
@Injectable()
export class VerifyCheckoutClearanceUseCase {
  constructor(
    @Inject(BOOKING_REPOSITORY_PORT)
    private readonly bookingRepository: IBookingRepository,
    private readonly encryptionService: EncryptionService,
  ) {}

  /**
   * مطابقة رمز مغادرة العقار أو تنفيذ التحرير الآلي للوديعة وتحديث الحجز إلى مكتمل (COMPLETED).
   * @param params معلمات رمز التحقق أو أمر الصرف التلقائي.
   * @returns سجل الحجز المكتمل بعد تحرير المبالغ في دفتر الأستاذ.
   */
  async execute(
    params: VerifyCheckoutClearanceCommand,
  ): Promise<SerializedBookingDto> {
    const cleanBookingId = params.bookingId?.trim();
    if (!cleanBookingId) {
      throw AppDomainException.badRequest({
        errorCode: 'BOOKING_ID_REQUIRED',
        messageAr: 'معرف الحجز مطلوب لتنفيذ مصافحة تسجيل الخروج وتسوية الوديعة',
        messageEn: 'Booking ID is required to verify checkout clearance',
        moduleName: 'bookings',
        useCaseName: VerifyCheckoutClearanceUseCase.name,
      });
    }

    const booking = await this.bookingRepository.findById(cleanBookingId);
    if (!booking) {
      throw new BookingNotFoundException(VerifyCheckoutClearanceUseCase.name);
    }

    const viewer = {
      id: params.actorId,
      role: params.actorRole,
    };

    if (
      params.actorId &&
      params.actorRole !== UserRole.SUPER_ADMIN &&
      params.actorId !== booking.guestId
    ) {
      if (params.actorId === booking.property.hostId) {
        throw new AppDomainException({
          statusCode: HttpStatus.FORBIDDEN,
          errorCode: 'BOOKING_CHECKOUT_GUEST_ONLY',
          messageAr:
            'توثيق المغادرة وإخلاء الطرف يتم من حساب المستأجر فقط بعد فحص الشقة والحصول على رمز QR أو كود المغادرة من صاحب الشقة',
          messageEn:
            'Only the guest can verify the check-out QR/OTP issued by the property owner',
          moduleName: 'bookings',
          useCaseName: VerifyCheckoutClearanceUseCase.name,
        });
      }
      throw new AppDomainException({
        statusCode: HttpStatus.FORBIDDEN,
        errorCode: 'BOOKING_HANDSHAKE_FORBIDDEN',
        messageAr: 'غير مصرح لك بتنفيذ مصافحة تسجيل الخروج لهذا الحجز',
        messageEn:
          'Only the booking guest or super admin can execute check-out handshake',
        moduleName: 'bookings',
        useCaseName: VerifyCheckoutClearanceUseCase.name,
      });
    }

    if (params.isAutomatedEscrowRelease) {
      const isExpiredInspectionWindow =
        booking.status === BookingStatus.CHECKOUT_PENDING_INSPECTION &&
        Boolean(booking.inspectionExpiresAt) &&
        new Date(booking.inspectionExpiresAt!).getTime() <= Date.now();

      if (
        params.actorRole !== UserRole.SUPER_ADMIN &&
        !isExpiredInspectionWindow
      ) {
        throw new AppDomainException({
          statusCode: HttpStatus.FORBIDDEN,
          errorCode: 'PREMATURE_ESCROW_RELEASE_FORBIDDEN',
          messageAr:
            'لا يمكن تحرير التأمين تلقائياً قبل انتهاء مهلة الفحص الرسمية (120 دقيقة)؛ اطلب كود المغادرة من صاحب الشقة لإتمام إخلاء الطرف فوراً',
          messageEn:
            'Deposit cannot be auto-released before the 120-minute inspection window expires',
          moduleName: 'bookings',
          useCaseName: VerifyCheckoutClearanceUseCase.name,
        });
      }

      if (booking.status === BookingStatus.COMPLETED) {
        return serializeBookingRecord(booking, this.encryptionService, viewer);
      }
      if (
        booking.status !== BookingStatus.CHECKOUT_PENDING_INSPECTION &&
        booking.status !== BookingStatus.CHECKED_IN
      ) {
        return serializeBookingRecord(booking, this.encryptionService, viewer);
      }
      const updated =
        await this.bookingRepository.verifyCheckoutClearanceTransaction(
          booking.id,
        );
      return serializeBookingRecord(updated, this.encryptionService, viewer);
    }

    if (booking.status === BookingStatus.COMPLETED) {
      throw AppDomainException.conflict({
        errorCode: 'CHECKOUT_ALREADY_COMPLETED',
        messageAr:
          'تم توثيق المغادرة وإخلاء الطرف لهذا الحجز مسبقاً ولا يمكن إعادة استخدام رمز المغادرة',
        messageEn:
          'Check-out has already been completed; clearance code cannot be replayed',
        moduleName: 'bookings',
        useCaseName: VerifyCheckoutClearanceUseCase.name,
      });
    }

    if (
      booking.status !== BookingStatus.CHECKED_IN &&
      booking.status !== BookingStatus.CHECKOUT_PENDING_INSPECTION
    ) {
      throw new InvalidBookingStateException(
        booking.status,
        `${BookingStatus.CHECKED_IN} | ${BookingStatus.CHECKOUT_PENDING_INSPECTION}`,
        VerifyCheckoutClearanceUseCase.name,
      );
    }

    if (
      params.actorRole !== UserRole.SUPER_ADMIN &&
      booking.actualCheckInAt &&
      Date.now() - new Date(booking.actualCheckInAt).getTime() < 5 * 60 * 1000
    ) {
      throw AppDomainException.badRequest({
        errorCode: 'CHECKOUT_TOO_SOON_AFTER_CHECKIN',
        messageAr:
          'لا يمكن إتمام المغادرة وإخلاء الطرف فور تسجيل الدخول مباشرة؛ يجب مرور 5 دقائق على الأقل',
        messageEn:
          'Check-out clearance cannot be completed within 5 minutes of check-in',
        moduleName: 'bookings',
        useCaseName: VerifyCheckoutClearanceUseCase.name,
      });
    }

    const tokenInput = (
      params.checkOutOtp ||
      params.checkOutQrToken ||
      ''
    ).trim();

    const isValidToken = verifyHandshakeSecret({
      expectedPhase: 'CHECK_OUT',
      bookingId: booking.id,
      expectedOtp: booking.checkOutOtp,
      expectedQrToken: booking.checkOutQrToken,
      providedInput: tokenInput,
    });

    if (!isValidToken) {
      throw new InvalidHandshakeTokenException(
        VerifyCheckoutClearanceUseCase.name,
      );
    }

    const updated =
      await this.bookingRepository.verifyCheckoutClearanceTransaction(
        booking.id,
      );

    return serializeBookingRecord(updated, this.encryptionService, viewer);
  }
}

// --- Merged from initiate-unilateral-checkout.use-case.ts ---
/**
 * حالة استخدام بدء الخروج الأحادي وجدولة مهلة التفتيش لتحرير الوديعة.
 */
@Injectable()
export class InitiateUnilateralCheckoutUseCase {
  constructor(
    @Inject(BOOKING_REPOSITORY_PORT)
    private readonly bookingRepository: IBookingRepository,
    private readonly encryptionService: EncryptionService,
  ) {}

  /**
   * Transitions an active stay (`CHECKED_IN`) into `CHECKOUT_PENDING_INSPECTION`
   * when the Host is unavailable to scan the Check-Out QR code at the door,
   * setting a 120-minute inspection window before automatic deposit refund.
   */
  async execute(
    bookingId: string,
    actor?: Pick<User, 'id' | 'role'>,
  ): Promise<SerializedBookingDto> {
    const cleanBookingId = bookingId?.trim();
    if (!cleanBookingId) {
      throw AppDomainException.badRequest({
        errorCode: 'BOOKING_ID_REQUIRED',
        messageAr: 'معرف الحجز مطلوب لبدء إجراءات الخروج الأحادي',
        messageEn: 'Booking ID is required to initiate unilateral checkout',
        moduleName: 'bookings',
        useCaseName: InitiateUnilateralCheckoutUseCase.name,
      });
    }

    const booking = await this.bookingRepository.findById(cleanBookingId);
    if (!booking) {
      throw new BookingNotFoundException(
        InitiateUnilateralCheckoutUseCase.name,
      );
    }

    const isHost = Boolean(actor && booking.property?.hostId === actor.id);
    const isGuest = Boolean(actor && booking.guestId === actor.id);
    const isAdmin = Boolean(actor && actor.role === UserRole.SUPER_ADMIN);

    if (actor && !isAdmin && !isGuest) {
      // السماح للمالك ببدء إجراءات إخلاء الوحدة وفحصها فقط بعد انتهاء تاريخ المغادرة الرسمي
      // حتى لا تُحبس أموال الإيجار والتأمين للأبد إذا غادر الضيف دون الضغط على Check-Out
      const checkOutEnd = new Date(booking.checkOutDate);
      checkOutEnd.setUTCHours(23, 59, 59, 999);
      if (!(isHost && Date.now() >= checkOutEnd.getTime())) {
        throw new BookingOwnershipException(
          InitiateUnilateralCheckoutUseCase.name,
        );
      }
    }

    if (
      booking.status === BookingStatus.CHECKOUT_PENDING_INSPECTION ||
      booking.status === BookingStatus.COMPLETED
    ) {
      return serializeBookingRecord(booking, this.encryptionService, actor);
    }

    if (booking.status !== BookingStatus.CHECKED_IN) {
      throw new InvalidBookingStateException(
        booking.status,
        BookingStatus.CHECKED_IN,
        InitiateUnilateralCheckoutUseCase.name,
      );
    }

    if (!isAdmin && booking.actualCheckInAt) {
      const elapsedMs = Date.now() - new Date(booking.actualCheckInAt).getTime();
      if (elapsedMs < 5 * 60 * 1000) {
        throw AppDomainException.badRequest({
          errorCode: 'CHECKOUT_TOO_SOON_AFTER_CHECKIN',
          messageAr:
            'لا يمكن بدء إخلاء الطرف فور تسجيل الدخول مباشرة؛ يجب مرور 5 دقائق على الأقل من الاستلام',
          messageEn:
            'Checkout cannot be initiated within 5 minutes of check-in',
          moduleName: 'bookings',
          useCaseName: InitiateUnilateralCheckoutUseCase.name,
        });
      }
    }

    const inspectionWindowMs = 120 * 60 * 1000; // 120-minute inspection window
    const inspectionExpiresAt = new Date(Date.now() + inspectionWindowMs);
    const updated =
      await this.bookingRepository.initiateUnilateralCheckoutTransaction(
        booking.id,
        inspectionExpiresAt,
      );

    return serializeBookingRecord(updated, this.encryptionService, actor);
  }
}

// --- Merged from file-checkout-damage-claim.use-case.ts ---
/**
 * أمر تقديم مطالبة تعويض عن التلفيات عند المغادرة.
 */
export interface FileCheckoutDamageClaimCommand {
  readonly bookingId: string;
  readonly hostId: string;
  readonly claimedAmount: number;
  readonly description: string;
  readonly evidenceImages: readonly string[];
}

/**
 * حالة استخدام تسجيل مطالبة التلفيات وتجميد الوديعة ورفع الأدلة.
 */
@Injectable()
export class FileCheckoutDamageClaimUseCase {
  constructor(
    @Inject(BOOKING_REPOSITORY_PORT)
    private readonly bookingRepository: IBookingRepository,
    private readonly diskStorageService: DiskStorageService,
    private readonly encryptionService: EncryptionService,
  ) {}

  /**
   * تنفيذ التحقق من ملكية المضيف وسلامة الأدلة وتخزين الصور وتجميد الوديعة.
   * @param params بيانات ومعلمات المطالبة والصور والمبلغ المطلوب.
   * @returns سجل الحجز المحدث بحالة النزاع.
   */
  async execute(
    params: FileCheckoutDamageClaimCommand,
  ): Promise<SerializedBookingDto> {
    const cleanBookingId = params.bookingId?.trim();
    if (!cleanBookingId) {
      throw AppDomainException.badRequest({
        errorCode: 'BOOKING_ID_REQUIRED',
        messageAr: 'معرف الحجز مطلوب لتقديم مطالبة بتلفيات الخروج',
        messageEn: 'Booking ID is required to file damage claim',
        moduleName: 'bookings',
        useCaseName: FileCheckoutDamageClaimUseCase.name,
      });
    }

    const booking = await this.bookingRepository.findById(cleanBookingId);
    if (!booking) {
      throw new BookingNotFoundException(FileCheckoutDamageClaimUseCase.name);
    }

    if (booking.property.hostId !== params.hostId) {
      throw AppDomainException.forbidden({
        errorCode: 'BOOKING_HOST_OWNERSHIP_REQUIRED',
        messageAr: 'فقط مالك العقار هو المصرح له بتقديم مطالبة بالتلفيات',
        messageEn: 'Only the property host is authorized to file a damage claim',
        moduleName: 'bookings',
        useCaseName: FileCheckoutDamageClaimUseCase.name,
      });
    }

    if (
      booking.status !== 'CHECKED_IN' &&
      booking.status !== 'CHECKOUT_PENDING_INSPECTION'
    ) {
      throw new AppDomainException({
        statusCode: HttpStatus.CONFLICT,
        errorCode: 'DAMAGE_CLAIM_INVALID_BOOKING_STATE',
        messageAr:
          'لا يمكن تقديم مطالبة تلفيات إلا بعد تسجيل دخول الضيف الفعلي أو أثناء نافذة فحص المغادرة قبل تسوية الحساب وتحويل الأموال',
        messageEn:
          'Damage claim can only be filed during an active stay or checkout inspection window before settlement',
        moduleName: 'bookings',
        useCaseName: FileCheckoutDamageClaimUseCase.name,
      });
    }

    if (
      booking.depositHoldStatus === 'AUTO_RELEASED' ||
      booking.depositHoldStatus === 'PARTIALLY_DEDUCTED' ||
      booking.depositHoldStatus === 'CAPTURED_FOR_DAMAGES' ||
      (booking.status === 'CHECKOUT_PENDING_INSPECTION' &&
        booking.inspectionExpiresAt &&
        new Date(booking.inspectionExpiresAt).getTime() <= Date.now())
    ) {
      throw new AppDomainException({
        statusCode: HttpStatus.CONFLICT,
        errorCode: 'DAMAGE_CLAIM_WINDOW_EXPIRED_OR_SETTLED',
        messageAr:
          'انتهت نافذة الفحص القانونية أو تمت تسوية التأمين وتحويل المستحقات بالفعل؛ لا يمكن فتح مطالبة أو محضر بأثر رجعي بعد إغلاق المعاملة',
        messageEn:
          'Inspection window expired or security deposit already settled; retroactive claims are prohibited',
        moduleName: 'bookings',
        useCaseName: FileCheckoutDamageClaimUseCase.name,
      });
    }

    const cleanDescription = (params.description || '').trim();
    if (cleanDescription.length < 15) {
      throw AppDomainException.badRequest({
        errorCode: 'DAMAGE_CLAIM_DESCRIPTION_REQUIRED',
        messageAr:
          'يجب كتابة وصف دقيق ومفصل للتلفيات وسبب المطالبة (15 حرفاً على الأقل) لتوثيقها في المحضر الرسمي',
        messageEn:
          'A detailed damage claim description (at least 15 characters) is required',
        moduleName: 'bookings',
        useCaseName: FileCheckoutDamageClaimUseCase.name,
      });
    }

    if (!params.evidenceImages || params.evidenceImages.length === 0) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'DAMAGE_CLAIM_EVIDENCE_REQUIRED',
        messageAr:
          'يجب إرفاق صورة حية بالكاميرا للتلفيات لتجميد مبلغ التأمين ورفع النزاع للإدارة',
        messageEn:
          'At least one live camera photo is required to freeze security deposit for damage claim',
        moduleName: 'bookings',
        useCaseName: FileCheckoutDamageClaimUseCase.name,
      });
    }

    const claimedAmount = Math.max(0, Number(params.claimedAmount || 0));
    if (claimedAmount <= 0) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_CLAIMED_AMOUNT',
        messageAr: 'يجب أن يكون مبلغ التعويض المطلوب للتلفيات أكبر من صفر',
        messageEn: 'Claimed damage amount must be greater than zero',
        moduleName: 'bookings',
        useCaseName: FileCheckoutDamageClaimUseCase.name,
      });
    }

    const maxSecurityDeposit = Number(booking.securityDeposit || 0);
    if (claimedAmount > maxSecurityDeposit) {
      throw new AppDomainException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'DAMAGE_CLAIM_EXCEEDS_SECURITY_DEPOSIT',
        messageAr: `المبلغ المطالب به للتلفيات (${claimedAmount} ج.م) لا يمكن أن يتجاوز سقف مبلغ التأمين المحجوز (${maxSecurityDeposit} ج.م)`,
        messageEn: `Claimed damage amount (${claimedAmount} EGP) cannot exceed booking security deposit (${maxSecurityDeposit} EGP)`,
        moduleName: 'bookings',
        useCaseName: FileCheckoutDamageClaimUseCase.name,
      });
    }

    const evidenceUrls =
      await this.diskStorageService.persistPropertyMediaBatch(
        [...params.evidenceImages],
        'damage-claim',
      );

    const updated =
      await this.bookingRepository.fileCheckoutDamageClaimTransaction({
        bookingId: booking.id,
        hostId: params.hostId,
        claimedAmount: Math.min(claimedAmount, maxSecurityDeposit),
        description: params.description?.trim() || 'مطالبة تلفيات بعد مغادرة المستأجر',
        evidenceImageUrls: evidenceUrls,
      });

    return serializeBookingRecord(updated, this.encryptionService, {
      id: params.hostId,
      role: UserRole.HOST,
    });
  }
}

// --- Merged from moderate-property.use-case.ts ---
/**
 * حالة استخدام مراجعة واعتماد العقارات
 */
@Injectable()
export class ModeratePropertyUseCase {
  constructor(
    @Inject(ADMIN_REPOSITORY_PORT)
    private readonly adminRepository: IAdminRepository,
  ) {}

  /**
   * استرجاع قائمة بجميع العقارات مع بيانات المضيفين وحالة الإشراف والأسعار والصور الكاملة
   */
  async listAllProperties() {
    const rows = await this.adminRepository.listProperties();
    return rows.map((p: any) => {
      const resolvedImages = Array.isArray(p.images)
        ? p.images
            .map((img: any) =>
              resolvePublicAssetUrl(
                typeof img === 'string' ? img : img?.imageUrl || '',
              ),
            )
            .filter(Boolean)
        : [];
      return {
        id: p.id,
        hostId: p.hostId,
        hostName: p.host?.fullName || 'مضيف رحال',
        host: {
          id: p.host?.id || p.hostId,
          fullName: p.host?.fullName || 'مضيف رحال',
          phoneNumber: p.host?.phoneNumber || null,
          isKycVerified: Boolean(p.host?.isKycVerified),
          trustScore: Number(p.host?.trustScore ?? 5),
          avatarUrl: p.host?.avatarUrl
            ? resolvePublicAssetUrl(p.host.avatarUrl)
            : null,
        },
        title: p.title,
        description: p.description || '',
        governorate: p.governorate,
        city: p.city || '',
        safeZoneName: p.safeZoneName || '',
        unitType: p.unitType || 'ENTIRE_APARTMENT',
        totalRooms: Number(p.totalRooms ?? 1),
        availableRooms: Number(p.availableRooms ?? 1),
        maxOccupants: Number(p.maxOccupants ?? 1),
        floorNumber: Number(p.floorNumber ?? 0),
        hasElevator: Boolean(p.hasElevator),
        allowedGender: p.allowedGender || 'ANY',
        amenities: Array.isArray(p.amenities) ? p.amenities : [],
        houseRules: Array.isArray(p.houseRules) ? p.houseRules : [],
        nightlyPrice: Number(p.nightlyPrice),
        securityDeposit: Number(p.securityDeposit),
        isActive: p.isActive,
        isApproved: p.isApproved,
        moderationStatus: p.moderationStatus,
        moderationNotes: p.moderationNotes,
        images: resolvedImages,
        imageUrl: resolvedImages[0] || resolvePublicAssetUrl(p.imageUrl || '') || null,
        verificationVideoUrl: p.verificationVideoKey
          ? resolvePublicAssetUrl(p.verificationVideoKey)
          : null,
        createdAt:
          p.createdAt instanceof Date
            ? p.createdAt.toISOString()
            : String(p.createdAt || new Date().toISOString()),
      };
    });
  }

  /**
   * تنفيذ قرار الإشراف على العقار (اعتماد، تفعيل، تعليق، أو إضافة ملاحظات)
   * @param params كائن يحتوي على معرف المشرف ومعرف العقار والحالة والملاحظات
   */
  async moderate(params: {
    actorId: string;
    propertyId: string;
    isApproved?: boolean;
    isActive?: boolean;
    moderationStatus?: string;
    moderationNotes?: string;
  }) {
    if (!params.propertyId?.trim() || !params.actorId?.trim()) {
      throw AppDomainException.badRequest({
        errorCode: 'INVALID_MODERATION_PARAMETERS',
        messageAr: 'معرف العقار ومعرف المشرف مطلوبان لإتمام عملية التدقيق الرقابي',
        messageEn: 'Property ID and actor ID are required for moderation action',
        moduleName: 'admin',
        useCaseName: ModeratePropertyUseCase.name,
      });
    }

    try {
      const updated = await this.adminRepository.moderateProperty(params);
      return {
        id: updated.id,
        title: updated.title,
        isActive: updated.isActive,
        isApproved: updated.isApproved,
        moderationStatus: updated.moderationStatus,
        moderationNotes: updated.moderationNotes,
      };
    } catch (error: any) {
      if (error instanceof AppDomainException) {
        throw error;
      }
      if (error?.code === 'P2025') {
        throw AppDomainException.notFound({
          errorCode: 'ADMIN_PROPERTY_NOT_FOUND',
          messageAr: 'الوحدة السكنية المطلوب مراجعتها غير موجودة',
          messageEn: 'Target property for moderation was not found',
          moduleName: 'admin',
          useCaseName: ModeratePropertyUseCase.name,
        });
      }
      throw error;
    }
  }
}
