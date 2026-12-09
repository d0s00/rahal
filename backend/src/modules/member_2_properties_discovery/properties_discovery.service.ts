import { ForbiddenException, HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { CSR_DISCOUNT_RATE, DAMAGE_CLAIM_WINDOW_HOURS, DEFAULT_LEGAL_CONTRACT_CLAUSES, ESCROW_RELEASE_DELAY_HOURS, HOST_INSTANT_PUBLISH_MIN_TRUST_SCORE, PLATFORM_COMMISSION_RATE } from '../../common/constants/platform.constants';
import { AppDomainException } from '../../common/exceptions/app-domain.exception';
import { DEFAULT_PROPERTY_IMAGE_KEY, PropertySortBy, calculateHaversineDistanceMeters, computePropertyRelevanceScore, inspectInquiryChatMessage, maskPhoneNumber, normalizeArabicText, obfuscateCoordinates, resolvePublicAssetUrl, toSafeIso } from '../../common/utils/common.utils';
import { AllowedGender, Prisma, Property, PropertyAvailability, PropertyAvailabilityStatus, PropertyComment, PropertyImage, RentalMode, TargetAudience, UnitType, User, UserRole } from '@prisma/client';
import { EncryptionService } from '../../common/crypto/crypto.module';
import { DiskStorageService } from '../../common/storage/storage.module';

// --- Merged from meta.service.ts ---
// --- Merged from meta.constants.ts ---
// ملف ضمن وحدة البيانات الديناميكية (المحافظات، المعالم، والمرافق) (EgyptianLandmarkItem): بيساعد في تنفيذ وتنظيم عمليات الوحدة.
/**
 * ثوابت وسجلات البيانات الوصفية (Platform Meta Constants & Registries) في منصة رحال.
 *
 * يحتوي هذا الملف على السجلات الثابتة لتهيئة التطبيق وتشمل:
 * 1. سجل المعالم والمراكز الحيوية المصرية (مستشفيات، جامعات، مراكز نقل) وإحداثياتها الجغرافية.
 * 2. سجل مراحل التقاط الهوية الحية (Zero-Human KYC Stages).
 * 3. سجل وسائل الراحة والتجهيزات المتاحة في الوحدات السكنية (Amenities).
 * 4. سجل الأسئلة الشائعة والضمانات القانونية والمالية للمنصة (FAQ).
 * 5. سجل برامج المسؤولية المجتمعية ودعم الطلاب والمرضى (CSR Programs).
 */

/**
 * واجهة تمثل عنصراً من سجل المعالم الحيوية المصرية.
 */
export interface EgyptianLandmarkItem {
  id: string;
  nameAr: string;
  shortNameAr: string;
  category: 'medical' | 'university' | 'hub' | 'transit';
  governorateAr: string;
  latitude: number;
  longitude: number;
  avgPriceEgp: number;
  csrSubsidyAvailable: boolean;
}

/**
 * سجل المعالم المصرية الرئيسية المرتبطة بالإقامات الطبية والجامعية والسياحية.
 */
export const EGYPTIAN_LANDMARKS_REGISTRY: EgyptianLandmarkItem[] = [
  {
    id: 'alex-shatby-med',
    nameAr: 'كورنيش الشاطبي ومجمع الكليات الجامعية - الإسكندرية',
    shortNameAr: 'الشاطبي وجامعة الإسكندرية',
    category: 'university',
    governorateAr: 'الإسكندرية',
    latitude: 31.2089,
    longitude: 29.9092,
    avgPriceEgp: 320,
    csrSubsidyAvailable: true,
  },
  {
    id: 'kasr-al-ainy',
    nameAr: 'حي المنيل وكورنيش النيل والقصر العيني - القاهرة',
    shortNameAr: 'المنيل والقصر العيني',
    category: 'medical',
    governorateAr: 'القاهرة',
    latitude: 30.0318,
    longitude: 31.2285,
    avgPriceEgp: 250,
    csrSubsidyAvailable: true,
  },
  {
    id: 'cairo-university',
    nameAr: 'جامعة القاهرة ومحيط الدقي وميدان النهضة - الجيزة',
    shortNameAr: 'جامعة القاهرة والدقي',
    category: 'university',
    governorateAr: 'الجيزة',
    latitude: 30.0276,
    longitude: 31.2101,
    avgPriceEgp: 240,
    csrSubsidyAvailable: false,
  },
  {
    id: 'demerdash-ain-shams',
    nameAr: 'جامعة عين شمس ومحيط العباسية ومصر الجديدة - القاهرة',
    shortNameAr: 'جامعة عين شمس والعباسية',
    category: 'university',
    governorateAr: 'القاهرة',
    latitude: 30.0762,
    longitude: 31.2784,
    avgPriceEgp: 260,
    csrSubsidyAvailable: true,
  },
  {
    id: 'borg-el-arab-uni',
    nameAr: 'جامعة برج العرب التكنولوجية والمنطقة الحديثة - الإسكندرية',
    shortNameAr: 'جامعة برج العرب',
    category: 'university',
    governorateAr: 'الإسكندرية',
    latitude: 30.8856,
    longitude: 29.5728,
    avgPriceEgp: 210,
    csrSubsidyAvailable: false,
  },
  {
    id: 'nci-cairo',
    nameAr: 'كورنيش فم الخليج وحي السيدة زينب - القاهرة',
    shortNameAr: 'كورنيش النيل وفم الخليج',
    category: 'medical',
    governorateAr: 'القاهرة',
    latitude: 30.0244,
    longitude: 31.2308,
    avgPriceEgp: 220,
    csrSubsidyAvailable: true,
  },
  {
    id: 'damanhour-oncology',
    nameAr: 'جامعة دمنهور ووسط المدينة - البحيرة',
    shortNameAr: 'جامعة دمنهور',
    category: 'university',
    governorateAr: 'دمنهور',
    latitude: 31.0341,
    longitude: 30.4682,
    avgPriceEgp: 190,
    csrSubsidyAvailable: true,
  },
  {
    id: 'aswan-magdi-yacoub',
    nameAr: 'كورنيش النيل ومركز القلب العالمي وجامعة أسوان',
    shortNameAr: 'كورنيش أسوان ومركز القلب',
    category: 'medical',
    governorateAr: 'أسوان',
    latitude: 24.0889,
    longitude: 32.8998,
    avgPriceEgp: 230,
    csrSubsidyAvailable: true,
  },
];

/**
 * سجل المراحل الثلاث الرسمية للتحقق الذاتي الحي من الهوية الوطنية (البطاقة وجه/ظهر + السيلفي).
 */
export const KYC_CAPTURE_STAGES_REGISTRY = [
  {
    key: 'idFront',
    stepNumber: 1,
    titleAr: 'الوجه الأمامي لبطاقة الرقم القومي',
    subtitleAr: 'مسح ضوئي للتحقق من الـ ١٤ رقماً والاسم والعنوان',
    instructionAr:
      'ضع البطاقة داخل الإطار وتأكد من وضوح الـ ١٤ رقماً وعدم وجود انعكاس ضوئي.',
  },
  {
    key: 'idBack',
    stepNumber: 2,
    titleAr: 'الوجه الخلفي لبطاقة الرقم القومي',
    subtitleAr: 'التحقق من سريان صلاحية البطاقة وباركود الأحوال المدنية',
    instructionAr:
      'اقلب البطاقة للوجه الخلفي للتأكد من تاريخ الإصدار والبيانات الخلفية.',
  },
  {
    key: 'selfieLive',
    stepNumber: 3,
    titleAr: 'المطابقة الحية للوجه (Selfie)',
    subtitleAr: 'مقارنة ملامح الوجه مع صورة البطاقة القومية لإتمام التوثيق العام',
    instructionAr:
      'انظر مباشرة إلى الكاميرا في إضاءة جيدة وتأكد من وضوح ملامح الوجه.',
    livenessPromptAr: 'تأكد من ظهور الوجه بوضوح ومحاذاة الإطار أمام الكاميرا',
  },
];

/**
 * سجل وسائل الراحة والتجهيزات السكنية المعتمدة في منصة رحال.
 */
export const PLATFORM_AMENITIES_REGISTRY = [
  { key: 'hasWifi', labelAr: 'واي فاي فائق السرعة', icon: 'wifi' },
  { key: 'hasAirConditioning', labelAr: 'تكييف هواء سبليت', icon: 'wind' },
  { key: 'hasElevator', labelAr: 'أسانسير / مصعد كهربائي', icon: 'arrow-up-circle' },
  { key: 'hasKitchen', labelAr: 'مطبخ مجهز بالكامل', icon: 'utensils' },
  { key: 'hasWashingMachine', labelAr: 'غسالة ملابس أوتوماتيك', icon: 'disc' },
  { key: 'hasDedicatedWorkspace', labelAr: 'مكتب عمل هادئ للطلاب والمستقلين', icon: 'briefcase' },
  { key: 'hasPrivateBathroom', labelAr: 'حمام خاص مستقل', icon: 'bath' },
  { key: 'hasBalcony', labelAr: 'شرفة / بلكونة بإطلالة مفتوحة', icon: 'sun' },
];

/**
 * سجل الأسئلة الأكثر شيوعاً حول الضمانات والتعاقد الإلكتروني والتأمين.
 */
export const PLATFORM_FAQ_REGISTRY = [
  {
    questionAr: 'كيف تضمن منصة رحال استرداد مبلغ التأمين بنسبة 100%؟',
    answerAr:
      'تحتجز المنصة التأمين في محفظة ضمان بنكية رقمية مستقلة (Paymob Escrow). يُرد التأمين تلقائياً إلى محفظة المستأجر فور مغادرة السكن دون أي خصومات ما لم يقم المالك برفع مطالبة تلفيات مثبتة بالصور الحية ومصدقة من المنصة.',
  },
  {
    questionAr: 'هل يلزم عقد إيجار ورقي وإجراءات شهر عقاري؟',
    answerAr:
      'لا؛ تُصدر المنصة عقداً إلكترونياً موحداً طبقاً لأحكام القانون المدني المصري رقم ٤ لسنة ١٩٩٦ بشأن الأماكن المفروشة، وموقعاً بالبصمة الرقمية المعتمدة قانونياً طبقاً لقانون التوقيع الإلكتروني رقم ١٥ لسنة ٢٠٠٤.',
  },
  {
    questionAr: 'ما هو نظام التحقق من تسليم واستلام المفتاح (Handshake)؟',
    answerAr:
      'يتم تأكيد استلام الوحدة عند الوصول عبر مسح رمز استجابة سريعة (Dynamic QR) أو كود دخول مؤقت (OTP) لا يُفعل إلا عند تطابق التواجد الجغرافي للضيف، مما يمنع النزاعات ويضمن بدء الإقامة بأمان.',
  },
  {
    questionAr: 'ما هي معايير خصوصية تصوير العقارات وحظر الكاميرات؟',
    answerAr:
      'تمنع المنصة منعاً باتاً وجود أي كاميرات مراقبة أو أجهزة تسجيل داخل الوحدات أو الغرف، ويقتصر التصوير المسموح به فقط على مداخل ومخارج البنايات لحفظ الأمن العام، وأي مخالفة تعرض المالك للمساءلة الجنائية الفورية وحظر الحساب نهائياً.',
  },
  {
    questionAr: 'كيف يمكن للمستأجرين الاستفادة من خصم تكافل الاجتماعي (CSR 35%)؟',
    answerAr:
      'يحصل طلاب الجامعات والمرضى ومرافقوهم في المستشفيات الحكومية والمراكز المتخصصة (مثل القصر العيني ومعهد الأورام ومركز مجدي يعقوب) على خصم فوري بنسبة تصل إلى 35% بمجرد رفع إثبات القيد أو التقرير الطبي أثناء التوثيق.',
  },
];

/**
 * سجل برامج المسؤولية المجتمعية (CSR) لدعم المرضى والطلاب بخصومات حقيقية.
 */
export const CSR_PROGRAMS_REGISTRY = [
  {
    id: 'csr-kasr-al-ainy',
    nameAr: 'برنامج رعاية مرضى القصر العيني ومستشفيات جامعة القاهرة',
    category: 'medical',
    discountPercentage: 35,
    governorateAr: 'القاهرة',
    descriptionAr: 'دعم السكن للمرضى القادمين من الأقاليم ومرافقيهم بجوار مجمع مستشفيات القصر العيني الجديد.',
  },
  {
    id: 'csr-nci-57357',
    nameAr: 'برنامج رعاية مرضى معهد الأورام القومي ومستشفى ٥٧٣٥٧',
    category: 'medical',
    discountPercentage: 35,
    governorateAr: 'القاهرة',
    descriptionAr: 'شقق وأجنحة هادئة ومكيفة مجهزة خصيصاً للمتعافين ومرافقيهم في محيط السيدة زينب وفم الخليج.',
  },
  {
    id: 'csr-aswan-heart',
    nameAr: 'برنامج رعاية مرضى مركز د. مجدي يعقوب للقلب بأسوان',
    category: 'medical',
    discountPercentage: 35,
    governorateAr: 'أسوان',
    descriptionAr: 'إقامات قريبة من كورنيش النيل مخصصة للعائلات القادمة لإجراء جراحات القلب.',
  },
  {
    id: 'csr-cairo-uni-students',
    nameAr: 'برنامج دعم الطلاب المغتربين - جامعة القاهرة وعين شمس',
    category: 'educational',
    discountPercentage: 25,
    governorateAr: 'القاهرة والجيزة',
    descriptionAr: 'سكن طلابي موثق بأسعار مخفضة شامل الفواتير والإنترنت لمساندة الطلاب المتفوقين.',
  },
];

/**
 * سجل القواعد المنزلية المعتمدة في إنشاء الوحدات السكنية والعقود الرقمية.
 */
export const HOUSE_RULE_PRESETS_REGISTRY: string[] = [
  'ممنوع التدخين تماماً داخل الوحدة',
  'الحفاظ على الهدوء العام للعمارة بعد ١٠:٠٠ مساءً',
  'ممنوع استقبال ضيوف خارجيين غير مسجلين بالعقد',
  'الالتزام التام بمواعيد تسليم واستلام الوحدة المتفق عليها',
];

/**
 * سجل وسائل الدفع لحجوزات الإقامة.
 */
export const PAYMENT_METHODS_REGISTRY = [
  {
    value: 'WALLET',
    labelAr: 'محفظة رحال الموثقة (حماية الضمان المالي Escrow)',
    icon: 'wallet',
  },
];

/**
 * سجل وسائل شحن المحفظة الإلكترونية.
 */
export const DEPOSIT_METHODS_REGISTRY = [
  { value: 'INSTAPAY', labelAr: 'إنستاباي (InstaPay)', icon: 'smartphone' },
  { value: 'VODAFONE_CASH', labelAr: 'فودافون كاش', icon: 'wallet' },
  { value: 'ORANGE_CASH', labelAr: 'أورنج كاش', icon: 'wallet' },
  { value: 'ETISALAT_CASH', labelAr: 'اتصالات كاش', icon: 'wallet' },
  { value: 'WE_PAY', labelAr: 'وي باي (WE Pay)', icon: 'wallet' },
  { value: 'BANK_TRANSFER', labelAr: 'تحويل بنكي', icon: 'building' },
];

/**
 * سجل قنوات سحب أرباح المُلّاك واسترداد التأمين (متوافق 100% مع PayoutMethod في Prisma).
 */
export const PAYOUT_METHODS_REGISTRY = [
  { value: 'INSTAPAY', labelAr: 'شبكة إنستاباي الوطنية (InstaPay IPA)', icon: 'smartphone' },
  { value: 'VODAFONE_CASH', labelAr: 'فودافون كاش (Vodafone Cash)', icon: 'wallet' },
  { value: 'ORANGE_CASH', labelAr: 'أورنج كاش (Orange Cash)', icon: 'wallet' },
  { value: 'ETISALAT_CASH', labelAr: 'اتصالات كاش (Etisalat Cash)', icon: 'wallet' },
  { value: 'WE_PAY', labelAr: 'محفظة WE Pay', icon: 'wallet' },
  { value: 'BANK_TRANSFER', labelAr: 'حساب بنكي مصري (IBAN)', icon: 'landmark' },
];

/**
 * سجل مستندات إثبات الغرض من الإقامة في توثيق الهوية KYC.
 */
export const INTENT_PROOF_TYPES_REGISTRY = [
  { value: 'student_id', labelAr: 'كارنيه جامعي / قيد طالب', icon: 'graduation-cap' },
  { value: 'hospital_appointment', labelAr: 'خطاب أو حجز مستشفى / علاج', icon: 'stethoscope' },
  { value: 'medical_report', labelAr: 'تقرير طبي معتمد / تحويل مستشفى', icon: 'file-heart' },
  { value: 'property_deed', labelAr: 'سند ملكية أو عقد إيجار (للمضيفين)', icon: 'building' },
  { value: 'utility_bill', labelAr: 'إيصال مرافق حديث', icon: 'receipt' },
  { value: 'national_id_only_fallback', labelAr: 'توثيق بالبطاقة الشخصية فقط', icon: 'id-card' },
];

/**
 * القيم السريعة المقترحة لشحن المحفظة بالجنيه المصري.
 */
export const QUICK_DEPOSIT_PRESETS_REGISTRY: number[] = [100, 250, 500, 1000, 2500, 5000];

// --- Merged from meta.repository.port.ts ---
// ملف ضمن وحدة البيانات الديناميكية (المحافظات، المعالم، والمرافق) (LivePlatformStatsSnapshot, ActivePropertyGeoSummary, IMetaRepository): بيساعد في تنفيذ وتنظيم عمليات الوحدة.
/**
 * @fileoverview منفذ مستودع البيانات الوصفية والإحصائيات الحية (Meta Repository Port - Clean Architecture).
 */

export const META_REPOSITORY_PORT = Symbol('META_REPOSITORY_PORT');

export interface LivePlatformStatsSnapshot {
  readonly activePropertiesCount: number;
  readonly verifiedUsersCount: number;
  readonly totalBookingsCount: number;
  readonly totalEscrowHeldEgp: number;
  readonly averageTrustScore: number;
}

export interface ActivePropertyGeoSummary {
  readonly governorate: string | null;
  readonly exactLat?: number | null;
  readonly exactLng?: number | null;
}

export interface IMetaRepository {
  getLivePlatformStats(): Promise<LivePlatformStatsSnapshot>;
  listActivePropertyGeoSummaries(): Promise<readonly ActivePropertyGeoSummary[]>;
}

// --- Merged from get-platform-metadata.use-case.ts ---
@Injectable()
export class GetPlatformMetadataUseCase {
  constructor(
    @Inject(META_REPOSITORY_PORT)
    private readonly metaRepository: IMetaRepository,
  ) {}

  async getPublicConfig() {
    const liveStats = await this.metaRepository.getLivePlatformStats();

    return {
      platform: {
        nameAr: 'منصة رحال',
        taglineAr:
          'منصة الإسكان المرن الموثق للمغتربين والطلاب والعائلات والمرضى في مصر',
        version: '2.4.0',
        baseCurrency: 'EGP',
        country: 'EG',
      },
      metrics: liveStats,
      financialPolicy: {
        platformCommissionRate: PLATFORM_COMMISSION_RATE,
        platformCommissionPercentage: Number(
          (PLATFORM_COMMISSION_RATE * 100).toFixed(1),
        ),
        csrDiscountRate: CSR_DISCOUNT_RATE,
        csrDiscountPercentage: Number((CSR_DISCOUNT_RATE * 100).toFixed(1)),
        escrowReleaseDelayHours: ESCROW_RELEASE_DELAY_HOURS,
        damageClaimWindowHours: DAMAGE_CLAIM_WINDOW_HOURS,
        securityDepositType: '100% Refundable Escrow',
      },
      unitTypes: this.getUnitTypeOptions(),
      allowedGenders: this.getAllowedGenderOptions(),
      rentalModes: [
        { value: 'WHOLE_APARTMENT', labelAr: 'شقة كاملة' },
        { value: 'MULTI_ROOM', labelAr: 'غرف متعددة' },
        { value: 'SINGLE_ROOM', labelAr: 'غرفة منفصلة' },
      ],
      targetAudiences: [
        { value: 'ALL', labelAr: 'الكل / متاح للجميع' },
        { value: 'FEMALES_ONLY', labelAr: 'إناث فقط' },
        { value: 'MALES_ONLY', labelAr: 'ذكور فقط' },
        { value: 'FAMILIES_ONLY', labelAr: 'عائلات فقط' },
      ],
      amenities: PLATFORM_AMENITIES_REGISTRY,
      houseRulePresets: HOUSE_RULE_PRESETS_REGISTRY,
      paymentMethods: PAYMENT_METHODS_REGISTRY,
      depositMethods: DEPOSIT_METHODS_REGISTRY,
      payoutMethods: PAYOUT_METHODS_REGISTRY,
      intentProofTypes: INTENT_PROOF_TYPES_REGISTRY,
      quickDepositPresets: QUICK_DEPOSIT_PRESETS_REGISTRY,
    };
  }

  private getUnitTypeOptions() {
    return [
      { value: 'entire_apartment', labelAr: 'شقة كاملة مستقلة', icon: 'home' },
      { value: 'private_room', labelAr: 'غرفة خاصة مستقلة', icon: 'bed' },
      { value: 'shared_room', labelAr: 'سرير في غرفة مشتركة', icon: 'users' },
      { value: 'hotel_bed', labelAr: 'استوديو فندقي مخدوم', icon: 'building' },
    ];
  }

  private getAllowedGenderOptions() {
    return [
      { value: 'any', labelAr: 'عائلات أو مستأجرين موثقين' },
      { value: 'families_only', labelAr: 'عائلات ومرضى فقط' },
      { value: 'female_only', labelAr: 'طالبات وإناث فقط' },
      { value: 'male_only', labelAr: 'طلاب وذكور فقط' },
    ];
  }

  /**
   * تجميع كافة خيارات التصفية وإنشاء الوحدات السكنية (المحافظات، المعالم، الأنواع، الفئات، المرافق)
   * في استجابة واحدة خفيفة لتطبيق الهاتف.
   */
  async getOptions() {
    const [governorates, landmarks] = await Promise.all([
      this.listGovernorates(),
      this.listLandmarks(),
    ]);

    return {
      governorates,
      landmarks,
      unitTypes: this.getUnitTypeOptions(),
      allowedGenders: this.getAllowedGenderOptions(),
      rentalModes: [
        { value: 'WHOLE_APARTMENT', labelAr: 'شقة كاملة' },
        { value: 'MULTI_ROOM', labelAr: 'غرف متعددة' },
        { value: 'SINGLE_ROOM', labelAr: 'غرفة منفصلة' },
      ],
      targetAudiences: [
        { value: 'ALL', labelAr: 'الكل / متاح للجميع' },
        { value: 'FEMALES_ONLY', labelAr: 'إناث فقط' },
        { value: 'MALES_ONLY', labelAr: 'ذكور فقط' },
        { value: 'FAMILIES_ONLY', labelAr: 'عائلات فقط' },
      ],
      amenities: PLATFORM_AMENITIES_REGISTRY,
      houseRulePresets: HOUSE_RULE_PRESETS_REGISTRY,
      paymentMethods: PAYMENT_METHODS_REGISTRY,
      depositMethods: DEPOSIT_METHODS_REGISTRY,
      payoutMethods: PAYOUT_METHODS_REGISTRY,
      intentProofTypes: INTENT_PROOF_TYPES_REGISTRY,
      quickDepositPresets: QUICK_DEPOSIT_PRESETS_REGISTRY,
    };
  }

  async getLandingContent() {
    const stats = await this.metaRepository.getLivePlatformStats();

    return {
      hero: {
        badgeAr: 'الإسكان الطلابي والعائلي الموثق بالرقم القومي ١٠٠٪ في مصر',
        titlePart1Ar: 'احجز شقتك أو غرفتك المفروشة بأمان تام مع',
        titleHighlightAr: 'ضمان استرداد التأمين ١٠٠٪',
        subtitleAr:
          'منصة رحال تجمعك بالمُلّاك الموثقين مباشرة بعقد إيجار رقمي مشفر طبقاً للقانون رقم ٤ لسنة ١٩٩٦، مع حماية مالية كاملة لحوالاتك حتى استلام المفتاح.',
      },
      liveStatsStrip: [
        {
          id: 'properties',
          value: `${stats.activePropertiesCount.toLocaleString('ar-EG')}`,
          rawNumber: stats.activePropertiesCount,
          label: 'شقة وغرفة موثقة وجاهزة للحجز',
          color: 'text-[#0284C7]',
        },
        {
          id: 'kyc',
          value: '١٠٠٪',
          rawNumber: 100,
          label: 'توثيق بالرقم القومي للمالك والمستأجر',
          color: 'text-[#059669]',
        },
        {
          id: 'escrow',
          value: 'ضمان بنكي',
          rawNumber: stats.totalEscrowHeldEgp,
          label: `حماية مالية كاملة (${stats.totalEscrowHeldEgp.toLocaleString('ar-EG')} ج.م محتجز)`,
          color: 'text-[#0369A1]',
        },
        {
          id: 'trust',
          value: `${stats.averageTrustScore.toFixed(2)} / ٥`,
          rawNumber: stats.averageTrustScore,
          label: 'متوسط تقييم الثقة للمُلّاك والضيوف',
          color: 'text-[#D97706]',
        },
      ],
      dualPathRoles: {
        guest: {
          badge: 'للمستأجرين والعائلات والطلاب',
          title: 'ابحث واحجز شقتك أو غرفتك بأمان',
          description:
            'تصفح الشقق والغرف المفروشة بالصور الحقيقية في القاهرة والإسكندرية وجميع المحافظات، واحجز باليوم أو الأسبوع أو الشهر مع ضمان استرداد التأمين تلقائياً.',
          benefits: [
            'تطابق واضح لسياسة السكن (عائلات / طالبات فقط / شباب فقط)',
            'عقد إيجار رقمي فوري موقع ومعتمد بالبصمة الرقمية',
            'دعم تكافل اجتماعي بخصم 35% لمرضى المستشفيات والطلاب',
          ],
          actionText: 'استكشاف الشقق والغرف',
          actionUrl: '/search',
        },
        host: {
          badge: 'لأصحاب الشقق والمستضيفين',
          title: 'أجّر عقارك بأعلى عائد وبدون سماسرة',
          description:
            'اعرض شقتك أو غرفتك المستقلة أمام آلاف الطلاب والمغتربين والعائلات الموثقين بهويات معتمدة، مع استلام أرباحك مباشرة في محفظتك الإلكترونية.',
          benefits: [
            'تحقق بيومتري كامل من هوية النزيل قبل تسليم المفتاح',
            'تأمين نقدي محتجز يضمن سلامة الشقة ومحتوياتها بالكامل',
            'لوحة تحكم ذكية لإدارة الحجوزات والأسعار والتقويم اليومي',
          ],
          actionText: 'أضف شقتك الآن',
          actionUrl: '/host/add-property',
        },
      },
      csrPrograms: CSR_PROGRAMS_REGISTRY,
      faqs: PLATFORM_FAQ_REGISTRY,
    };
  }

  async listGovernorates() {
    const properties =
      await this.metaRepository.listActivePropertyGeoSummaries();

    const countsByGov: Record<string, number> = {};
    for (const p of properties) {
      const g = (p.governorate || '').trim().toLowerCase();
      countsByGov[g] = (countsByGov[g] || 0) + 1;
    }

    return EGYPTIAN_GOVERNORATES_REGISTRY.map((gov) => {
      const matchCount =
        (countsByGov[gov.nameAr.toLowerCase()] || 0) +
        (countsByGov[gov.nameEn.toLowerCase()] || 0) +
        (countsByGov[gov.id.replace('gov-', '').toLowerCase()] || 0);

      return {
        ...gov,
        activeListingsCount: matchCount,
      };
    });
  }

  async listLandmarks() {
    const properties =
      await this.metaRepository.listActivePropertyGeoSummaries();
    const govCounts = new Map<string, number>();
    for (const p of properties) {
      const gov = (p.governorate || '').trim().toLowerCase();
      if (!gov) continue;
      govCounts.set(gov, (govCounts.get(gov) || 0) + 1);
    }

    return EGYPTIAN_LANDMARKS_REGISTRY.map((lm) => {
      const lmGov = lm.governorateAr.toLowerCase();
      let matches = 0;
      for (const [gov, count] of govCounts.entries()) {
        if (gov.includes(lmGov) || lmGov.includes(gov)) {
          matches += count;
        }
      }

      return {
        ...lm,
        activeListingsCount: matches,
      };
    });
  }

  listKycStages() {
    return KYC_CAPTURE_STAGES_REGISTRY;
  }

  getContractTemplate() {
    return {
      lawCitation:
        'أحكام القانون المدني المصري رقم ٤ لسنة ١٩٩٦ بشأن إيجار الأماكن المفروشة محددة المدة',
      digitalSignatureLawCitation:
        'قانون التوقيع الإلكتروني المصري رقم ١٥ لسنة ٢٠٠٤',
      clauses: DEFAULT_LEGAL_CONTRACT_CLAUSES,
    };
  }

  listAmenities() {
    return PLATFORM_AMENITIES_REGISTRY;
  }

  listFaqs() {
    return PLATFORM_FAQ_REGISTRY;
  }

  listCsrPrograms() {
    return CSR_PROGRAMS_REGISTRY;
  }
}

// --- Merged from properties.service.ts ---
// --- Merged from property-domain.exception.ts ---
/**
 * استثناء يُرمى عند محاولة الوصول إلى عقار غير موجود في قاعدة البيانات.
 */
export class PropertyNotFoundException extends AppDomainException {
  constructor(useCaseName: string) {
    super({
      statusCode: HttpStatus.NOT_FOUND,
      errorCode: 'PROPERTY_NOT_FOUND',
      messageAr: 'الوحدة السكنية المطلوبة غير موجودة في قاعدة البيانات',
      messageEn: 'Requested property record was not found in PostgreSQL',
      moduleName: 'properties',
      useCaseName,
    });
  }
}

/**
 * استثناء يُرمى عند محاولة تعديل أو حذف عقار من قبل مستخدم لا يملكه.
 */
export class PropertyOwnershipException extends AppDomainException {
  constructor(useCaseName: string) {
    super({
      statusCode: HttpStatus.FORBIDDEN,
      errorCode: 'PROPERTY_OWNERSHIP_FORBIDDEN',
      messageAr: 'غير مصرح لك بتعديل أو حذف وحدة سكنية لا تملكها',
      messageEn: 'You do not own this property',
      moduleName: 'properties',
      useCaseName,
    });
  }
}

/**
 * استثناء يُرمى عند خرق التعهد الأمني والقانوني الإلزامي بعدم وجود كاميرات مراقبة تنتهك الخصوصية.
 */
export class IllegalSurveillancePledgeException extends AppDomainException {
  constructor(useCaseName: string) {
    super({
      statusCode: HttpStatus.BAD_REQUEST,
      errorCode: 'ILLEGAL_SURVEILLANCE_VIOLATION',
      messageAr:
        'مخالفة أمنية وقانونية جسيمة: يجب الإقرار بعدم وجود أي كاميرات مراقبة داخل الغرف الخاصة أو الممرات المؤدية للحمامات',
      messageEn:
        'Security violation: Anti-surveillance legal pledge is mandatory to list a property',
      moduleName: 'properties',
      useCaseName,
    });
  }
}

/**
 * استثناء يُرمى عند اكتشاف أرقام هواتف أو وسائل اتصال خارجية داخل التعليق بما يخالف سياسة الأمان.
 */
export class CommentContactLeakBlockedException extends AppDomainException {
  constructor(reason: string | undefined, useCaseName: string) {
    super({
      statusCode: HttpStatus.BAD_REQUEST,
      errorCode: 'COMMENT_CONTACT_LEAK_BLOCKED',
      messageAr:
        'تم حظر التعليق لاحتوائه على أرقام هواتف أو وسائل تواصل خارجية مخالفة لسياسة الأمان',
      messageEn: reason || 'Comment contains prohibited contact details',
      moduleName: 'properties',
      useCaseName,
    });
  }
}

/**
 * استثناء يُرمى عند تقديم إحداثيات جغرافية غير صالحة وفق معايير WGS84.
 */
export class InvalidGeoCoordinatesException extends AppDomainException {
  constructor(useCaseName: string) {
    super({
      statusCode: HttpStatus.BAD_REQUEST,
      errorCode: 'INVALID_GEO_COORDINATES',
      messageAr: 'إحداثيات الموقع الجغرافي غير صالحة وفق معيار WGS84',
      messageEn:
        'Geographical coordinates must be valid WGS84 numbers (latitude between -90 and 90, longitude between -180 and 180)',
      moduleName: 'properties',
      useCaseName,
    });
  }
}

// --- Merged from geo-coordinates.vo.ts ---
/**
 * كائن قيمة مغلف للإحداثيات الجغرافية (خط العرض وخط الطول).
 * يتحقق من صحة النطاق الجغرافي ويقوم بتوليد الإحداثيات التقريبية غير الدقيقة تلقائياً.
 */
export class GeoCoordinatesVO {
  /** خط العرض الدقيق */
  public readonly exactLat: number;
  /** خط الطول الدقيق */
  public readonly exactLng: number;
  /** خط العرض التقريبي (المشوش للحفاظ على الخصوصية) */
  public readonly obfuscatedLat: number;
  /** خط الطول التقريبي (المشوش للحفاظ على الخصوصية) */
  public readonly obfuscatedLng: number;

  /**
   * ينشئ كائن إحداثيات جغرافية جديد ويتحقق من صحتها ويولد الإحداثيات المشوشة.
   * @param exactLat خط العرض الدقيق (-90 إلى 90)
   * @param exactLng خط الطول الدقيق (-180 إلى 180)
   * @throws {InvalidGeoCoordinatesException} إذا كانت الإحداثيات خارج الحدود الصحيحة
   */
  constructor(exactLat: number, exactLng: number) {
    if (
      typeof exactLat !== 'number' ||
      !Number.isFinite(exactLat) ||
      exactLat < -90 ||
      exactLat > 90 ||
      typeof exactLng !== 'number' ||
      !Number.isFinite(exactLng) ||
      exactLng < -180 ||
      exactLng > 180
    ) {
      throw new InvalidGeoCoordinatesException(GeoCoordinatesVO.name);
    }

    this.exactLat = exactLat;
    this.exactLng = exactLng;
    const obfuscated = obfuscateCoordinates(exactLat, exactLng, 150, 350);
    this.obfuscatedLat = obfuscated.approxLatitude;
    this.obfuscatedLng = obfuscated.approxLongitude;
  }

  /**
   * يحسب المسافة بالأمتار بين نقطتين جغرافيتين باستخدام معادلة Haversine.
   * @param lat1 خط عرض النقطة الأولى
   * @param lng1 خط طول النقطة الأولى
   * @param lat2 خط عرض النقطة الثانية
   * @param lng2 خط طول النقطة الثانية
   * @returns المسافة بالأمتار
   */
  static distanceMeters(
    lat1: number,
    lng1: number,
    lat2: number,
    lng2: number,
  ): number {
    return calculateHaversineDistanceMeters(lat1, lng1, lat2, lng2);
  }
}

// --- Merged from rental-audience.policy.ts ---
export function targetAudienceToAllowedGender(
  audience?: TargetAudience | string | null,
): AllowedGender {
  const norm = String(audience || '').trim().toUpperCase();
  if (norm === 'FEMALES_ONLY' || norm === 'FEMALE_ONLY') return AllowedGender.female_only;
  if (norm === 'MALES_ONLY' || norm === 'MALE_ONLY') return AllowedGender.male_only;
  if (norm === 'FAMILIES_ONLY' || norm === 'FAMILY_ONLY') return AllowedGender.families_only;
  return AllowedGender.any;
}

export function allowedGenderToTargetAudience(
  gender?: AllowedGender | TargetAudience | string | null,
): TargetAudience {
  const norm = String(gender || '').trim().toUpperCase();
  if (norm === 'FEMALES_ONLY' || norm === 'FEMALE_ONLY') return TargetAudience.FEMALES_ONLY;
  if (norm === 'MALES_ONLY' || norm === 'MALE_ONLY') return TargetAudience.MALES_ONLY;
  if (norm === 'FAMILIES_ONLY' || norm === 'FAMILY_ONLY') return TargetAudience.FAMILIES_ONLY;
  return TargetAudience.ALL;
}

export function normalizeTargetAudience(
  targetAudience?: string | null,
  allowedGender?: string | null,
): TargetAudience {
  if (targetAudience && String(targetAudience).trim()) {
    return allowedGenderToTargetAudience(targetAudience);
  }
  return allowedGenderToTargetAudience(allowedGender);
}

export function getTargetAudienceLabelAr(
  audience?: TargetAudience | string | null,
): string {
  switch (allowedGenderToTargetAudience(audience)) {
    case TargetAudience.FEMALES_ONLY:
      return 'إناث فقط';
    case TargetAudience.MALES_ONLY:
      return 'ذكور فقط';
    case TargetAudience.FAMILIES_ONLY:
      return 'عائلات فقط';
    case TargetAudience.ALL:
    default:
      return 'الكل / متاح للجميع';
  }
}

export function normalizeRentalMode(
  rentalMode?: string | null,
  unitType?: UnitType | string | null,
): RentalMode {
  const norm = String(rentalMode || '').trim().toUpperCase();
  if (norm === 'MULTI_ROOM') return RentalMode.MULTI_ROOM;
  if (norm === 'SINGLE_ROOM') return RentalMode.SINGLE_ROOM;
  if (norm === 'WHOLE_APARTMENT') return RentalMode.WHOLE_APARTMENT;

  const u = String(unitType || '').trim().toLowerCase();
  if (u === 'private_room' || u === 'shared_room' || u === 'shared_bed') {
    return RentalMode.SINGLE_ROOM;
  }
  return RentalMode.WHOLE_APARTMENT;
}

export function getRentalModeLabelAr(mode?: RentalMode | string | null): string {
  switch (normalizeRentalMode(mode)) {
    case RentalMode.MULTI_ROOM:
      return 'غرف متعددة';
    case RentalMode.SINGLE_ROOM:
      return 'غرفة منفصلة';
    case RentalMode.WHOLE_APARTMENT:
    default:
      return 'شقة كاملة';
  }
}

export function formatRemainingRoomsAr(
  rentalMode?: RentalMode | string | null,
  availableRooms = 1,
  totalRooms = 1,
): string {
  const mode = normalizeRentalMode(rentalMode);
  const avail = Math.max(0, Math.floor(Number(availableRooms) || 0));
  if (avail <= 0) return 'مكتمل الحجز';
  if (mode === RentalMode.WHOLE_APARTMENT) return 'شقة كاملة متاحة';
  if (mode === RentalMode.SINGLE_ROOM) return 'غرفة منفصلة متاحة';
  if (avail === 1) return 'متبقي غرفة واحدة';
  if (avail === 2) return 'متبقي غرفتان';
  return `متبقي ${avail} من ${Math.max(avail, totalRooms)} غرف`;
}

export interface AudienceLiabilityEvaluationInput {
  readonly targetAudience: TargetAudience | string;
  readonly guestGender?: string | null;
  readonly guestUserType?: string | null;
  readonly occupantRelation?: string | null;
  readonly acceptedLegalLiability?: boolean;
  readonly useCaseName?: string;
}

export interface AudienceLiabilityEvaluationResult {
  readonly requiresLiabilityAcceptance: boolean;
  readonly isMismatch: boolean;
  readonly isProxyBooking: boolean;
  readonly occupantRelation: string;
}

/**
 * Evaluates the Proxy / Guardian Booking Exception.
 * Never hard-blocks a user based on account gender; instead requires explicit
 * `acceptedLegalLiability === true` for restricted-audience listings.
 */
export function evaluateAudienceLiabilityRequirement(
  input: AudienceLiabilityEvaluationInput,
): AudienceLiabilityEvaluationResult {
  // [خطوة 1] تطبيع فئة الجمهور المستهدفة وجنس/صفة الحساب الحاجز بتعقيد ثابت O(1).
  const audience = allowedGenderToTargetAudience(input.targetAudience);
  const guestGender = String(input.guestGender || '').trim().toLowerCase();
  const guestUserType = String(input.guestUserType || '').trim().toLowerCase();
  const cleanRelation = String(input.occupantRelation || '').trim() || 'لنفسي';

  // [خطوة 2] رصد حالة الحجز بالوكالة (ولي أمر/قريب) أو اختلاف الفئة (مثل أب يحجز في سكن طالبات لابنته).
  const isProxyBooking = cleanRelation !== 'لنفسي';
  const isGenderViolationForSelf =
    (audience === TargetAudience.FEMALES_ONLY &&
      guestGender === 'male' &&
      (cleanRelation === 'لنفسي' || cleanRelation === 'لابني')) ||
    (audience === TargetAudience.MALES_ONLY &&
      guestGender === 'female' &&
      (cleanRelation === 'لنفسي' || cleanRelation === 'لابنتي'));

  if (isGenderViolationForSelf) {
    const audienceLabel = getTargetAudienceLabelAr(audience);
    throw AppDomainException.forbidden({
      errorCode: 'GENDER_RESTRICTION_VIOLATION',
      messageAr: `عذراً، هذه الوحدة السكنية مخصصة حصرياً لفئة (${audienceLabel}) ولا يمكن حجزها لنفسك بمخالفة ضوابط السكن.`,
      messageEn: `This listing is restricted to ${audience} and cannot be self-booked by an incompatible gender.`,
      moduleName: 'bookings',
      useCaseName: input.useCaseName || 'RequestBookingUseCase',
    });
  }

  const isMismatch =
    (audience === TargetAudience.FEMALES_ONLY && guestGender === 'male') ||
    (audience === TargetAudience.MALES_ONLY && guestGender === 'female') ||
    (audience === TargetAudience.FAMILIES_ONLY && guestUserType === 'student');

  // [خطوة 3] تفعيل إلزام إقرار المسؤولية القانونية للوحدات المقيدة دون حظر قاطع بناءً على النوع.
  const isRestricted = audience !== TargetAudience.ALL;
  const needsLiability =
    isRestricted &&
    (isMismatch ||
      isProxyBooking ||
      !guestGender ||
      input.acceptedLegalLiability !== true);

  // [خطوة 4] رفض الطلب بـ 400 (LEGAL_LIABILITY_ACCEPTANCE_REQUIRED) إذا لم يوافق الحاجز صراحةً على الإقرار.
  if (needsLiability && input.acceptedLegalLiability !== true) {
    const audienceLabel = getTargetAudienceLabelAr(audience);
    throw AppDomainException.badRequest({
      errorCode: 'LEGAL_LIABILITY_ACCEPTANCE_REQUIRED',
      messageAr: `تنبيه وإقرار مسؤولية قانونية: هذه الوحدة مخصصة لفئة (${audienceLabel}). لإتمام الحجز (بما في ذلك حجز ولي الأمر لابنه أو ابنته)، يجب الموافقة الصريحة على إقرار المسؤولية القانونية الكاملة (acceptedLegalLiability = true).`,
      messageEn: `Legal liability acknowledgment (acceptedLegalLiability: true) is required to book a ${audience} listing.`,
      moduleName: 'bookings',
      useCaseName: input.useCaseName || 'RequestBookingUseCase',
    });
  }

  // [خطوة 5] إرجاع نتيجة التقييم لتوثيقها بشكل غير قابل للتغيير داخل سجل الحجز والعقد.
  return {
    requiresLiabilityAcceptance: needsLiability,
    isMismatch,
    isProxyBooking,
    occupantRelation: cleanRelation,
  };
}

// --- Merged from property-publication.policy.ts ---
/**
 * نتيجة قرار نشر العقار وحالة الإشراف المترتبة عليه.
 */
export interface PropertyPublicationDecision {
  /** هل العقار معتمد للنشر الفوري */
  isApproved: boolean;
  /** حالة الإشراف: معتمد فوراً أو قيد المراجعة */
  moderationStatus: 'APPROVED' | 'PENDING_REVIEW';
}

/**
 * Smart Hybrid Trust Rule (locked policy):
 * A property created/edited by a KYC-verified host with trustScore >= 4.0 goes live instantly.
 * Otherwise it enters PENDING_REVIEW (hidden from search & not bookable) until a
 * SUPER_ADMIN / ops_moderator approves it from the admin dashboard.
 *
 * تحديد قرار نشر العقار بناءً على حالة توثيق المضيف ودرجة ثقته.
 * @param host بيانات المضيف بما يشمل توثيق الهوية ودرجة الثقة
 * @returns قرار النشر المشتمل على الاعتماد وحالة الإشراف
 */
export function decidePropertyPublication(host?: {
  isKycVerified?: boolean | null;
  trustScore?: number | Prisma.Decimal | null;
} | null): PropertyPublicationDecision {
  if (!host) {
    return { isApproved: false, moderationStatus: 'PENDING_REVIEW' };
  }

  const trustScoreNum = Number(host.trustScore ?? 4.8);
  const isTrusted =
    host.isKycVerified === true &&
    trustScoreNum >= HOST_INSTANT_PUBLISH_MIN_TRUST_SCORE;

  return isTrusted
    ? { isApproved: true, moderationStatus: 'APPROVED' }
    : { isApproved: false, moderationStatus: 'PENDING_REVIEW' };
}

// --- Merged from property.repository.port.ts ---
/** رمز حقن التبعيات لمستودع العقارات */
export const PROPERTY_REPOSITORY_PORT = Symbol('PROPERTY_REPOSITORY_PORT');

export interface RoomDetailItem {
  readonly labelAr: string;
  readonly nightlyPrice?: number;
  readonly bedsCount?: number;
}

export type PropertyHostProjection = Pick<
  User,
  'id' | 'fullName' | 'phoneNumber' | 'trustScore' | 'isKycVerified' | 'isActive'
> &
  Partial<User>;

export type PropertyAvailabilityProjection = Pick<
  PropertyAvailability,
  'status' | 'date' | 'lockedUntil'
> &
  Partial<PropertyAvailability>;

/** نوع بيانات العقار شاملاً العلاقات المرتبطة (المضيف، الصور، التقويم، والتعليقات) */
export type PropertyWithRelations = Property & {
  host: PropertyHostProjection;
  images: PropertyImage[];
  availabilities: PropertyAvailabilityProjection[];
  comments?: PropertyComment[];
  city?: string;
  nightlyPrice?: Prisma.Decimal | number;
  securityDeposit?: Prisma.Decimal | number;
  antiSurveillancePledge?: boolean;
  isApproved?: boolean;
  moderationStatus?: string;
  obfuscatedLat: number;
  obfuscatedLng: number;
  effectiveAvailableRooms?: number;
  /** Real PostgreSQL relation count of COMPLETED bookings for this property */
  _count?: { bookings: number };
};

/** معايير البحث والفلترة للعقارات النشطة والمعتمدة */
export interface SearchPropertiesCriteria {
  governorate?: string;
  searchQuery?: string;
  unitType?: UnitType;
  allowedGender?: AllowedGender;
  targetAudience?: TargetAudience;
  rentalMode?: RentalMode;
  minPrice?: number;
  maxPrice?: number;
  hasElevator?: boolean;
  amenity?: string;
  sortBy?: PropertySortBy;
  latitude?: number;
  longitude?: number;
  radiusMeters?: number;
  checkInDate?: Date;
  checkOutDate?: Date;
  isCsrSupported?: boolean;
  limit?: number;
  page?: number;
  excludeHostId?: string;
  viewerUserId?: string;
  guestGender?: string;
  guestType?: string;
}

/**
 * واجهة مستودع العقارات التي تحدد العمليات المتاحة لإدارة العقارات والصور والتقويم والتعليقات.
 */
export interface IPropertyRepository {
  /**
   * إنشاء عقار جديد مع صوره وتقويم الإتاحة المبدئي.
   */
  createPropertyWithImagesAndCalendar(data: {
    hostId: string;
    title: string;
    description: string;
    unitType: UnitType;
    governorate: string;
    city: string;
    safeZoneName: string;
    exactLat: number;
    exactLng: number;
    obfuscatedLat: number;
    obfuscatedLng: number;
    encryptedAddress: string;
    floorNumber: number;
    hasElevator: boolean;
    maxOccupants: number;
    allowedGender: AllowedGender;
    rentalMode: RentalMode;
    totalRooms: number;
    availableRooms: number;
    roomDetailsJson?: RoomDetailItem[];
    targetAudience: TargetAudience;
    customOwnerRules?: string[];
    hasHallCamera: boolean;
    antiSurveillancePledge: boolean;
    amenities: string[];
    houseRules: string[];
    nightlyPrice: number;
    securityDeposit: number;
    isCsrSupported: boolean;
    imageUrls: string[];
    verificationVideoKey?: string;
    isApproved: boolean;
    moderationStatus: 'APPROVED' | 'PENDING_REVIEW';
  }): Promise<PropertyWithRelations>;

  /**
   * البحث عن عقار بواسطة معرفه الفريد.
   */
  findById(propertyId: string): Promise<PropertyWithRelations | null>;

  /**
   * جلب كافة العقارات الخاصة بمضيف معين.
   */
  findByHostId(hostId: string): Promise<PropertyWithRelations[]>;

  /**
   * البحث عن العقارات النشطة المعتمدة وتطبيق معايير الفلترة والموقع.
   */
  searchActiveProperties(
    criteria: SearchPropertiesCriteria,
  ): Promise<PropertyWithRelations[]>;

  /**
   * تحديث بيانات العقار وصوره وسياساته.
   */
  updateProperty(
    propertyId: string,
    data: {
      title?: string;
      description?: string;
      unitType?: UnitType;
      governorate?: string;
      city?: string;
      safeZoneName?: string;
      exactLat?: number;
      exactLng?: number;
      obfuscatedLat?: number;
      obfuscatedLng?: number;
      encryptedAddress?: string;
      floorNumber?: number;
      hasElevator?: boolean;
      maxOccupants?: number;
      allowedGender?: AllowedGender;
      rentalMode?: RentalMode;
      totalRooms?: number;
      availableRooms?: number;
      roomDetailsJson?: RoomDetailItem[];
      targetAudience?: TargetAudience;
      customOwnerRules?: string[];
      hasHallCamera?: boolean;
      antiSurveillancePledge?: boolean;
      amenities?: string[];
      houseRules?: string[];
      nightlyPrice?: number;
      securityDeposit?: number;
      isCsrSupported?: boolean;
      isActive?: boolean;
      imageUrls?: string[];
      isApproved?: boolean;
      moderationStatus?: 'APPROVED' | 'PENDING_REVIEW';
    },
  ): Promise<PropertyWithRelations>;

  /**
   * حساب إجمالي الحجوزات المرتبطة بعقار معين.
   */
  countBookingsForProperty(propertyId: string): Promise<number>;

  /**
   * حساب عدد الحجوزات النشطة أو القائمة حالياً على العقار.
   */
  countActiveBookingsForProperty?(propertyId: string): Promise<number>;

  /**
   * إلغاء تنشيط العقار برمجياً (Soft Deactivate).
   */
  softDeactivateProperty(propertyId: string): Promise<PropertyWithRelations>;

  /**
   * الحذف النهائي للعقار في حال عدم وجود أي حجوزات مرتبطة به.
   */
  hardDeleteProperty(propertyId: string): Promise<void>;

  /**
   * سرد كافة التعليقات والتقييمات الخاصة بعقار معين.
   */
  listComments(propertyId: string): Promise<PropertyComment[]>;

  /**
   * إنشاء تعليق جديد أو رد على تعليق لعقار.
   */
  createComment(data: {
    propertyId: string;
    authorId: string;
    authorName: string;
    authorRole: 'GUEST' | 'HOST' | 'SUPER_ADMIN';
    parentId?: string;
    content: string;
    rating?: number;
  }): Promise<PropertyComment>;

  /**
   * تسجيل محاولة تسريب بيانات تواصل في التعليقات العامة وإرسال تنبيه للإدارة.
   */
  recordSecurityCommentViolation?(params: {
    propertyId: string;
    propertyTitle: string;
    hostId: string;
    authorId: string;
    authorName: string;
    content: string;
    violations: string[];
  }): Promise<string | null>;

  /**
   * استعراض تواريخ التوفر والإتاحة للعقار خلال فترة زمنية محددة.
   */
  listAvailabilities(
    propertyId: string,
    fromDate?: Date,
    toDate?: Date,
  ): Promise<Array<{ date: Date; status: PropertyAvailabilityStatus }>>;

  /**
   * تعيين حالة توفر العقار لمجموعة تواريخ معينة في التقويم.
   */
  setAvailabilityStatus(
    propertyId: string,
    dates: Date[],
    status: PropertyAvailabilityStatus,
  ): Promise<number>;
}

// --- Merged from property-app.dto.ts ---
/** Spatial privacy radius (meters) shown on the public map until booking confirmation */
const SAFE_CIRCLE_RADIUS_METERS = 500;

const UNIT_TYPE_LABELS_AR: Record<string, string> = {
  entire_apartment: 'شقة كاملة مستقلة',
  private_room: 'غرفة خاصة مستقلة',
  shared_room: 'سرير في غرفة مشتركة',
  hotel_bed: 'استوديو فندقي مخدوم',
};

const ALLOWED_GENDER_LABELS_AR: Record<string, string> = {
  families_only: 'عائلات ومرضى فقط',
  female_only: 'طالبات وإناث فقط',
  male_only: 'طلاب وذكور فقط',
  any: 'عائلات أو مستأجرين موثقين',
};

const GOVERNORATE_LABELS_AR: Record<string, string> = {
  cairo: 'القاهرة',
  القاهرة: 'القاهرة',
  giza: 'الجيزة',
  الجيزة: 'الجيزة',
  alexandria: 'الإسكندرية',
  الإسكندرية: 'الإسكندرية',
  qalyubia: 'القليوبية',
  القليوبية: 'القليوبية',
  dakahlia: 'الدقهلية',
  الدقهلية: 'الدقهلية',
  sharqia: 'الشرقية',
  الشرقية: 'الشرقية',
  gharbia: 'الغربية',
  الغربية: 'الغربية',
  menofia: 'المنوفية',
  المنوفية: 'المنوفية',
  beheira: 'البحيرة',
  البحيرة: 'البحيرة',
  damanhour: 'البحيرة (دمنهور)',
  دمنهور: 'البحيرة (دمنهور)',
  kafr_el_sheikh: 'كفر الشيخ',
  'كفر الشيخ': 'كفر الشيخ',
  damietta: 'دمياط',
  دمياط: 'دمياط',
  port_said: 'بورسعيد',
  بورسعيد: 'بورسعيد',
  ismailia: 'الإسماعيلية',
  الإسماعيلية: 'الإسماعيلية',
  suez: 'السويس',
  السويس: 'السويس',
  north_sinai: 'شمال سيناء',
  'شمال سيناء': 'شمال سيناء',
  south_sinai: 'جنوب سيناء',
  'جنوب سيناء': 'جنوب سيناء',
  fayoum: 'الفيوم',
  الفيوم: 'الفيوم',
  beni_suef: 'بني سويف',
  'بني سويف': 'بني سويف',
  minya: 'المنيا',
  المنيا: 'المنيا',
  assiut: 'أسيوط',
  أسيوط: 'أسيوط',
  sohag: 'سوهاج',
  سوهاج: 'سوهاج',
  qena: 'قنا',
  قنا: 'قنا',
  luxor: 'الأقصر',
  الأقصر: 'الأقصر',
  aswan: 'أسوان',
  أسوان: 'أسوان',
  red_sea: 'البحر الأحمر',
  'البحر الأحمر': 'البحر الأحمر',
  new_valley: 'الوادي الجديد',
  'الوادي الجديد': 'الوادي الجديد',
  matrouh: 'مطروح',
  مطروح: 'مطروح',
};

/**
 * عنصر في سجل المحافظات المصرية، يشتمل على الاسم العربي والإنجليزي والإحداثيات والمراكز التابعة.
 */
export interface EgyptianGovernorateRegistryItem {
  id: string;
  nameAr: string;
  nameEn: string;
  latitude: number;
  longitude: number;
  centersAr: string[];
}

/**
 * السجل الشامل للمحافظات المصرية والمراكز الحيوية التابعة لها المستخدم في الفلترة الجغرافية لمنصة رحال.
 */
export const EGYPTIAN_GOVERNORATES_REGISTRY: ReadonlyArray<EgyptianGovernorateRegistryItem> = [
  { id: 'gov-cairo', nameAr: 'القاهرة', nameEn: 'Cairo', latitude: 30.0444, longitude: 31.2357, centersAr: ['المنيل والقصر العيني', 'مصر الجديدة', 'مدينة نصر', 'المعادي', 'العباسية', 'السيدة زينب', 'وسط البلد', 'التجمع الخامس'] },
  { id: 'gov-giza', nameAr: 'الجيزة', nameEn: 'Giza', latitude: 30.0131, longitude: 31.2089, centersAr: ['الدقي', 'المهندسين', 'العجوزة', 'الهرم', 'فيصل', 'مدينة ٦ أكتوبر', 'الشيخ زايد', 'بين السرايات'] },
  { id: 'gov-alexandria', nameAr: 'الإسكندرية', nameEn: 'Alexandria', latitude: 31.2001, longitude: 29.9187, centersAr: ['الشاطبي', 'سموحة', 'محطة الرمل', 'سيدي جابر', 'ستانلي', 'لوران', 'ميامي', 'برج العرب الجديدة'] },
  { id: 'gov-dakahlia', nameAr: 'الدقهلية', nameEn: 'Dakahlia', latitude: 31.0409, longitude: 31.3785, centersAr: ['المنصورة (حي الجامعة)', 'طلخا', 'ميت غمر', 'السنبلاوين', 'بلقاس', 'دكرنس'] },
  { id: 'gov-gharbia', nameAr: 'الغربية', nameEn: 'Gharbia', latitude: 30.7865, longitude: 31.0004, centersAr: ['طنطا (محيط الجامعة)', 'المحلة الكبرى', 'كفر الزيات', 'زفتى', 'سمنود'] },
  { id: 'gov-sharqia', nameAr: 'الشرقية', nameEn: 'Sharqia', latitude: 30.5877, longitude: 31.502, centersAr: ['الزقازيق (حي الجامعة)', 'العاشر من رمضان', 'بلبيس', 'منيا القمح', 'فاقوس'] },
  { id: 'gov-qalyubia', nameAr: 'القليوبية', nameEn: 'Qalyubia', latitude: 30.466, longitude: 31.1848, centersAr: ['بنها (كورنيش النيل)', 'شبرا الخيمة', 'العبور', 'قليوب', 'القناطر الخيرية'] },
  { id: 'gov-menofia', nameAr: 'المنوفية', nameEn: 'Menofia', latitude: 30.5503, longitude: 31.0106, centersAr: ['شبين الكوم (محيط معهد الكبد)', 'مدينة السادات', 'منوف', 'أشمون', 'قويسنا'] },
  { id: 'gov-beheira', nameAr: 'البحيرة', nameEn: 'Beheira', latitude: 31.0341, longitude: 30.4682, centersAr: ['دمنهور', 'كفر الدوار', 'إيتاي البارود', 'كوم حمادة', 'رشيد'] },
  { id: 'gov-kafr-el-sheikh', nameAr: 'كفر الشيخ', nameEn: 'Kafr El Sheikh', latitude: 31.1107, longitude: 30.9388, centersAr: ['كفر الشيخ (حي الجامعة)', 'دسوق', 'بلطيم', 'بيلا', 'فوه'] },
  { id: 'gov-damietta', nameAr: 'دمياط', nameEn: 'Damietta', latitude: 31.4175, longitude: 31.8144, centersAr: ['دمياط الجديدة', 'مدينة دمياط', 'رأس البر', 'فارسكور', 'الزرقا'] },
  { id: 'gov-port-said', nameAr: 'بورسعيد', nameEn: 'Port Said', latitude: 31.2653, longitude: 32.3019, centersAr: ['حي الشرق', 'بورفؤاد', 'حي العرب', 'حي الزهور', 'حي الضواحي'] },
  { id: 'gov-ismailia', nameAr: 'الإسماعيلية', nameEn: 'Ismailia', latitude: 30.5965, longitude: 32.2715, centersAr: ['الشيخ زايد', 'حي الإفرنج', 'الجامعة القديمة', 'القنطرة', 'فايد'] },
  { id: 'gov-suez', nameAr: 'السويس', nameEn: 'Suez', latitude: 29.9668, longitude: 32.5498, centersAr: ['حي السويس', 'حي الأربعين', 'بورتوفيق', 'حي فيصل', 'حي عتاقة'] },
  { id: 'gov-fayoum', nameAr: 'الفيوم', nameEn: 'Fayoum', latitude: 29.3084, longitude: 30.8428, centersAr: ['مدينة الفيوم (حي الجامعة)', 'سنورس', 'إطسا', 'طامية', 'أبشواي'] },
  { id: 'gov-beni-suef', nameAr: 'بني سويف', nameEn: 'Beni Suef', latitude: 29.0661, longitude: 31.0994, centersAr: ['مدينة بني سويف', 'شرق النيل (بني سويف الجديدة)', 'الواسطى', 'ناصر', 'ببا'] },
  { id: 'gov-minya', nameAr: 'المنيا', nameEn: 'Minya', latitude: 28.1099, longitude: 30.7503, centersAr: ['مدينة المنيا (حي الجامعة)', 'المنيا الجديدة', 'ملوي', 'سمالوط', 'بني مزار'] },
  { id: 'gov-assiut', nameAr: 'أسيوط', nameEn: 'Assiut', latitude: 27.181, longitude: 31.1837, centersAr: ['حي غرب (محيط جامعة أسيوط)', 'حي شرق', 'أسيوط الجديدة', 'ديروط', 'منفلوط'] },
  { id: 'gov-sohag', nameAr: 'سوهاج', nameEn: 'Sohag', latitude: 26.5591, longitude: 31.6957, centersAr: ['مدينة ناصر وسوهاج', 'سوهاج الجديدة (الكوامل)', 'أخميم', 'جرجا', 'طما'] },
  { id: 'gov-qena', nameAr: 'قنا', nameEn: 'Qena', latitude: 26.1551, longitude: 32.716, centersAr: ['مدينة قنا (محيط جامعة جنوب الوادي)', 'قنا الجديدة', 'نجع حمادي', 'قوص'] },
  { id: 'gov-luxor', nameAr: 'الأقصر', nameEn: 'Luxor', latitude: 25.6872, longitude: 32.6396, centersAr: ['مدينة الأقصر', 'طيبة الجديدة', 'القرنة', 'إسنا', 'أرمنت'] },
  { id: 'gov-aswan', nameAr: 'أسوان', nameEn: 'Aswan', latitude: 24.0889, longitude: 32.8998, centersAr: ['مدينة أسوان (كورنيش النيل)', 'أسوان الجديدة', 'كوم أمبو', 'إدفو'] },
  { id: 'gov-red-sea', nameAr: 'البحر الأحمر', nameEn: 'Red Sea', latitude: 27.2579, longitude: 33.8116, centersAr: ['الغردقة (الدهار والكوثر)', 'سفاجا', 'القصير', 'مرسى علم', 'رأس غارب'] },
  { id: 'gov-matrouh', nameAr: 'مطروح', nameEn: 'Matrouh', latitude: 31.3543, longitude: 27.2373, centersAr: ['مرسى مطروح', 'العلمين الجديدة', 'الحمام', 'الضبعة', 'سيوة'] },
  { id: 'gov-north-sinai', nameAr: 'شمال سيناء', nameEn: 'North Sinai', latitude: 31.1321, longitude: 33.8033, centersAr: ['العريش (حي المساعيد والجامعة)', 'بئر العبد', 'الشيخ زويد'] },
  { id: 'gov-south-sinai', nameAr: 'جنوب سيناء', nameEn: 'South Sinai', latitude: 28.2417, longitude: 33.6222, centersAr: ['الطور (محيط جامعة الملك سلمان)', 'شرم الشيخ', 'دهب', 'رأس سدر'] },
  { id: 'gov-new-valley', nameAr: 'الوادي الجديد', nameEn: 'New Valley', latitude: 25.439, longitude: 30.5586, centersAr: ['الخارجة (محيط جامعة الوادي الجديد)', 'الداخلة', 'الفرافرة'] },
];

/**
 * يقوم بتحليل اسم المحافظة المدخل وإرجاع التسميات المرادفة المعتمدة عربياً وإنجليزياً لمطابقتها في قاعدة البيانات.
 * @param govInput اسم المحافظة أو المعرف المدخل
 * @returns مصفوفة التسميات البديلة، أو undefined إذا كان الإدخال فارغاً أو 'ALL'
 */
export function resolveGovernorateVariants(govInput?: string): string[] | undefined {
  if (!govInput || !govInput.trim() || govInput.trim().toUpperCase() === 'ALL') {
    return undefined;
  }
  const clean = normalizeArabicText(govInput);
  for (const g of EGYPTIAN_GOVERNORATES_REGISTRY) {
    if (
      normalizeArabicText(g.nameAr) === clean ||
      normalizeArabicText(g.nameEn) === clean ||
      g.id.replace('gov-', '') === clean ||
      (g.nameEn === 'Beheira' && (clean === 'damanhour' || clean === 'دمنهور')) ||
      (g.nameEn === 'Alexandria' && (clean === 'alex' || clean === 'اسكندريه'))
    ) {
      return g.nameEn === 'Beheira'
        ? [g.nameAr, g.nameEn, 'Damanhour', 'دمنهور']
        : [g.nameAr, g.nameEn];
    }
  }
  return [govInput.trim()];
}

/** Real GPS coordinates of major Egyptian medical & university landmarks for accurate Haversine calculation */
const REFERENCE_LANDMARK_COORDS: ReadonlyArray<{ lat: number; lng: number }> = [
  { lat: 30.0244, lng: 31.2308 }, // المعهد القومي للأورام / فم الخليج - القاهرة
  { lat: 30.0318, lng: 31.2285 }, // مستشفيات القصر العيني والمنيل - القاهرة
  { lat: 30.0762, lng: 31.2784 }, // جامعة عين شمس والدمرداش - القاهرة
  { lat: 30.0276, lng: 31.2101 }, // جامعة القاهرة والدقي - الجيزة
  { lat: 31.2089, lng: 29.9092 }, // مجمع كليات الشاطبي وجامعة الإسكندرية
  { lat: 30.8856, lng: 29.5728 }, // جامعة برج العرب - الإسكندرية
  { lat: 31.0341, lng: 30.4682 }, // جامعة دمنهور - البحيرة
  { lat: 31.0409, lng: 31.3785 }, // المراكز الطبية وجامعة المنصورة - الدقهلية
  { lat: 30.7865, lng: 31.0004 }, // جامعة طنطا - الغربية
  { lat: 27.181, lng: 31.1837 },  // جامعة أسيوط - أسيوط
  { lat: 24.0889, lng: 32.8998 }, // مركز مجدي يعقوب للقلب - أسوان
  ...EGYPTIAN_GOVERNORATES_REGISTRY.map((g) => ({ lat: g.latitude, lng: g.longitude })),
];

/**
 * كائن نقل البيانات (DTO) النهائي للعقار بعد التنسيق والإثراء بالبيانات المحسوبة
 * الجاهزة للعرض العام في واجهة المستخدم لتطبيق رحال.
 */
export interface SerializedPropertyDto {
  id: string;
  hostId: string;
  title: string;
  titleAr: string;
  description: string;
  subtitleAr: string;
  unitType: string;
  unitTypeLabelAr: string;
  governorate: string;
  governorateAr: string;
  city: string;
  safeZoneId: string;
  safeZoneName: string;
  safeZoneNameAr: string;
  distanceFromLandmarkMeters: number;
  walkingMinutes: number;
  obfuscatedLat: number;
  obfuscatedLng: number;
  approxLatitude: number;
  approxLongitude: number;
  safeCircleRadiusMeters: number;
  floorNumber: number;
  hasElevator: boolean;
  maxOccupants: number;
  allowedGender: string;
  allowedGenderLabelAr: string;
  rentalMode: string;
  rentalModeLabelAr: string;
  totalRooms: number;
  availableRooms: number;
  remainingRoomsLabelAr: string;
  roomDetails: RoomDetailItem[];
  targetAudience: string;
  targetAudienceLabelAr: string;
  customOwnerRules: string[];
  hasHallCamera: boolean;
  antiSurveillancePledge: boolean;
  amenities: string[];
  amenitiesAr: string[];
  houseRules: string[];
  houseRulesAr: {
    noSmoking: boolean;
    noVisitors: boolean;
    quietHoursAr: string;
    curfewHourAr: string;
    exteriorBuildingCameraOnly: boolean;
  };
  nightlyPrice: number;
  basePricePerNight: number;
  pricePerNightEgp: number;
  securityDeposit: number;
  securityDepositAmount: number;
  securityDepositEgp: number;
  isCsrSupported: boolean;
  csrSupported: boolean;
  csrDiscountPercent: number;
  isActive: boolean;
  isApproved: boolean;
  moderationStatus: string;
  moderationNotes?: string | null;
  images: string[];
  imageUrl: string;
  verificationVideoUrl?: string;
  bookedDates: string[];
  distanceMeters?: number;
  completedStaysCount: number;
  host: {
    id: string;
    fullName: string;
    fullNameAr: string;
    avatarInitials: string;
    trustScore: number;
    isVerified: boolean;
    verifiedNationalId: boolean;
    responseRatePercent: number | null;
    responseTimeMinutes: number | null;
    completedStaysCount: number;
    maskedPhone: string;
    phoneNumber?: string;
  };
  availabilities: Array<{
    date: string;
    status: string;
    lockedUntil: string | null;
  }>;
  createdAt: string;
  createdAtIso: string;
  isPaused: boolean;
  status: string;
  isAvailable: boolean;
  isOwner?: boolean;
}

/**
 * يحول كيان العقار والعلاقات المرتبطة به إلى كائن SerializedPropertyDto آمن للعرض العام،
 * مع تشويش الإحداثيات وحساب المسافات لأقرب معلم جامعي أو طبي وتطبيق حجب أرقام الهواتف.
 * @param prop كائن العقار مع علاقاته من قاعدة البيانات
 * @param refLat خط عرض نقطة المرجع الاختيارية لحساب المسافة
 * @param refLng خط طول نقطة المرجع الاختيارية لحساب المسافة
 * @returns كائن SerializedPropertyDto مكتمل وجاهز للواجهة
 */
export function serializePublicProperty(
  prop: PropertyWithRelations,
  refLat?: number,
  refLng?: number,
): SerializedPropertyDto {
  const sortedImageKeys =
    prop.images && prop.images.length > 0
      ? [...prop.images]
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((img) => img.imageUrl)
          .filter(Boolean)
      : [];

  const imageUrls = sortedImageKeys
    .map((key) => resolvePublicAssetUrl(key))
    .filter(Boolean);

  const propLat = Number(prop.obfuscatedLat ?? prop.exactLat ?? 30.0318);
  const propLng = Number(prop.obfuscatedLng ?? prop.exactLng ?? 31.2285);

  const hasReferencePoint =
    typeof refLat === 'number' &&
    Number.isFinite(refLat) &&
    typeof refLng === 'number' &&
    Number.isFinite(refLng);

  let computedDistanceMeters: number;
  if (hasReferencePoint) {
    computedDistanceMeters = GeoCoordinatesVO.distanceMeters(
      refLat as number,
      refLng as number,
      propLat,
      propLng,
    );
  } else {
    // Compute exact Haversine distance to the nearest hospital/university landmark
    let minMeters = Infinity;
    for (let i = 0; i < REFERENCE_LANDMARK_COORDS.length; i++) {
      const lm = REFERENCE_LANDMARK_COORDS[i];
      let d = GeoCoordinatesVO.distanceMeters(lm.lat, lm.lng, propLat, propLng);
      if (d < 20 && prop.obfuscatedLat && prop.obfuscatedLng) {
        d = GeoCoordinatesVO.distanceMeters(
          lm.lat,
          lm.lng,
          Number(prop.obfuscatedLat),
          Number(prop.obfuscatedLng),
        );
      }
      if (d < minMeters) minMeters = d;
    }
    computedDistanceMeters = Number.isFinite(minMeters) ? minMeters : 320;
  }

  const distanceMeters = hasReferencePoint ? computedDistanceMeters : undefined;
  const landmarkDistanceMeters = Math.max(45, Math.round(computedDistanceMeters));
  const completedStaysCount = prop._count?.bookings ?? 0;

  const propAny = prop as any;
  const amenitiesList = Array.isArray(prop.amenities)
    ? (prop.amenities as string[])
    : [];
  const houseRulesList = Array.isArray(prop.houseRules)
    ? (prop.houseRules as string[])
    : [];
  const customOwnerRules = Array.isArray(propAny.customOwnerRules)
    ? (propAny.customOwnerRules as unknown[])
        .map((r) => String(r ?? '').trim())
        .filter(Boolean)
    : houseRulesList;
  const rentalMode = normalizeRentalMode(propAny.rentalMode, prop.unitType);
  const totalRooms = Math.max(1, Number(propAny.totalRooms ?? 1));
  const availableRooms = Math.max(
    0,
    Number(
      propAny.effectiveAvailableRooms ??
        propAny.availableRooms ??
        totalRooms,
    ),
  );
  const targetAudience = normalizeTargetAudience(
    propAny.targetAudience,
    prop.allowedGender,
  );
  const roomDetails: RoomDetailItem[] = Array.isArray(propAny.roomDetailsJson)
    ? (propAny.roomDetailsJson as RoomDetailItem[])
    : [];

  const availabilities = (prop.availabilities || []).map((a) => ({
    date:
      a.date instanceof Date
        ? a.date.toISOString().slice(0, 10)
        : String(a.date ?? '').slice(0, 10),
    status: a.status ?? 'AVAILABLE',
    lockedUntil:
      a.lockedUntil instanceof Date
        ? a.lockedUntil.toISOString()
        : a.lockedUntil
          ? String(a.lockedUntil)
          : null,
  }));

  const bookedDates = availabilities
    .filter((a) => a.status !== 'AVAILABLE')
    .map((a) => a.date);

  const hostParts = ((prop.host?.fullName) || '').trim().split(/\s+/);
  const avatarInitials =
    hostParts.length >= 2
      ? `${hostParts[0][0] || 'م'}.${hostParts[1][0] || 'ر'}`
      : 'م.ر';

  return {
    id: prop.id,
    hostId: prop.hostId,
    title: prop.title ?? '',
    titleAr: prop.title ?? '',
    description: prop.description ?? '',
    subtitleAr: prop.description ?? '',
    unitType: prop.unitType,
    unitTypeLabelAr:
      UNIT_TYPE_LABELS_AR[prop.unitType] || 'شقة كاملة مستقلة',
    governorate: prop.governorate,
    governorateAr:
      GOVERNORATE_LABELS_AR[String(prop.governorate || '').toLowerCase()] ||
      prop.governorate,
    city: prop.city,
    safeZoneId: `sz-${prop.governorate}`,
    safeZoneName: prop.safeZoneName,
    safeZoneNameAr: prop.safeZoneName,
    distanceFromLandmarkMeters: landmarkDistanceMeters,
    walkingMinutes: Math.max(1, Math.round(landmarkDistanceMeters / 80)),
    obfuscatedLat: prop.obfuscatedLat,
    obfuscatedLng: prop.obfuscatedLng,
    approxLatitude: prop.obfuscatedLat,
    approxLongitude: prop.obfuscatedLng,
    safeCircleRadiusMeters: SAFE_CIRCLE_RADIUS_METERS,
    floorNumber: prop.floorNumber,
    hasElevator: prop.hasElevator,
    maxOccupants: prop.maxOccupants,
    allowedGender: prop.allowedGender,
    allowedGenderLabelAr:
      ALLOWED_GENDER_LABELS_AR[prop.allowedGender] ||
      getTargetAudienceLabelAr(targetAudience),
    rentalMode,
    rentalModeLabelAr: getRentalModeLabelAr(rentalMode),
    totalRooms,
    availableRooms,
    remainingRoomsLabelAr: formatRemainingRoomsAr(
      rentalMode,
      availableRooms,
      totalRooms,
    ),
    roomDetails,
    targetAudience,
    targetAudienceLabelAr: getTargetAudienceLabelAr(targetAudience),
    customOwnerRules,
    hasHallCamera: prop.hasHallCamera,
    antiSurveillancePledge: prop.antiSurveillancePledge,
    amenities: amenitiesList,
    amenitiesAr: amenitiesList,
    houseRules: houseRulesList,
    houseRulesAr: {
      noSmoking: true,
      noVisitors: prop.allowedGender !== 'families_only',
      quietHoursAr: '١١:٠٠ مساءً - ٧:٠٠ صباحاً',
      curfewHourAr: '١٢:٠٠ منتصف الليل',
      exteriorBuildingCameraOnly: true,
    },
    nightlyPrice: Number(prop.nightlyPrice),
    basePricePerNight: Number(prop.nightlyPrice),
    pricePerNightEgp: Number(prop.nightlyPrice),
    securityDeposit: Number(prop.securityDeposit),
    securityDepositAmount: Number(prop.securityDeposit),
    securityDepositEgp: Number(prop.securityDeposit),
    isCsrSupported: prop.isCsrSupported,
    csrSupported: prop.isCsrSupported,
    csrDiscountPercent: prop.isCsrSupported
      ? Math.round(CSR_DISCOUNT_RATE * 100)
      : 0,
    isActive: prop.isActive,
    isPaused: !prop.isActive,
    status: !prop.isActive
      ? 'PAUSED'
      : (prop.moderationStatus || '').toUpperCase() === 'REJECTED' || (prop.moderationStatus || '').toUpperCase() === 'SUSPENDED'
        ? 'SUSPENDED'
        : !prop.isApproved
          ? 'PENDING_APPROVAL'
          : 'ACTIVE',
    isAvailable: Boolean(prop.isActive && prop.isApproved && (prop.moderationStatus || 'APPROVED').toUpperCase() === 'APPROVED'),
    isApproved: prop.isApproved,
    moderationStatus: (prop.moderationStatus || 'APPROVED').toLowerCase(),
    moderationNotes: prop.moderationNotes ?? null,
    images: imageUrls,
    imageUrl: imageUrls[0] || '',
    verificationVideoUrl: prop.verificationVideoKey
      ? resolvePublicAssetUrl(prop.verificationVideoKey)
      : undefined,
    bookedDates,
    distanceMeters:
      distanceMeters !== undefined ? Math.round(distanceMeters) : undefined,
    completedStaysCount,
    host: {
      id: prop.host?.id || prop.hostId,
      fullName: prop.host?.fullName ?? '',
      fullNameAr: prop.host?.fullName ?? '',
      avatarInitials,
      trustScore: Number(prop.host?.trustScore ?? 5.0),
      isVerified: Boolean(prop.host?.isKycVerified ?? false),
      verifiedNationalId: Boolean(prop.host?.isKycVerified ?? false),
      // Not yet tracked in PostgreSQL — returned as null instead of fabricated numbers
      responseRatePercent: null,
      responseTimeMinutes: null,
      completedStaysCount,
      maskedPhone: maskPhoneNumber(prop.host?.phoneNumber || ''),
    },
    availabilities,
    createdAt: toSafeIso(prop.createdAt),
    createdAtIso: toSafeIso(prop.createdAt),
  };
}

// --- Merged from create-property-comment.use-case.ts ---
/**
 * معلمات إنشاء تعليق جديد على العقار أو رد على تعليق قائم.
 */
export interface CreatePropertyCommentParams {
  propertyId: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  parentId?: string;
  content: string;
  rating?: number;
}

/**
 * كائن نقل بيانات الاستجابة بعد إنشاء التعليق.
 */
export interface PropertyCommentResponseDto {
  id: string;
  propertyId: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  parentId: string | null;
  content: string;
  rating: number | null;
  createdAt: string;
}

/**
 * خدمة حالة الاستخدام لإنشاء وفحص تعليقات العقارات في نظام رحال.
 */
@Injectable()
export class CreatePropertyCommentUseCase {
  constructor(
    @Inject(PROPERTY_REPOSITORY_PORT)
    private readonly propertyRepository: IPropertyRepository,
  ) {}

  /**
   * تنفيذ إضافة تعليق بعد التحقق من وجود العقار وتطهير النص من وسائل الاتصال المخالفة.
   * @param params بيانات التعليق
   * @returns كائن التعليق المنشأ
   * @throws {PropertyNotFoundException} إذا كان العقار غير موجود
   * @throws {CommentContactLeakBlockedException} في حال اكتشاف محاولة تسريب أرقام اتصال
   */
  async execute(
    params: CreatePropertyCommentParams,
  ): Promise<PropertyCommentResponseDto> {
    const existing = await this.propertyRepository.findById(params.propertyId);
    if (!existing) {
      throw new PropertyNotFoundException(CreatePropertyCommentUseCase.name);
    }

    const inspection = inspectInquiryChatMessage(params.content);
    if (!inspection.isClean) {
      await this.propertyRepository.recordSecurityCommentViolation?.({
        propertyId: params.propertyId,
        propertyTitle: existing.title || 'وحدة سكنية',
        hostId: existing.hostId,
        authorId: params.authorId,
        authorName: params.authorName,
        content: params.content,
        violations: inspection.violations,
      });
      throw new CommentContactLeakBlockedException(
        inspection.reason,
        CreatePropertyCommentUseCase.name,
      );
    }

    const created = await this.propertyRepository.createComment(params);
    return {
      id: created.id,
      propertyId: created.propertyId,
      authorId: created.authorId,
      authorName: created.authorName,
      authorRole: created.authorRole,
      parentId: created.parentId,
      content: created.content,
      rating: created.rating,
      createdAt: created.createdAt.toISOString(),
    };
  }
}

// --- Merged from create-property.use-case.ts ---
/**
 * أمر إنشاء عقار سكني جديد يحمل كافة التفاصيل المدخلة من المضيف وبيانات الثقة المعتمدة.
 */
export interface CreatePropertyCommand {
  hostId: string;
  /** Host trust snapshot from the authenticated PostgreSQL user (Smart Hybrid Trust Rule) */
  hostIsKycVerified: boolean;
  hostTrustScore: number;
  title: string;
  description: string;
  unitType: UnitType;
  governorate: string;
  city?: string;
  safeZoneName?: string;
  latitude: number;
  longitude: number;
  exactAddress: string;
  floorNumber?: number;
  hasElevator?: boolean;
  maxOccupants?: number;
  allowedGender?: AllowedGender;
  rentalMode?: RentalMode | string;
  totalRooms?: number;
  roomDetails?: Array<{ labelAr: string; nightlyPrice?: number; bedsCount?: number }>;
  targetAudience?: TargetAudience | string;
  customOwnerRules?: string[];
  hasHallCamera?: boolean;
  antiSurveillancePledge?: boolean;
  amenities?: string[];
  houseRules?: string[];
  nightlyPrice: number;
  securityDeposit?: number;
  isCsrSupported?: boolean;
  images?: string[];
  verificationVideoKey?: string;
}

/**
 * خدمة حالة الاستخدام لإنشاء العقارات وتطبيق معايير الأمان والخصوصية في منصة رحال.
 */
@Injectable()
export class CreatePropertyUseCase {
  constructor(
    @Inject(PROPERTY_REPOSITORY_PORT)
    private readonly propertyRepository: IPropertyRepository,
    private readonly encryptionService: EncryptionService,
    private readonly diskStorageService: DiskStorageService,
  ) {}

  /**
   * تنفيذ عملية إنشاء العقار السكني وحفظه في قاعدة البيانات.
   *
   * Creates a new property listing with:
   * 1. Anti-surveillance legal pledge enforcement (`antiSurveillancePledge !== false`)
   * 2. WGS84 validation + 150m–350m cryptographic spatial obfuscation (`GeoCoordinatesVO`)
   * 3. AES-256-GCM street address encryption (`EncryptionService`)
   * 4. Smart Hybrid Trust Rule publication decision (`decidePropertyPublication`)
   *
   * @param command مدخلات أمر إنشاء العقار وبيانات المضيف
   * @returns كائن العقار المنشأ بعد تجهيزه للعرض العام
   * @throws {IllegalSurveillancePledgeException} عند رفض الإقرار الأمني
   */
  async execute(
    command: CreatePropertyCommand,
  ): Promise<SerializedPropertyDto> {
    if (command.antiSurveillancePledge === false) {
      throw new IllegalSurveillancePledgeException(CreatePropertyUseCase.name);
    }

    const coords = new GeoCoordinatesVO(command.latitude, command.longitude);
    const encryptedAddress = this.encryptionService.encryptText(
      command.exactAddress,
    );
    const imageUrls = await this.diskStorageService.persistPropertyMediaBatch(
      command.images || [],
      'prop',
    );
    if (imageUrls.length === 0) {
      throw AppDomainException.badRequest({
        errorCode: 'PROPERTY_IMAGES_REQUIRED',
        messageAr: 'يرجى إرفاق صورة واحدة حقيقية على الأقل للوحدة السكنية قبل النشر',
        messageEn: 'At least one property photo is required before publishing',
        moduleName: 'properties',
        useCaseName: CreatePropertyUseCase.name,
      });
    }
    const verificationVideoKey = command.verificationVideoKey?.trim()
      ? await this.diskStorageService.persistPropertyVideo(
          command.verificationVideoKey,
          'video',
        )
      : undefined;

    const publication = decidePropertyPublication({
      isKycVerified: command.hostIsKycVerified,
      trustScore: command.hostTrustScore,
    });

    const rentalMode = normalizeRentalMode(command.rentalMode, command.unitType);
    const totalRooms =
      rentalMode === RentalMode.MULTI_ROOM
        ? Math.min(20, Math.max(2, Math.floor(Number(command.totalRooms) || 2)))
        : 1;
    const targetAudience = normalizeTargetAudience(
      command.targetAudience,
      command.allowedGender,
    );
    const allowedGender = targetAudienceToAllowedGender(targetAudience);
    const customOwnerRules = (
      command.customOwnerRules && command.customOwnerRules.length > 0
        ? command.customOwnerRules
        : command.houseRules || []
    )
      .map((r) => String(r ?? '').trim())
      .filter(Boolean);
    const houseRules =
      customOwnerRules.length > 0
        ? customOwnerRules
        : ['منع التدخين تماماً'];

    const created =
      await this.propertyRepository.createPropertyWithImagesAndCalendar({
        hostId: command.hostId,
        title: command.title,
        description: command.description,
        unitType: command.unitType,
        governorate: command.governorate,
        city: command.city || command.governorate,
        safeZoneName: command.safeZoneName || command.governorate,
        exactLat: coords.exactLat,
        exactLng: coords.exactLng,
        obfuscatedLat: coords.obfuscatedLat,
        obfuscatedLng: coords.obfuscatedLng,
        encryptedAddress,
        floorNumber: command.floorNumber ?? 1,
        hasElevator: command.hasElevator ?? true,
        maxOccupants: command.maxOccupants ?? 2,
        allowedGender,
        rentalMode,
        totalRooms,
        availableRooms: totalRooms,
        roomDetailsJson: command.roomDetails || [],
        targetAudience,
        customOwnerRules,
        hasHallCamera: command.hasHallCamera ?? false,
        antiSurveillancePledge: command.antiSurveillancePledge ?? true,
        amenities: command.amenities || ['wifi', 'air_conditioning'],
        houseRules,
        nightlyPrice: command.nightlyPrice,
        securityDeposit: command.securityDeposit ?? 200,
        isCsrSupported: command.isCsrSupported ?? false,
        imageUrls,
        verificationVideoKey,
        isApproved: publication.isApproved,
        moderationStatus: publication.moderationStatus,
      });

    return serializePublicProperty(created);
  }
}

// --- Merged from delete-property.use-case.ts ---
/**
 * نتيجة عملية حذف العقار، موضحاً الإجراء المتخذ وعدد الحجوزات المرتبطة.
 */
export interface DeletePropertyResult {
  propertyId: string;
  actionTaken: 'SOFT_DEACTIVATED_WITH_BOOKING_GUARD' | 'HARD_DELETED';
  bookingsCount: number;
  messageAr: string;
}

/**
 * خدمة حالة الاستخدام المسؤولة عن معالجة طلب حذف العقار بحماية تاريخ الحجوزات.
 */
@Injectable()
export class DeletePropertyUseCase {
  constructor(
    @Inject(PROPERTY_REPOSITORY_PORT)
    private readonly propertyRepository: IPropertyRepository,
  ) {}

  /**
   * ينفذ حذف العقار أو تعطيله وفقاً لوجود حجوزات تاريخية.
   * @param params معرف العقار وهوية المنفذ وصلاحيته
   * @returns كائن نتيجة الحذف
   * @throws {PropertyNotFoundException} في حال عدم وجود العقار
   * @throws {PropertyOwnershipException} في حال عدم امتلاك الصلاحية
   */
  async execute(params: {
    propertyId: string;
    actorId: string;
    actorRole: UserRole;
  }): Promise<DeletePropertyResult> {
    if (!params.propertyId || typeof params.propertyId !== 'string') {
      throw new PropertyNotFoundException(DeletePropertyUseCase.name);
    }
    const existing = await this.propertyRepository.findById(params.propertyId);
    if (!existing) {
      throw new PropertyNotFoundException(DeletePropertyUseCase.name);
    }

    if (
      params.actorRole !== UserRole.SUPER_ADMIN &&
      existing.hostId !== params.actorId
    ) {
      throw new PropertyOwnershipException(DeletePropertyUseCase.name);
    }

    if (
      params.actorRole !== UserRole.SUPER_ADMIN &&
      this.propertyRepository.countActiveBookingsForProperty
    ) {
      const activeCount =
        await this.propertyRepository.countActiveBookingsForProperty(
          params.propertyId,
        );
      if (activeCount > 0) {
        throw AppDomainException.conflict({
          errorCode: 'PROPERTY_HAS_ACTIVE_BOOKINGS',
          messageAr:
            'لا يمكن حذف أو إيقاف الوحدة السكنية حالياً لوجود حجوزات نشطة أو قائمة عليها',
          messageEn: 'Cannot delete property while active bookings exist',
          moduleName: 'properties',
          useCaseName: DeletePropertyUseCase.name,
        });
      }
    }

    const bookingsCount =
      await this.propertyRepository.countBookingsForProperty(params.propertyId);

    if (bookingsCount > 0) {
      await this.propertyRepository.softDeactivateProperty(params.propertyId);
      return {
        propertyId: params.propertyId,
        actionTaken: 'SOFT_DEACTIVATED_WITH_BOOKING_GUARD',
        bookingsCount,
        messageAr:
          'تم إيقاف عرض الوحدة بأمان (Soft-Deactivation) مع الاحتفاظ بسجلات الحجوزات والعقود التاريخية المرتبطة بها',
      };
    }

    await this.propertyRepository.hardDeleteProperty(params.propertyId);
    return {
      propertyId: params.propertyId,
      actionTaken: 'HARD_DELETED',
      bookingsCount: 0,
      messageAr: 'تم حذف الوحدة السكنية نهائياً بنجاح لعدم ارتباطها بأي حجوزات',
    };
  }
}

// --- Merged from get-property-by-id.use-case.ts ---
/**
 * خدمة حالة الاستخدام لجلب بيانات العقار بالمعرف.
 */
@Injectable()
export class GetPropertyByIdUseCase {
  constructor(
    @Inject(PROPERTY_REPOSITORY_PORT)
    private readonly propertyRepository: IPropertyRepository,
  ) {}

  /**
   * تنفيذ استعلام تفاصيل العقار بواسطة المعرف وتطبيق منطق الملكية والإتاحة.
   * @param propertyId معرف العقار
   * @param viewerUserId معرف المستخدم المشاهد (اختياري)
   * @param viewerRole دور المستخدم المشاهد (اختياري)
   * @returns كائن تفاصيل العقار المنسق
   * @throws {PropertyNotFoundException} إذا لم يتم العثور على العقار
   */
  async execute(
    propertyId: string,
    viewerUserId?: string,
    viewerRole?: string,
  ): Promise<SerializedPropertyDto> {
    if (!propertyId || typeof propertyId !== 'string') {
      throw new PropertyNotFoundException(GetPropertyByIdUseCase.name);
    }
    const property = await this.propertyRepository.findById(propertyId);
    if (!property) {
      throw new PropertyNotFoundException(GetPropertyByIdUseCase.name);
    }

    const isOwner = Boolean(
      viewerUserId &&
        (property.hostId === viewerUserId ||
          property.host?.id === viewerUserId ||
          (property.host as any)?.firebaseUid === viewerUserId),
    );
    const isAdmin = viewerRole === 'SUPER_ADMIN';

    const isPaused = !property.isActive;
    const upperModStatus = (property.moderationStatus || '').toUpperCase();
    const isSuspendedOrRejected =
      upperModStatus === 'SUSPENDED' || upperModStatus === 'REJECTED';
    const isPending = !property.isApproved || upperModStatus === 'PENDING_REVIEW';

    if ((isSuspendedOrRejected || isPending) && !isOwner && !isAdmin) {
      throw new PropertyNotFoundException(GetPropertyByIdUseCase.name);
    }

    const serialized = serializePublicProperty(property);
    serialized.isOwner = isOwner;

    if (isAdmin || isOwner) {
      serialized.host.phoneNumber = property.host?.phoneNumber || undefined;
    }

    if (isPaused && !isOwner && !isAdmin) {
      serialized.isAvailable = false;
      serialized.isPaused = true;
    }

    return serialized;
  }
}

// --- Merged from list-host-properties.use-case.ts ---
/**
 * خدمة حالة الاستخدام لجلب عقارات المضيف.
 */
@Injectable()
export class ListHostPropertiesUseCase {
  constructor(
    @Inject(PROPERTY_REPOSITORY_PORT)
    private readonly propertyRepository: IPropertyRepository,
  ) {}

  /**
   * تنفيذ جلب قائمة العقارات المرتبطة بمعرف مضيف محدد.
   * @param hostId معرف المضيف
   * @returns قائمة بالعقارات التابعة للمضيف
   */
  async execute(hostId: string): Promise<SerializedPropertyDto[]> {
    if (!hostId || typeof hostId !== 'string') {
      return [];
    }
    const rows = await this.propertyRepository.findByHostId(hostId);
    return rows.map((row) => serializePublicProperty(row));
  }
}

// --- Merged from list-property-comments.use-case.ts ---
/**
 * خدمة حالة الاستخدام لجلب قائمة تعليقات العقار.
 */
@Injectable()
export class ListPropertyCommentsUseCase {
  constructor(
    @Inject(PROPERTY_REPOSITORY_PORT)
    private readonly propertyRepository: IPropertyRepository,
  ) {}

  /**
   * تنفيذ استعلام التعليقات الخاصة بعقار معين بواسطة معرفه.
   * @param propertyId معرف العقار
   * @returns قائمة التعليقات المنسقة
   */
  async execute(propertyId: string): Promise<PropertyCommentResponseDto[]> {
    if (!propertyId || typeof propertyId !== 'string') {
      return [];
    }
    const comments = await this.propertyRepository.listComments(propertyId);
    return comments.map((c) => ({
      id: c.id,
      propertyId: c.propertyId,
      authorId: c.authorId,
      authorName: c.authorName,
      authorRole: c.authorRole,
      parentId: c.parentId,
      content: c.content,
      rating: c.rating,
      createdAt: c.createdAt.toISOString(),
    }));
  }
}

// --- Merged from manage-property-availability.use-case.ts ---
export interface SetPropertyAvailabilityBlockCommand {
  readonly propertyId: string;
  readonly actorId?: string;
  readonly actorRole?: string;
  readonly dates: readonly string[];
  readonly status?: 'BLOCKED_BY_HOST' | 'AVAILABLE';
}

@Injectable()
export class ManagePropertyAvailabilityUseCase {
  constructor(
    @Inject(PROPERTY_REPOSITORY_PORT)
    private readonly propertyRepo: IPropertyRepository,
  ) {}

  async listAvailability(propertyId: string, from?: string, to?: string) {
    const fromDate = from ? new Date(from) : undefined;
    const toDate = to ? new Date(to) : undefined;
    const items = await this.propertyRepo.listAvailabilities(
      propertyId,
      fromDate,
      toDate,
    );
    return items.map((i) => ({
      date:
        i.date instanceof Date
          ? i.date.toISOString().slice(0, 10)
          : String(i.date),
      status: i.status,
    }));
  }

  async setAvailabilityBlock(command: SetPropertyAvailabilityBlockCommand) {
    const existing = await this.propertyRepo.findById(command.propertyId);
    if (!existing) {
      throw new NotFoundException('العقار غير موجود');
    }
    if (
      command.actorRole !== 'SUPER_ADMIN' &&
      existing.hostId !== command.actorId
    ) {
      throw new ForbiddenException(
        'لا تملك صلاحية تعديل تقويم الإشغال لهذا العقار',
      );
    }

    const dates = (command.dates || [])
      .map((d) => new Date(d))
      .filter((d) => !isNaN(d.getTime()));
    const status =
      command.status === 'AVAILABLE'
        ? PropertyAvailabilityStatus.AVAILABLE
        : PropertyAvailabilityStatus.BLOCKED_BY_HOST;

    const count = await this.propertyRepo.setAvailabilityStatus(
      command.propertyId,
      dates,
      status,
    );
    return {
      success: true,
      updatedCount: count,
      propertyId: command.propertyId,
      status,
    };
  }
}

// --- Merged from search-properties.use-case.ts ---
/**
 * Searches approved properties, applies radius filtering, sorts by price/rating/distance/relevance,
 * and returns a paginated list of public property DTOs.
 */
@Injectable()
export class SearchPropertiesUseCase {
  constructor(
    @Inject(PROPERTY_REPOSITORY_PORT)
    private readonly propertyRepository: IPropertyRepository,
  ) {}

  async execute(
    criteria: SearchPropertiesCriteria,
  ): Promise<SerializedPropertyDto[]> {
    const rows = await this.propertyRepository.searchActiveProperties(criteria);

    const limit = Math.min(100, Math.max(1, Number(criteria.limit) || 30));
    const page = Math.max(1, Number(criteria.page) || 1);
    const offset = (page - 1) * limit;

    const hasGeo =
      typeof criteria.latitude === 'number' &&
      Number.isFinite(criteria.latitude) &&
      typeof criteria.longitude === 'number' &&
      Number.isFinite(criteria.longitude);

    const hasQuery =
      typeof criteria.searchQuery === 'string' &&
      criteria.searchQuery.trim().length > 0;

    const sortBy =
      criteria.sortBy ||
      (hasGeo && !hasQuery ? 'nearest' : hasQuery ? 'relevance' : 'newest');

    const maxRadius = criteria.radiusMeters;

    const candidates = rows
      .map((row) => {
        const dto = serializePublicProperty(
          row,
          hasGeo ? criteria.latitude : undefined,
          hasGeo ? criteria.longitude : undefined,
        );
        return {
          dto,
          relevance: hasQuery
            ? computePropertyRelevanceScore(row as any, criteria.searchQuery)
            : 0,
          createdMs: new Date(dto.createdAtIso || dto.createdAt || 0).getTime(),
        };
      })
      .filter(({ dto }) => {
        if (hasGeo && maxRadius !== undefined && dto.distanceMeters !== undefined) {
          return dto.distanceMeters <= maxRadius;
        }
        return true;
      });

    candidates.sort((a, b) => {
      if (sortBy === 'price_asc') {
        return a.dto.nightlyPrice - b.dto.nightlyPrice || b.createdMs - a.createdMs;
      }
      if (sortBy === 'price_desc') {
        return b.dto.nightlyPrice - a.dto.nightlyPrice || b.createdMs - a.createdMs;
      }
      if (sortBy === 'rating') {
        return (
          (b.dto.host?.trustScore ?? 0) - (a.dto.host?.trustScore ?? 0) ||
          (b.dto.completedStaysCount ?? 0) - (a.dto.completedStaysCount ?? 0) ||
          b.createdMs - a.createdMs
        );
      }
      if (sortBy === 'nearest' && hasGeo) {
        return (
          (a.dto.distanceMeters ?? Number.MAX_SAFE_INTEGER) -
          (b.dto.distanceMeters ?? Number.MAX_SAFE_INTEGER)
        );
      }
      if (sortBy === 'relevance' && hasQuery) {
        if (b.relevance !== a.relevance) return b.relevance - a.relevance;
        if (hasGeo) {
          const da = a.dto.distanceMeters ?? Number.MAX_SAFE_INTEGER;
          const db = b.dto.distanceMeters ?? Number.MAX_SAFE_INTEGER;
          if (da !== db) return da - db;
        }
      }
      return b.createdMs - a.createdMs;
    });

    return candidates.slice(offset, offset + limit).map((item) => item.dto);
  }
}

// --- Merged from update-property.use-case.ts ---
/**
 * أمر تحديث بيانات عقار سكني قائم، متضمناً الحقول المراد تعديلها وهوية المنفذ وصلاحيته.
 */
export interface UpdatePropertyCommand {
  propertyId: string;
  actorId: string;
  actorRole: UserRole;
  title?: string;
  description?: string;
  unitType?: UnitType;
  governorate?: string;
  city?: string;
  safeZoneName?: string;
  latitude?: number;
  longitude?: number;
  exactAddress?: string;
  floorNumber?: number;
  hasElevator?: boolean;
  maxOccupants?: number;
  allowedGender?: AllowedGender;
  rentalMode?: RentalMode | string;
  totalRooms?: number;
  roomDetails?: Array<{ labelAr: string; nightlyPrice?: number; bedsCount?: number }>;
  targetAudience?: TargetAudience | string;
  customOwnerRules?: string[];
  hasHallCamera?: boolean;
  antiSurveillancePledge?: boolean;
  amenities?: string[];
  houseRules?: string[];
  nightlyPrice?: number;
  securityDeposit?: number;
  isCsrSupported?: boolean;
  isActive?: boolean;
  images?: string[];
}

/**
 * خدمة حالة الاستخدام لتحديث العقارات وإدارة قواعد الإشراف والأمان.
 */
@Injectable()
export class UpdatePropertyUseCase {
  constructor(
    @Inject(PROPERTY_REPOSITORY_PORT)
    private readonly propertyRepository: IPropertyRepository,
    private readonly encryptionService: EncryptionService,
    private readonly diskStorageService: DiskStorageService,
  ) {}

  /**
   * تنفيذ تحديث العقار بعد التحقق من الملكية والتعهد الأمني وتحديث الإحداثيات والصور.
   * @param command أمر التحديث
   * @returns كائن العقار المحدث بصيغته النهائية
   * @throws {PropertyNotFoundException} إذا لم يوجد العقار
   * @throws {PropertyOwnershipException} إذا لم يكن المنفذ هو المالك أو مشرفاً عاماً
   * @throws {IllegalSurveillancePledgeException} عند الإخلال بالتعهد الأمني
   */
  async execute(
    command: UpdatePropertyCommand,
  ): Promise<SerializedPropertyDto> {
    const existing = await this.propertyRepository.findById(command.propertyId);
    if (!existing) {
      throw new PropertyNotFoundException(UpdatePropertyUseCase.name);
    }

    if (
      command.actorRole !== UserRole.SUPER_ADMIN &&
      existing.hostId !== command.actorId
    ) {
      throw new PropertyOwnershipException(UpdatePropertyUseCase.name);
    }

    if (command.antiSurveillancePledge === false) {
      throw new IllegalSurveillancePledgeException(UpdatePropertyUseCase.name);
    }

    let coords: GeoCoordinatesVO | undefined;
    if (
      typeof command.latitude === 'number' &&
      typeof command.longitude === 'number'
    ) {
      coords = new GeoCoordinatesVO(command.latitude, command.longitude);
    }

    const encryptedAddress = command.exactAddress
      ? this.encryptionService.encryptText(command.exactAddress)
      : undefined;

    const imageUrls =
      command.images && command.images.length > 0
        ? await this.diskStorageService.persistPropertyMediaBatch(
            command.images,
            'prop',
          )
        : undefined;

    // Smart Hybrid Trust Rule: content edits by an untrusted host re-enter PENDING_REVIEW.
    // Trusted hosts keep the current moderation state (never auto-overrides an admin rejection).
    const { propertyId: _pid, actorId: _aid, actorRole: _role, isActive: _active, ...contentFields } =
      command;
    const isContentEdit = Object.values(contentFields).some(
      (value) => value !== undefined,
    );
    const publication =
      command.actorRole !== UserRole.SUPER_ADMIN && isContentEdit
        ? decidePropertyPublication(existing.host)
        : undefined;
    const moderationPatch =
      publication && !publication.isApproved
        ? {
            isApproved: false,
            moderationStatus: 'PENDING_REVIEW' as const,
          }
        : {};

    const existingTotalRooms = Math.max(1, Number((existing as any).totalRooms ?? 1));
    const existingAvailableRooms = Math.min(
      existingTotalRooms,
      Math.max(0, Number((existing as any).availableRooms ?? existingTotalRooms)),
    );
    const occupiedRooms = Math.max(0, existingTotalRooms - existingAvailableRooms);

    const nextRentalMode =
      command.rentalMode !== undefined
        ? normalizeRentalMode(command.rentalMode, command.unitType ?? existing.unitType)
        : undefined;
    const nextTotalRooms =
      nextRentalMode !== undefined || command.totalRooms !== undefined
        ? (nextRentalMode ?? (existing as any).rentalMode ?? RentalMode.WHOLE_APARTMENT) ===
          RentalMode.MULTI_ROOM
          ? Math.min(
              20,
              Math.max(
                2,
                Math.floor(
                  Number(command.totalRooms ?? (existing as any).totalRooms ?? 2),
                ),
              ),
            )
          : 1
        : undefined;
    if (nextTotalRooms !== undefined && nextTotalRooms < occupiedRooms) {
      throw AppDomainException.conflict({
        errorCode: 'PROPERTY_CAPACITY_BELOW_OCCUPIED',
        messageAr: `لا يمكن تقليل عدد الغرف إلى (${nextTotalRooms}) لوجود (${occupiedRooms}) غرف محجوزة حالياً`,
        messageEn: `Cannot reduce totalRooms to ${nextTotalRooms} while ${occupiedRooms} rooms are currently occupied`,
        moduleName: 'properties',
        useCaseName: UpdatePropertyUseCase.name,
      });
    }
    const nextTargetAudience =
      command.targetAudience !== undefined || command.allowedGender !== undefined
        ? normalizeTargetAudience(command.targetAudience, command.allowedGender)
        : undefined;
    const nextAllowedGender = nextTargetAudience
      ? targetAudienceToAllowedGender(nextTargetAudience)
      : command.allowedGender;
    const nextCustomRules =
      command.customOwnerRules !== undefined
        ? command.customOwnerRules.map((r) => String(r ?? '').trim()).filter(Boolean)
        : command.houseRules !== undefined
          ? command.houseRules.map((r) => String(r ?? '').trim()).filter(Boolean)
          : undefined;

    const updated = await this.propertyRepository.updateProperty(
      command.propertyId,
      {
        title: command.title,
        description: command.description,
        unitType: command.unitType,
        governorate: command.governorate,
        city: command.city,
        safeZoneName: command.safeZoneName,
        exactLat: coords?.exactLat,
        exactLng: coords?.exactLng,
        obfuscatedLat: coords?.obfuscatedLat,
        obfuscatedLng: coords?.obfuscatedLng,
        encryptedAddress,
        floorNumber: command.floorNumber,
        hasElevator: command.hasElevator,
        maxOccupants: command.maxOccupants,
        allowedGender: nextAllowedGender,
        rentalMode: nextRentalMode,
        totalRooms: nextTotalRooms,
        ...(nextTotalRooms !== undefined
          ? {
              availableRooms: Math.max(0, nextTotalRooms - occupiedRooms),
            }
          : {}),
        roomDetailsJson: command.roomDetails,
        targetAudience: nextTargetAudience,
        customOwnerRules: nextCustomRules,
        hasHallCamera: command.hasHallCamera,
        antiSurveillancePledge: command.antiSurveillancePledge,
        amenities: command.amenities,
        houseRules: nextCustomRules ?? command.houseRules,
        nightlyPrice: command.nightlyPrice,
        securityDeposit: command.securityDeposit,
        isCsrSupported: command.isCsrSupported,
        isActive: command.isActive,
        imageUrls,
        ...moderationPatch,
      },
    );

    return serializePublicProperty(updated);
  }
}
