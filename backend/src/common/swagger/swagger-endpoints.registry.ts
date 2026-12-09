/**
 * ============================================================================
 * Rahal (رحال) — Complete 122-Endpoint OpenAPI / Swagger Documentation Registry
 * ============================================================================
 * Single Source of Truth for:
 *  - Swagger UI interactive documentation (`/api/v1/docs`)
 *  - OpenAPI 3.0 JSON & YAML exports (`docs/api/openapi.json`, `docs/api/openapi.yaml`)
 *  - Automated Postman v2.1 Collection generator (`docs/api/postman/`)
 *
 * Every single route in the NestJS backend is explicitly documented with:
 *  1. Clear Arabic + English purpose & business rules (الهدف وقواعد العمل).
 *  2. Exact Auth / Guard / RBAC / Admin Permission requirements.
 *  3. Strict DTO-compliant request examples (safe under `forbidNonWhitelisted: true`).
 *  4. Realistic response examples & error responses matching `GlobalExceptionFilter`.
 */

export const SWAGGER_SEED_IDS = {
  GUEST_ID: '00000000-0000-4000-8000-000000000001',
  HOST_ID: '00000000-0000-4000-8000-000000000002',
  SUPER_ADMIN_ID: '00000000-0000-4000-8000-000000000003',
  HOST_ALEX_ID: '00000000-0000-4000-8000-000000000004',
  PROPERTY_ID: '10000000-0000-4000-8000-000000000101',
  BOOKING_ID: '20000000-0000-4000-8000-000000000201',
  PAYOUT_ID: '30000000-0000-4000-8000-000000000301',
  DISPUTE_ID: '40000000-0000-4000-8000-000000000401',
  CONTRACT_VERSION_ID: '50000000-0000-4000-8000-000000000501',
  CLAIM_ID: '60000000-0000-4000-8000-000000000601',
  COUPON_ID: '70000000-0000-4000-8000-000000000701',
  NOTIFICATION_ID: '80000000-0000-4000-8000-000000000801',
  DEPOSIT_ID: '85000000-0000-4000-8000-000000000851',
  FLAGGED_INQUIRY_ID: '88000000-0000-4000-8000-000000000881',
  COMMENT_ID: '90000000-0000-4000-8000-000000000901',
  EVIDENCE_FILENAME: 'ev-9f86d081884c7d65-m4abc123.jpg',
  KYC_FILENAME: 'kyc-00000000-0000-4000-8000-000000000001-front.jpg',
  SHA256_SAMPLE:
    '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
  POLICE_REF_SAMPLE: 'EG-FORENSIC-2026-A91B4C',
} as const;

export type PostmanRoleToken = 'none' | 'guest' | 'host' | 'admin' | 'any';

export interface SwaggerExampleOption {
  summary: string;
  description?: string;
  value: unknown;
}

export interface EndpointDocEntry {
  /** Short bilingual title used in Postman request naming & Swagger enrichment */
  titleAr?: string;
  /** Rich Markdown explanation: what it does, why it exists, guards, business rules */
  description: string;
  /** Backend folder / owner tag for developer onboarding */
  ownerModule?: string;
  /** Which token Postman should prefer when calling this endpoint */
  recommendedRole?: PostmanRoleToken;
  /** Request body examples (strictly DTO-compliant) */
  requestExamples?: Record<string, SwaggerExampleOption>;
  /** Expected HTTP success status code */
  responseStatus?: '200' | '201';
  responseDescription?: string;
  responseExample?: unknown;
  /** Set when endpoint streams binary content (PDF, image, video) */
  binaryResponseContentType?: string;
  /** Extra status code error examples (e.g. 400, 402, 409) */
  extraResponses?: Record<
    string,
    {
      description: string;
      example: Record<string, unknown>;
    }
  >;
}

/**
 * Bilingual standardized error schema matching `GlobalExceptionFilter` in `app-domain.exception.ts`.
 */
export const STANDARDIZED_ERROR_SCHEMA = {
  type: 'object',
  required: [
    'statusCode',
    'errorCode',
    'messageAr',
    'messageEn',
    'moduleName',
    'useCaseName',
    'timestamp',
    'path',
  ],
  properties: {
    statusCode: { type: 'number', example: 400 },
    errorCode: { type: 'string', example: 'VALIDATION_FAILED' },
    messageAr: {
      type: 'string',
      example: 'البيانات المدخلة غير صالحة أو غير مكتملة، يرجى المراجعة.',
    },
    messageEn: {
      type: 'string',
      example: 'Validation failed for request payload',
    },
    moduleName: { type: 'string', example: 'bookings' },
    useCaseName: { type: 'string', example: 'HttpValidationOrGuardLayer' },
    timestamp: { type: 'string', format: 'date-time', example: '2026-12-09T10:00:00.000Z' },
    path: { type: 'string', example: '/api/v1/bookings/request' },
    details: {
      type: 'object',
      nullable: true,
      description: 'Optional structured diagnostic context (omitted for 5xx in production)',
      additionalProperties: true,
    },
  },
} as const;

export function buildErrorResponseSpec(
  statusCode: number,
  description: string,
  errorCode: string,
  messageEn: string,
  messageAr: string,
  path: string,
  useCaseName = 'HttpValidationOrGuardLayer',
) {
  return {
    description,
    content: {
      'application/json': {
        schema: { $ref: '#/components/schemas/StandardizedErrorResponse' },
        example: {
          statusCode,
          errorCode,
          messageAr,
          messageEn,
          moduleName: path.split('/')[3] || 'core',
          useCaseName,
          timestamp: '2026-12-09T10:00:00.000Z',
          path,
        },
      },
    },
  };
}

/**
 * Optional query parameters that NestJS may mark required when @ApiQuery is omitted.
 */
export const OPTIONAL_QUERY_PARAMS_BY_ROUTE: Readonly<
  Record<string, ReadonlyArray<string>>
> = {
  'GET /api/v1/verification/lookup': ['q', 'hash', 'ref'],
  'GET /api/v1/admin/users': ['search', 'q'],
  'GET /api/v1/admin/lookup': ['q', 'search'],
  'GET /api/v1/admin/disputes': ['search', 'q'],
  'GET /api/v1/admin/contracts': ['search', 'q'],
  'GET /api/v1/admin/inquiries/thread': ['senderId', 'guestId', 'receiverId'],
  'GET /api/v1/properties/{id}/availability': ['from', 'to'],
  'POST /api/v1/properties/upload-images': ['prefix'],
  'POST /api/v1/properties/upload-image': ['prefix'],
  'GET /api/v1/inquiries/{propertyId}': ['guestId'],
  'GET /api/v1/notifications': ['userId'],
  'GET /api/v1/contracts/{bookingId}/download': ['format'],
};

/**
 * Standardized Path & Query parameter descriptions and realistic examples.
 */
export const PARAM_METADATA_MAP: Readonly<
  Record<string, { description: string; example: string | number }>
> = {
  id: {
    description: 'معرّف السجل الفريد (UUID) — Record UUID',
    example: SWAGGER_SEED_IDS.BOOKING_ID,
  },
  bookingId: {
    description: 'معرّف الحجز (Booking UUID)',
    example: SWAGGER_SEED_IDS.BOOKING_ID,
  },
  propertyId: {
    description: 'معرّف الوحدة السكنية (Property UUID)',
    example: SWAGGER_SEED_IDS.PROPERTY_ID,
  },
  hostId: {
    description: 'معرّف المالك / المضيف (Host UUID)',
    example: SWAGGER_SEED_IDS.HOST_ID,
  },
  guestId: {
    description: 'معرّف الضيف / المستأجر (Guest UUID)',
    example: SWAGGER_SEED_IDS.GUEST_ID,
  },
  userId: {
    description: 'معرّف المستخدم (User UUID)',
    example: SWAGGER_SEED_IDS.GUEST_ID,
  },
  senderId: {
    description: 'معرّف مرسل الرسالة (Sender UUID)',
    example: SWAGGER_SEED_IDS.GUEST_ID,
  },
  receiverId: {
    description: 'معرّف مستقبل الرسالة (Receiver UUID)',
    example: SWAGGER_SEED_IDS.HOST_ID,
  },
  filename: {
    description: 'اسم الملف المحمي المرفوع على الخادم — Protected file name',
    example: SWAGGER_SEED_IDS.EVIDENCE_FILENAME,
  },
  refNumber: {
    description: 'رقم مرجع محضر الشرطة الجنائي — Forensic Police Report Reference',
    example: SWAGGER_SEED_IDS.POLICE_REF_SAMPLE,
  },
  hash: {
    description: 'بصمة التشفير SHA-256 كاملة أو بادئة — Full/prefix SHA-256 hash',
    example: SWAGGER_SEED_IDS.SHA256_SAMPLE,
  },
  q: {
    description: 'نص البحث العام أو البصمة أو الرقم المرجعي — Universal search query / hash / ref',
    example: 'المعادي',
  },
  search: {
    description: 'نص البحث لتصفية النتائج — Filter search string',
    example: 'guest.demo@example.com',
  },
  ref: {
    description: 'رقم مرجع المحضر الجنائي (بديل لـ hash أو q)',
    example: SWAGGER_SEED_IDS.POLICE_REF_SAMPLE,
  },
  searchQuery: {
    description: 'بحث نصي عربي/إنجليزي مع توحيد الهمزات (أ/إ/آ، ة/ه)',
    example: 'القصر العيني',
  },
  governorate: {
    description: 'اسم المحافظة المصرية (عربي أو إنجليزي — مثل Cairo أو القاهرة)',
    example: 'Cairo',
  },
  unitType: {
    description: 'نوع الوحدة (private_room | shared_room | entire_apartment | hotel_bed)',
    example: 'private_room',
  },
  allowedGender: {
    description: 'الفئة المسموح لها (male_only | female_only | families_only | any)',
    example: 'families_only',
  },
  targetAudience: {
    description: 'الجمهور المستهدف للوحدة (FEMALES_ONLY | MALES_ONLY | FAMILIES_ONLY | ALL)',
    example: 'FAMILIES_ONLY',
  },
  rentalMode: {
    description: 'نمط التأجير (WHOLE_APARTMENT | MULTI_ROOM | SINGLE_ROOM)',
    example: 'WHOLE_APARTMENT',
  },
  minPrice: { description: 'الحد الأدنى لسعر الليلة (ج.م)', example: 100 },
  minPricePerNight: { description: 'مرادف minPrice (ج.م)', example: 100 },
  maxPrice: { description: 'الحد الأقصى لسعر الليلة (ج.م)', example: 900 },
  maxPricePerNight: { description: 'مرادف maxPrice (ج.م)', example: 900 },
  amenity: { description: 'فلتر المرافق (wifi | air_conditioning | elevator | kitchen)', example: 'elevator' },
  sortBy: {
    description: 'ترتيب النتائج (relevance | price_asc | price_desc | nearest | newest | rating)',
    example: 'price_asc',
  },
  hasElevator: { description: 'فلتر وجود مصعد (true | false)', example: 'true' },
  isCsrSupported: { description: 'فلتر الوحدات المدعومة مجتمعياً CSR (true | false)', example: 'true' },
  latitude: { description: 'خط العرض لمركز البحث الجغرافي', example: 30.0318 },
  exactLat: { description: 'خط العرض (مرادف)', example: 30.0318 },
  approxLat: { description: 'خط العرض التقريبي (مرادف)', example: 30.0318 },
  longitude: { description: 'خط الطول لمركز البحث الجغرافي', example: 31.2285 },
  exactLng: { description: 'خط الطول (مرادف)', example: 31.2285 },
  approxLng: { description: 'خط الطول التقريبي (مرادف)', example: 31.2285 },
  radiusMeters: { description: 'نطاق البحث بالمتر حول نقطة البحث (مثال: 3000 = 3 كم)', example: 3000 },
  checkInDate: { description: 'تاريخ الوصول (YYYY-MM-DD)', example: '2026-12-20' },
  checkOutDate: { description: 'تاريخ المغادرة (YYYY-MM-DD)', example: '2026-12-23' },
  from: { description: 'تاريخ بداية نطاق التقويم (YYYY-MM-DD)', example: '2026-12-01' },
  to: { description: 'تاريخ نهاية نطاق التقويم (YYYY-MM-DD)', example: '2026-12-31' },
  limit: { description: 'عدد النتائج في الصفحة الواحدة (1 إلى 100)', example: 20 },
  page: { description: 'رقم الصفحة (يبدأ من 1)', example: 1 },
  excludeHostId: {
    description: 'استبعاد عقارات مضيف محدد (UUID أو true لاستبعاد عقارات المستخدم الحالي)',
    example: 'true',
  },
  viewerUserId: { description: 'معرّف المشاهد (للتوافق الخلفي فقط — الهوية الفعلية من JWT)', example: SWAGGER_SEED_IDS.GUEST_ID },
  currentUserId: { description: 'مرادف viewerUserId', example: SWAGGER_SEED_IDS.GUEST_ID },
  guestGender: { description: 'جنس المستأجر لتنبيهات التوافق (male | female)', example: 'female' },
  guestType: { description: 'صفة المستأجر (patient | student | family | traveler)', example: 'student' },
  format: { description: 'صيغة تنزيل العقد (pdf افتراضياً أو json للمعاينة)', example: 'json' },
  prefix: { description: 'بادئة اسم الملف المرفوع اختيارية (prop | avatar | doc)', example: 'prop' },
};

/**
 * Realistic Egyptian-domain fallback examples for DTO schema properties.
 */
export const SCHEMA_PROPERTY_EXAMPLES: Readonly<Record<string, unknown>> = {
  role: 'GUEST',
  gender: 'female',
  authProvider: 'jwt',
  avatarUrl: '/uploads/properties/avatar-sample.jpg',
  googleIdToken: 'eyJhbGciOiJSUzI1NiIsImtpZCI6Imdvb2dsZS1vYXV0aC1rZXkifQ...',
  idFrontImage: '/api/v1/kyc/documents/kyc-front-sample.jpg',
  idFrontMedia: '/api/v1/kyc/documents/kyc-front-sample.jpg',
  idBackImage: '/api/v1/kyc/documents/kyc-back-sample.jpg',
  idBackMedia: '/api/v1/kyc/documents/kyc-back-sample.jpg',
  selfieLiveImage: '/api/v1/kyc/documents/kyc-selfie-sample.jpg',
  selfieLiveMedia: '/api/v1/kyc/documents/kyc-selfie-sample.jpg',
  intentProofImage: '/api/v1/kyc/documents/kyc-intent-sample.jpg',
  intentProofMedia: '/api/v1/kyc/documents/kyc-intent-sample.jpg',
  intentProofType: 'student_id',
  title: 'شقة هادئة مجهزة قرب مستشفى القصر العيني',
  description: 'شقة مكيفة بالكامل بالدور الثاني بمصعد، مناسبة للطلاب والمرضى ومرافقيهم على بُعد 5 دقائق سيراً.',
  unitType: 'entire_apartment',
  governorate: 'Cairo',
  city: 'المنيرة — السيدة زينب',
  safeZoneName: 'مستشفيات قصر العيني الجامعي - المنيرة',
  latitude: 30.0318,
  exactLat: 30.0318,
  approxLat: 30.0324,
  longitude: 31.2285,
  exactLng: 31.2285,
  approxLng: 31.2291,
  exactAddress: '18 شارع قصر العيني، عمارة الياسمين، الدور الثاني شقة 4، القاهرة',
  floorNumber: 2,
  hasElevator: true,
  maxOccupants: 3,
  allowedGender: 'families_only',
  rentalMode: 'WHOLE_APARTMENT',
  totalRooms: 2,
  roomDetails: [
    { labelAr: 'الغرفة الرئيسية', bedsCount: 2, nightlyPrice: 220 },
    { labelAr: 'غرفة المرافق', bedsCount: 1, nightlyPrice: 180 },
  ],
  targetAudience: 'FAMILIES_ONLY',
  customOwnerRules: ['ممنوع التدخين داخل الغرف', 'الالتزام بالهدوء بعد الساعة 11 مساءً'],
  hasHallCamera: false,
  antiSurveillancePledge: true,
  amenities: ['wifi', 'air_conditioning', 'elevator', 'kitchen'],
  houseRules: ['هدوء تام بعد 11 مساءً', 'ممنوع التدخين'],
  nightlyPrice: 450,
  basePricePerNight: 450,
  basePricePerNightEgp: 450,
  securityDeposit: 400,
  securityDepositAmount: 400,
  isCsrSupported: true,
  isActive: true,
  isPaused: false,
  images: ['/uploads/properties/sample-room-1.jpg'],
  verificationVideoKey: '/uploads/properties/video-walkthrough-sample.mp4',
  content: 'هل الوحدة قريبة من مدخل العيادات الخارجية وهل يوجد مصعد؟',
  commentText: 'هل الوحدة قريبة من مدخل العيادات الخارجية وهل يوجد مصعد؟',
  parentId: SWAGGER_SEED_IDS.COMMENT_ID,
  rating: 5,
  status: 'BLOCKED_BY_HOST',
  receiverId: SWAGGER_SEED_IDS.HOST_ID,
  recipientId: SWAGGER_SEED_IDS.HOST_ID,
  guestId: SWAGGER_SEED_IDS.GUEST_ID,
  propertyId: SWAGGER_SEED_IDS.PROPERTY_ID,
  companionsCount: 1,
  guestPurpose: 'إقامة دراسية / علاجية قصيرة',
  paymentMethod: 'wallet_escrow',
  applyCsrSubsidy: true,
  decision: 'APPROVE',
  reason: 'تمت مراجعة البيانات واعتماد الإجراء.',
  codeOrToken: '849201',
  otp: '849201',
  otpCode: '849201',
  checkInOtp: '849201',
  checkOutOtp: '637192',
  qrToken: 'RAHAL-CHECKIN-abcdef123456',
  checkInQrToken: 'RAHAL-CHECKIN-abcdef123456',
  checkOutQrToken: 'RAHAL-CHECKOUT-abcdef123456',
  handshakeOtp: '849201',
  biometricConfirmed: true,
  locationVerified: true,
  isAutomatedEscrowRelease: false,
  propertyConditionOk: true,
  claimDamages: false,
  scenario: 'GUEST_EARLY_CANCEL',
  notes: 'تأجيل موعد الامتحان أو الزيارة الطبية قبل الوصول بأكثر من 24 ساعة.',
  nightsStayed: 1,
  claimedAmount: 350,
  claimedAmountEgp: 350,
  evidenceImages: [`/api/v1/disputes/evidence/${SWAGGER_SEED_IDS.EVIDENCE_FILENAME}`],
  evidencePhotos: [`/api/v1/disputes/evidence/${SWAGGER_SEED_IDS.EVIDENCE_FILENAME}`],
  evidencePhotoUrls: [`/api/v1/disputes/evidence/${SWAGGER_SEED_IDS.EVIDENCE_FILENAME}`],
  evidenceImageUrls: [`/api/v1/disputes/evidence/${SWAGGER_SEED_IDS.EVIDENCE_FILENAME}`],
  adminRoleTier: 'ops_moderator',
  adminTier: 'ops_moderator',
  isKycVerified: true,
  accountStatus: 'ACTIVE',
  suspensionReason: 'مخالفة شروط الاستخدام',
  kycStatus: 'verified',
  kycRejectionReason: 'صورة البطاقة غير واضحة، يرجى إعادة الالتقاط',
  action: 'approve',
  isApproved: true,
  moderationStatus: 'APPROVED',
  moderationNotes: 'تمت مراجعة الصور واعتماد النشر.',
  isMandatory: true,
  preambleAr: 'تم تحرير هذا العقد الرقمي طبقاً لأحكام القانون المدني المصري وقانون الإيجارات رقم 4 لسنة 1996.',
  effectiveFrom: '2027-01-01T00:00:00.000Z',
  effectiveTo: '2028-01-01T00:00:00.000Z',
  publishImmediately: false,
  resolutionType: 'SPLIT_50_50',
  resolutionAction: 'split_mediation',
  adminNotes: 'تمت مراجعة الأدلة المصورة وتطبيق التسوية العادلة 50/50.',
  resolutionNotes: 'تسوية تحكيمية ملزمة للطرفين.',
  hostAwardAmountEgp: 100,
  guestRefundAmountEgp: 100,
  rejectionReason: 'بيانات المحفظة غير مطابقة للاسم الموثق.',
  transactionRef: 'INSTAPAY-REF-2026-99104',
  receiptUrl: '/uploads/properties/payout-receipt-sample.jpg',
  resolution: 'PARTIAL_SETTLEMENT',
  resolvedAmountEgp: 150,
  awardedAmountEgp: 150,
  approvedHostAmountEgp: 150,
  refundedGuestAmountEgp: 50,
  commissionType: 'PERCENTAGE',
  securityDepositMode: 'HOST_DEFINED',
  csrCommissionDiscountType: 'PERCENTAGE',
  contractPreambleAr: 'عقد إيجار مفروش قصير المدة محكوم بأحكام القانون رقم 4 لسنة 1996.',
  discountType: 'PERCENTAGE',
  discountValue: 15,
  maxUses: 100,
  validFrom: '2026-12-01T00:00:00.000Z',
  validUntil: '2027-06-01T23:59:59.000Z',
  descriptionAr: 'خصم 15% من عمولة المنصة',
  isPinned: true,
};

/**
 * Complete documentation registry covering ALL 122 Rahal API endpoints.
 * Keys follow exact format: `<METHOD> /api/v1/<path>`
 */
export const ENDPOINT_DOCS_REGISTRY: Readonly<Record<string, EndpointDocEntry>> = {
  // =========================================================================
  // 01. Health & Meta (4 endpoints)
  // =========================================================================
  'GET /api/v1/health': {
    titleAr: 'فحص صحة السيرفر وقاعدة البيانات',
    ownerModule: 'app.module.ts',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** فحص جاهزية الخادم واتصاله الحي بقاعدة بيانات **PostgreSQL** عبر استعلام `SELECT 1`.',
      '',
      '- **الصلاحية (Access):** مسار عام (`Public`) — يُستخدم في Liveness/Readiness probes وشاشات المراقبة.',
      '- **لماذا مهم؟** أول مسار يتم استدعاؤه للتأكد أن الـ API وقاعدة البيانات يعملان قبل تشغيل أي اختبارات.',
    ].join('\n'),
    responseExample: {
      status: 'ok',
      service: 'Rahal (رحال) Academic API',
      database: 'up',
      timestamp: '2026-12-09T10:00:00.000Z',
    },
  },
  'GET /api/v1/meta/landing-content': {
    titleAr: 'محتوى الصفحة الرئيسية والإحصائيات الحية',
    ownerModule: 'member_2_properties_discovery',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** جلب المحتوى الديناميكي للصفحة الرئيسية (نصوص Hero، إحصائيات المنصة الحية من PostgreSQL، أدوار المستخدمين، الضمانات، والأسئلة الشائعة).',
      '',
      '- **الصلاحية (Access):** عام (`Public`).',
      '- **لماذا مهم؟** يزيل النصوص والإحصائيات الثابتة (Hardcoded) من واجهة Flutter/Web.',
    ].join('\n'),
    responseExample: {
      hero: {
        titleAr: 'رحال — سكن آمن وموثق للطلاب والمرضى في مصر',
        subtitleAr: 'حجز موثق بضمان مالي كامل وعقد قانوني إلكتروني فوري.',
      },
      liveMetrics: {
        activePropertiesCount: 6,
        verifiedUsersCount: 4,
        completedBookingsCount: 1,
        supportedGovernoratesCount: 27,
      },
      guarantees: ['ضمان مالي Escrow', 'توثيق بالرقم القومي KYC', 'خصوصية موقع 500 متر'],
    },
  },
  'GET /api/v1/meta/csr-programs': {
    titleAr: 'برامج الدعم المجتمعي (CSR) للمستشفيات والجامعات',
    ownerModule: 'member_2_properties_discovery',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** استرجاع قائمة برامج المسؤولية المجتمعية والشركاء (المستشفيات والجامعات المؤهلة لخصم 35% من عمولة المنصة).',
      '',
      '- **الصلاحية (Access):** عام (`Public`) مع ترويسة `Cache-Control: public, max-age=3600`.',
    ].join('\n'),
    responseExample: [
      {
        id: 'csr-nci-cairo',
        titleAr: 'مبادرة دعم مرضى المعهد القومي للأورام',
        discountPercent: 35,
        fundedBy: 'PLATFORM_COMMISSION',
        governorate: 'Cairo',
      },
    ],
  },
  'GET /api/v1/meta/options': {
    titleAr: 'خيارات الفلترة والإنشاء (المحافظات، المعالم، المرافق)',
    ownerModule: 'member_2_properties_discovery',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** مصدر الحقيقة الوحيد (Single Source of Truth) لكافة القوائم المنسدلة في البحث وإضافة العقار: الـ 27 محافظة مصرية بإحداثياتها، المعالم الآمنة (جامعات/مستشفيات)، أنواع الوحدات (`UnitType`)، الفئات المسموح لها، والمرافق (`Amenities`).',
      '',
      '- **الصلاحية (Access):** عام (`Public`) مع كاش 60 ثانية.',
    ].join('\n'),
    responseExample: {
      governorates: [{ id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', latitude: 30.0444, longitude: 31.2357 }],
      landmarks: [{ id: 'nci-cairo', nameAr: 'المعهد القومي للأورام - فم الخليج', governorate: 'Cairo' }],
      unitTypes: ['private_room', 'shared_room', 'entire_apartment', 'hotel_bed'],
      allowedGenders: ['male_only', 'female_only', 'families_only', 'any'],
      amenities: ['wifi', 'air_conditioning', 'elevator', 'kitchen', 'hot_water'],
    },
  },

  // =========================================================================
  // 02. Auth & Profile (13 endpoints)
  // =========================================================================
  'GET /api/v1/auth/demo-accounts': {
    titleAr: 'استعراض الحسابات التجريبية (وضع التطوير)',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** عرض قائمة الحسابات التجريبية المزروعة (`seed:demo`) للتجربة المحلية بدون كشف كلمات المرور أو إصدار JWT.',
      '',
      '- **الصلاحية (Access):** عام في بيئة التطوير فقط (`ENABLE_DEMO_ACCOUNTS=true` و `NODE_ENV !== production`).',
      '- **أمان:** يرجع بيانات تعريفية آمنة فقط ولا يعيد أي أسرار أو توكنات.',
    ].join('\n'),
    responseExample: [
      {
        id: SWAGGER_SEED_IDS.GUEST_ID,
        email: 'guest.demo@example.com',
        fullName: 'طالبة تجريبية موثقة (ضيف - البحيرة)',
        role: 'GUEST',
        isKycVerified: true,
        availableWalletBalance: 2500,
      },
      {
        id: SWAGGER_SEED_IDS.HOST_ID,
        email: 'host.cairo@example.com',
        fullName: 'مضيف تجريبي موثق (القاهرة)',
        role: 'HOST',
        isKycVerified: true,
        availableWalletBalance: 8400,
      },
    ],
  },
  'POST /api/v1/auth/switch-profile': {
    titleAr: 'تبديل سريع لحساب تجريبي وإصدار JWT (وضع التطوير)',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** إصدار `accessToken` موقّع (HS256 JWT) لأحد الحسابات التجريبية (`GUEST`, `HOST`, أو `SUPER_ADMIN`) لتسريع الاختبار في Swagger وPostman.',
      '',
      '- **الصلاحية (Access):** يعمل حصراً عند تفعيل `ENABLE_DEMO_ACCOUNTS=true` خارج بيئة الإنتاج.',
      '- **نصيحة في Postman:** هذا المسار يحفظ التوكن تلقائياً في المتغير المناسب (`guestToken` / `hostToken` / `adminToken` و `accessToken`).',
    ].join('\n'),
    requestExamples: {
      switch_guest: {
        summary: '1. الدخول بحساب الضيف التجريبي (GUEST)',
        value: { role: 'GUEST' },
      },
      switch_host: {
        summary: '2. الدخول بحساب المضيف التجريبي (HOST)',
        value: { role: 'HOST' },
      },
      switch_admin: {
        summary: '3. الدخول بحساب المدير العام التجريبي (SUPER_ADMIN)',
        value: { role: 'SUPER_ADMIN' },
      },
    },
    responseStatus: '200',
    responseExample: {
      user: {
        id: SWAGGER_SEED_IDS.GUEST_ID,
        email: 'guest.demo@example.com',
        fullName: 'طالبة تجريبية موثقة (ضيف - البحيرة)',
        role: 'GUEST',
        isKycVerified: true,
        availableWalletBalance: 2500,
      },
      accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
    },
  },
  'POST /api/v1/auth/login': {
    titleAr: 'تسجيل الدخول بالبريد/الهاتف وكلمة المرور',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** مصادقة مستخدم مسجل مسبقاً عبر البريد الإلكتروني أو رقم الهاتف المصري وكلمة المرور (تُفحص بـ `scrypt` + مقارنة زمنية ثابتة `timingSafeEqual`) وإصدار رمز `accessToken` (JWT HS256).',
      '',
      '- **الصلاحية (Access):** مسار عام (`Public`).',
      '- **بعد التنفيذ:** انسخ `accessToken` واضغط **Authorize** بالأعلى في Swagger (أو سيُحفظ تلقائياً في Postman).',
    ].join('\n'),
    requestExamples: {
      login_email_password: {
        summary: '1. تسجيل دخول بالبريد الإلكتروني وكلمة المرور',
        value: {
          email: 'guest.demo@example.com',
          password: 'REPLACE_WITH_LOCAL_DEMO_USER_PASSWORD',
        },
      },
      login_phone_password: {
        summary: '2. تسجيل دخول برقم الهاتف المصري وكلمة المرور',
        value: {
          phoneNumber: '+201012349805',
          password: 'REPLACE_WITH_LOCAL_DEMO_USER_PASSWORD',
        },
      },
    },
    responseStatus: '200',
    responseExample: {
      user: {
        id: SWAGGER_SEED_IDS.GUEST_ID,
        email: 'guest.demo@example.com',
        phoneNumber: '+201012349805',
        fullName: 'طالبة تجريبية موثقة (ضيف - البحيرة)',
        role: 'GUEST',
        isKycVerified: true,
        trustScore: 4.95,
        availableWalletBalance: 2500,
      },
      accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
    },
  },
  'POST /api/v1/auth/register': {
    titleAr: 'إنشاء حساب جديد (ضيف أو مضيف)',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** تسجيل حساب مستخدم جديد بدور `GUEST` أو `HOST` فقط مع تشفير كلمة المرور بملح عشوائي فريد (`scrypt`) وإصدار JWT مباشر.',
      '',
      '- **قواعد الأمان:** يُمنع تماماً تمرير `SUPER_ADMIN` في التسجيل العام (DTO يقبل `GUEST`/`HOST` فقط).',
      '- **تنسيق الهاتف:** يقبل الأرقام المصرية (`010/011/012/015` أو `+201...`) ويوحّدها تلقائياً إلى `+20...`.',
    ].join('\n'),
    requestExamples: {
      register_guest: {
        summary: '1. تسجيل طالب/مستأجر جديد (GUEST)',
        value: {
          fullName: 'سارة محمود حسن',
          email: 'sara.student@example.com',
          phoneNumber: '+201022334455',
          password: 'StrongPassword@2026',
          role: 'GUEST',
          gender: 'female',
          governorate: 'القاهرة',
        },
      },
      register_host: {
        summary: '2. تسجيل مالك/مضيف جديد (HOST)',
        value: {
          fullName: 'م. طارق عبد الله',
          email: 'tarek.host@example.com',
          phoneNumber: '+201233445566',
          password: 'StrongPassword@2026',
          role: 'HOST',
          gender: 'male',
          governorate: 'الإسكندرية',
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      user: {
        id: '00000000-0000-4000-8000-000000000099',
        email: 'sara.student@example.com',
        phoneNumber: '+201022334455',
        fullName: 'سارة محمود حسن',
        role: 'GUEST',
        isKycVerified: false,
        availableWalletBalance: 0,
      },
      accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
    },
  },
  'POST /api/v1/auth/logout': {
    titleAr: 'تسجيل الخروج وإبطال الجلسة (JWT Revocation)',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'any',
    description: [
      '**الهدف (Purpose):** إبطال رمز الـ JWT الحالي فوراً على مستوى الخادم (`TokenRevocationService`) حتى تاريخ انتهاء صلاحيته (`exp`) بحيث لا يمكن إعادة استخدامه حتى لو كان سارياً.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (`Authorization: Bearer <JWT>`).',
    ].join('\n'),
    responseStatus: '200',
    responseExample: {
      success: true,
      messageAr: 'تم تسجيل الخروج وإبطال رمز الجلسة بنجاح',
    },
  },
  'POST /api/v1/auth/firebase': {
    titleAr: 'تسجيل الدخول عبر Google / Firebase ID Token',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** التحقق التشفيري من `Firebase ID Token` (RS256) باستخدام شهادات Google العامة (x509) لمشروع `FIREBASE_PROJECT_ID`.',
      '',
      '- **حالتا الاستجابة:**',
      '  1. إذا كان الحساب موجوداً: يرجع `user` + `accessToken` مباشرة.',
      '  2. إذا كان مستخدماً جديداً: يرجع `needsRegistration: true` + `onboardingToken` قصير العمر لاستكمال التسجيل عبر `POST /api/v1/auth/firebase/complete-registration`.',
    ].join('\n'),
    requestExamples: {
      firebase_exchange: {
        summary: 'تبادل Firebase ID Token',
        value: {
          idToken: 'eyJhbGciOiJSUzI1NiIsImtpZCI6ImZpcmViYXNlLWtleS1pZCJ9.REPLACE_WITH_REAL_FIREBASE_TOKEN',
          role: 'GUEST',
        },
      },
    },
    responseStatus: '200',
    responseExample: {
      status: 'NEEDS_REGISTRATION',
      needsRegistration: true,
      onboardingToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
      email: 'student.google@gmail.com',
      displayName: 'Ahmed Google User',
    },
  },
  'POST /api/v1/auth/firebase/complete-registration': {
    titleAr: 'استكمال بيانات حساب Google الجديد',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** استكمال تسجيل مستخدم Google الجديد (إضافة رقم الهاتف المصري، الاسم، الدور، النوع، وكلمة مرور احتياطية) باستخدام `onboardingToken` الصادر من `POST /api/v1/auth/firebase`.',
      '',
      '- **أمان:** `onboardingToken` له `purpose: onboarding` ولا يقبله `JwtAuthGuard` على المسارات المحمية.',
    ].join('\n'),
    requestExamples: {
      complete_google_signup: {
        summary: 'استكمال تسجيل مستخدم Google',
        value: {
          onboardingToken: 'REPLACE_WITH_ONBOARDING_TOKEN',
          fullName: 'سارة محمود أحمد',
          phoneNumber: '+201012345678',
          role: 'GUEST',
          gender: 'female',
          governorate: 'القاهرة',
          password: 'StrongP@ssword123',
        },
      },
    },
    responseStatus: '200',
    responseExample: {
      user: {
        id: SWAGGER_SEED_IDS.GUEST_ID,
        fullName: 'سارة محمود أحمد',
        role: 'GUEST',
        isKycVerified: false,
      },
      accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
      requiresKyc: true,
    },
  },
  'POST /api/v1/auth/link-firebase': {
    titleAr: 'ربط حساب Google بالمستخدم الحالي',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** ربط وتوثيق حساب Google بحساب مستخدم مسجل مسبقاً بالبريد/كلمة المرور مع منح مكافأة نقاط ثقة (`trustScoreBonusAwarded`).',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`.',
    ].join('\n'),
    requestExamples: {
      link_google: {
        summary: 'ربط حساب Google عبر Firebase ID Token',
        value: {
          idToken: 'eyJhbGciOiJSUzI1NiIsImtpZCI6ImZpcmViYXNlLWtleS1pZCJ9.REPLACE_WITH_REAL_FIREBASE_TOKEN',
        },
      },
    },
    responseStatus: '200',
    responseExample: {
      user: {
        id: SWAGGER_SEED_IDS.GUEST_ID,
        emailVerified: true,
        trustScore: 5.0,
      },
      trustScoreBonusAwarded: 0.15,
    },
  },
  'GET /api/v1/auth/me': {
    titleAr: 'بيانات المستخدم الحالي (من JWT فقط)',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'any',
    description: [
      '**الهدف (Purpose):** إرجاع الملف الشخصي الكامل والمحدّث من PostgreSQL لصاحب رمز `Bearer JWT` الحالي (تقييم الثقة، حالة KYC، أرصدة المحفظة، وصلاحيات الإدارة إن كان مشرفاً).',
      '',
      '- **أمان (Anti-Spoofing):** لا يقبل أي `userId` من العميل — الهوية مستخرجة حصرياً من التوكن الموقّع.',
    ].join('\n'),
    responseExample: {
      id: SWAGGER_SEED_IDS.GUEST_ID,
      fullName: 'طالبة تجريبية موثقة (ضيف - البحيرة)',
      email: 'guest.demo@example.com',
      phoneNumber: '+201012349805',
      role: 'GUEST',
      isKycVerified: true,
      trustScore: 4.95,
      availableWalletBalance: 2500,
      escrowHeldBalance: 0,
    },
  },
  'GET /api/v1/auth/users/{id}/public-profile': {
    titleAr: 'الملف الشخصي العام لمستخدم (مع العقارات والتقييمات)',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** عرض البطاقة العامة لأي مستخدم/مضيف (الاسم، شارة التوثيق، درجة الثقة، الوحدات السكنية النشطة بإحداثيات مشوّشة 500م، والتقييمات) بدون كشف أي بيانات حساسة أو رقم قومي.',
      '',
      '- **الصلاحية (Access):** عام (`Public`).',
    ].join('\n'),
    responseExample: {
      id: SWAGGER_SEED_IDS.HOST_ID,
      fullName: 'مضيف تجريبي موثق (القاهرة)',
      role: 'HOST',
      isKycVerified: true,
      trustScore: 4.96,
      propertiesCount: 4,
      properties: [],
      reviews: [],
    },
  },
  'PATCH /api/v1/auth/profile': {
    titleAr: 'تحديث الملف الشخصي للمستخدم الحالي',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** تحديث بيانات الملف الشخصي (الاسم، المحافظة، النبذة، رقم الطوارئ، حساب السحب `InstaPay`/فودافون كاش، أو بيانات الحالة الخاصة).',
      '',
      '- **أمان (Anti-Privilege-Escalation):** يُمنع ترقية الدور إلى `SUPER_ADMIN` أو تعديل `isKycVerified` أو `specialCaseStatus` إلى `APPROVED` من هنا (إرسال حالة خاصة يضبطها تلقائياً على `PENDING_REVIEW`).',
    ].join('\n'),
    requestExamples: {
      update_profile: {
        summary: 'تحديث النبذة وحساب InstaPay',
        value: {
          fullNameAr: 'طالبة تجريبية موثقة',
          governorate: 'القاهرة',
          bioAr: 'طالبة بكلية الطب — جامعة القاهرة',
          emergencyContactPhone: '+201098765432',
          preferredPayoutMethod: 'INSTAPAY',
          preferredPayoutHandle: 'student@instapay',
        },
      },
    },
    responseExample: {
      id: SWAGGER_SEED_IDS.GUEST_ID,
      fullName: 'طالبة تجريبية موثقة',
      governorate: 'القاهرة',
      preferredPayoutMethod: 'INSTAPAY',
      preferredPayoutHandle: 'student@instapay',
    },
  },
  'POST /api/v1/auth/change-password': {
    titleAr: 'تعيين أو تغيير كلمة المرور',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** تغيير كلمة المرور الحالية (مع التحقق من `currentPassword` إذا كان للحساب كلمة مرور سابقة) أو تعيين كلمة مرور جديدة لحسابات Google المرتبطة.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`. الحد الأدنى لطول كلمة المرور الجديدة 8 أحرف.',
    ].join('\n'),
    requestExamples: {
      change_password: {
        summary: 'تحديث كلمة المرور',
        value: {
          currentPassword: 'OldPassword123!',
          newPassword: 'NewStrongPassword2026!',
        },
      },
    },
    responseStatus: '200',
    responseExample: {
      id: SWAGGER_SEED_IDS.GUEST_ID,
      email: 'guest.demo@example.com',
      hasPassword: true,
    },
  },
  'POST /api/v1/auth/close-account': {
    titleAr: 'إغلاق الحساب ذاتياً (Self-Service Legal Closure)',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** إغلاق الحساب ذاتياً (تعطيل ناعم `soft-deactivate`) مع التحقق من عدم وجود حجوزات نشطة أو نزاعات مفتوحة أو أموال محجوزة في الضمان، واسترداد الرصيد المتاح.',
      '',
      '- **تحذير عند الاختبار:** لا تشغّله على الحساب التجريبي الرئيسي إذا أردت الاستمرار في استخدامه!',
    ].join('\n'),
    responseStatus: '200',
    responseExample: {
      closed: true,
      accountStatus: 'closed_by_user',
      refundedAvailableBalanceEgp: 0,
      messageAr: 'تم إغلاق الحساب وأرشفة السجلات القانونية بنجاح',
    },
  },

  // =========================================================================
  // 03. Live KYC (6 endpoints)
  // =========================================================================
  'GET /api/v1/kyc/stages': {
    titleAr: 'قائمة مراحل التوثيق الحي للبطاقة القومية',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** إرجاع خطوات وإرشادات التقاط الصور الـ 4 لتوثيق الهوية الحية (وجه البطاقة، ظهر البطاقة، سيلفي حي، وإثبات الغرض اختيارياً).',
      '',
      '- **الصلاحية (Access):** عام (`Public`).',
    ].join('\n'),
    responseExample: [
      { stageKey: 'id_front', stepNumber: 1, titleAr: 'تصوير وجه بطاقة الرقم القومي', required: true },
      { stageKey: 'id_back', stepNumber: 2, titleAr: 'تصوير ظهر بطاقة الرقم القومي', required: true },
      { stageKey: 'selfie_live', stepNumber: 3, titleAr: 'التقاط صورة سيلفي حية للمطابقة', required: true },
      { stageKey: 'intent_proof', stepNumber: 4, titleAr: 'إثبات غرض الإقامة (كارنيه جامعة / تقرير طبي)', required: false },
    ],
  },
  'POST /api/v1/kyc/live-verify': {
    titleAr: 'تنفيذ التحقق البيومتري الآلي بالرقم القومي المصري (14 رقم)',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** تنفيذ التحقق الآلي (Zero-Human Live KYC): ي解析 الرقم القومي المصري المكون من 14 رقماً (يبدأ بـ `2` أو `3`) لاستخراج تاريخ الميلاد والمحافظة والنوع، ويخزّن بصمة HMAC-SHA256 فقط بدون تخزين الرقم القومي كنص صريح، ويحسب ثقة المطابقة داخلياً.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`.',
      '- **أهمية هذا المسار:** تفعيله يفتح المسارات المحمية بـ `VerifiedUserGuard` (مثل طلب حجز، إضافة عقار، وسحب الأرباح).',
    ].join('\n'),
    requestExamples: {
      egyptian_id_verify: {
        summary: 'توثيق رقم قومي مصري (14 رقم)',
        value: {
          nationalId: '29905150101245',
          fullNameOnId: 'مريم أحمد عبد الرحمن',
          intentProofType: 'student_id',
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      status: 'VERIFIED',
      isKycVerified: true,
      nationalIdMasked: '2990515******45',
      birthDate: '1999-05-15',
      governorateOnId: 'القاهرة',
      genderOnId: 'female',
      faceMatchConfidence: 98.4,
    },
  },
  'GET /api/v1/kyc/status': {
    titleAr: 'استعلام حالة توثيق الهوية للمستخدم الحالي',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** إرجاع حالة توثيق الهوية (`VERIFIED` / `PENDING` / `REJECTED` / `NOT_SUBMITTED`) مع الرقم القومي المقنّع (`2990515******45`) دون كشف الرقم الكامل.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`.',
    ].join('\n'),
    responseExample: {
      isKycVerified: true,
      status: 'VERIFIED',
      nationalIdMasked: '2990515******45',
      governorateOnId: 'البحيرة',
      faceMatchConfidence: 98.5,
    },
  },
  'POST /api/v1/kyc/supplementary-document': {
    titleAr: 'رفع مستند تكميلي محمي (كارنيه جامعة / تقرير طبي)',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** رفع مستند تكميلي (مثل كارنيه الجامعة أو إحالة مستشفى للاستفادة من دعم CSR) وحفظه في التخزين المعزول الخاص (`private_storage/kyc`) ليراجعه المشرف فقط دون التأثير على حالة توثيق البطاقة الأساسية.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`. يقبل `multipart/form-data` (حقل `file` حتى 25MB) + `specialCaseType`.',
    ].join('\n'),
    responseStatus: '201',
    responseExample: {
      uploaded: true,
      specialCaseType: 'student_id',
      specialCaseInstitution: 'جامعة القاهرة — كلية الهندسة',
      specialCaseStatus: 'PENDING_REVIEW',
      documentUrl: `/api/v1/kyc/documents/${SWAGGER_SEED_IDS.KYC_FILENAME}`,
    },
  },
  'POST /api/v1/kyc/presigned-stream-urls': {
    titleAr: 'توليد مفاتيح رفع مؤمنة لبث الكاميرا الحية',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** إصدار `storageKey` و `uploadUrl` مؤقت (صالح 300 ثانية) لإطارات الكاميرا الحية WebRTC أو فيديو معاينة العقار.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`.',
    ].join('\n'),
    requestExamples: {
      selfie_stream: {
        summary: 'طلب مفتاح لمرحلة السيلفي الحي',
        value: {
          stageKey: 'selfie_live',
          streamType: 'live-stream',
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      storageKey: 'kyc/2026-12-09/00000000-selfie_live-1765270000000.mp4',
      uploadUrl: '/api/v1/kyc/presigned-stream-urls?key=kyc%2F2026-12-09%2F...',
      expiresInSeconds: 300,
      issuedAt: '2026-12-09T10:00:00.000Z',
    },
  },
  'GET /api/v1/kyc/documents/{filename}': {
    titleAr: 'بث/تنزيل وثيقة KYC المحمية (للمالك أو المشرف فقط)',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'guest',
    binaryResponseContentType: 'application/octet-stream',
    description: [
      '**الهدف (Purpose):** تحميل وثيقة هوية أو مستند تكميلي محفوظ في `private_storage` بعد التحقق الصارم من الملكية (اسم الملف يحتوي على UUID المستخدم) أو امتلاك صلاحية `manage_users` / `manage_staff`.',
      '',
      '- **أمان:** يمنع Path Traversal ويضبط `Cache-Control: no-store` و `Content-Security-Policy: default-src \'none\'; sandbox`.',
    ].join('\n'),
    responseDescription: 'Binary KYC document stream (image or PDF) with strict no-store security headers',
  },

  // =========================================================================
  // 04. Properties (13 endpoints)
  // =========================================================================
  'GET /api/v1/properties': {
    titleAr: 'البحث الذكي في الوحدات السكنية وخريطة الخصوصية 500م',
    ownerModule: 'member_2_properties_discovery',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** البحث والفلترة المتقدمة في الوحدات النشطة والمعتمدة عبر مصر مع توحيد الهمزات العربية (`أ/إ/آ` و`ة/ه`)، الفلترة الجغرافية بنصف قطر (`latitude`, `longitude`, `radiusMeters`)، التحقق من التوفر بين تاريخين (`checkInDate`, `checkOutDate`)، والترتيب.',
      '',
      '- **حماية الخصوصية المكانية:** يرجع دائماً `obfuscatedLat/obfuscatedLng` (مشوّش في دائرة 500 متر) ولا يكشف العنوان التفصيلي أبداً قبل تأكيد الحجز.',
      '- **الصلاحية (Access):** عام (`OptionalJwtAuthGuard`).',
    ].join('\n'),
    responseExample: {
      items: [
        {
          id: SWAGGER_SEED_IDS.PROPERTY_ID,
          title: 'غرفة هادئة ومجهزة للمرضى بجوار المعهد القومي للأورام',
          governorate: 'Cairo',
          safeZoneName: 'المعهد القومي للأورام - فم الخليج',
          unitType: 'private_room',
          rentalMode: 'SINGLE_ROOM',
          targetAudience: 'FAMILIES_ONLY',
          nightlyPrice: 220,
          securityDeposit: 200,
          obfuscatedLat: 30.026017,
          obfuscatedLng: 31.229349,
          isCsrSupported: true,
        },
      ],
      total: 6,
      page: 1,
      limit: 30,
    },
  },
  'GET /api/v1/properties/host/my': {
    titleAr: 'قائمة عقارات المضيف الحالي',
    ownerModule: 'member_2_properties_discovery',
    recommendedRole: 'host',
    description: [
      '**الهدف (Purpose):** استرجاع كافة الوحدات السكنية المملوكة للمضيف صاحب الجلسة الحالية (النشطة، الموقوفة مؤقتاً، وقيد المراجعة) مع العنوان التفصيلي المفكوك تشفيره لمالكها.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`.',
    ].join('\n'),
    responseExample: [
      {
        id: SWAGGER_SEED_IDS.PROPERTY_ID,
        title: 'غرفة هادئة ومجهزة للمرضى بجوار المعهد القومي للأورام',
        isActive: true,
        moderationStatus: 'APPROVED',
        nightlyPrice: 220,
      },
    ],
  },
  'GET /api/v1/properties/{id}': {
    titleAr: 'تفاصيل وحدة سكنية وتقويم التوفر',
    ownerModule: 'member_2_properties_discovery',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** عرض كافة تفاصيل الوحدة، الصور، المرافق، قواعد المالك، التقييمات، وتقويم التوفر. يسمح للمالك أو المشرف بمعاينة الوحدات غير المنشورة.',
      '',
      '- **الصلاحية (Access):** عام (`OptionalJwtAuthGuard`).',
    ].join('\n'),
    responseExample: {
      id: SWAGGER_SEED_IDS.PROPERTY_ID,
      title: 'غرفة هادئة ومجهزة للمرضى بجوار المعهد القومي للأورام',
      governorate: 'Cairo',
      unitType: 'private_room',
      nightlyPrice: 220,
      securityDeposit: 200,
      obfuscatedLat: 30.026017,
      obfuscatedLng: 31.229349,
      images: [],
      availability: [],
    },
  },
  'POST /api/v1/properties': {
    titleAr: 'إضافة وحدة سكنية جديدة (مع تشفير AES-256-GCM)',
    ownerModule: 'member_2_properties_discovery',
    recommendedRole: 'host',
    description: [
      '**الهدف (Purpose):** إنشاء إعلان وحدة سكنية جديدة. يقوم الخادم تلقائياً بـ:',
      '1. تشفير `exactAddress` بخوارزمية **AES-256-GCM**.',
      '2. تشويش الإحداثيات في نطاق **500 متر** (`obfuscatedLat/Lng`).',
      '3. إلزام إقرار منع الكاميرات الداخلية (`antiSurveillancePledge: true`).',
      '4. تطبيق قاعدة الثقة الهجينة (نشر تلقائي للمضيف الموثق بدرجة ثقة >= 4.0، أو إحالة للمراجعة).',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` + `VerifiedUserGuard` (هوية KYC موثقة).',
    ].join('\n'),
    requestExamples: {
      whole_apartment: {
        summary: '1. شقة كاملة قرب القصر العيني',
        value: {
          title: 'شقة مجهزة ومكيفة أمام مستشفى القصر العيني',
          description: 'شقة دور ثانٍ بمصعد مناسبة للمرضى والمرافقين مع مطبخ متكامل وإنترنت سريع.',
          unitType: 'entire_apartment',
          governorate: 'Cairo',
          city: 'المنيرة',
          safeZoneName: 'مستشفيات قصر العيني الجامعي - المنيرة',
          latitude: 30.0318,
          longitude: 31.2285,
          exactAddress: '18 شارع قصر العيني، عمارة الياسمين، الدور 2 شقة 4',
          floorNumber: 2,
          hasElevator: true,
          maxOccupants: 4,
          allowedGender: 'families_only',
          rentalMode: 'WHOLE_APARTMENT',
          totalRooms: 2,
          targetAudience: 'FAMILIES_ONLY',
          hasHallCamera: false,
          antiSurveillancePledge: true,
          amenities: ['wifi', 'air_conditioning', 'elevator', 'kitchen'],
          houseRules: ['هدوء تام بعد 11 مساءً', 'ممنوع التدخين'],
          nightlyPrice: 450,
          securityDeposit: 400,
          isCsrSupported: true,
        },
      },
      multi_room_students: {
        summary: '2. سكن طالبات متعدد الغرف (MULTI_ROOM)',
        value: {
          title: 'غرف فندقية خاصة للطالبات قرب جامعة الإسكندرية',
          description: '3 غرف مستقلة داخل شقة فسيحة للطالبات فقط مع مصعد وخدمة إنترنت.',
          unitType: 'private_room',
          governorate: 'Alexandria',
          city: 'الشاطبي',
          safeZoneName: 'مجمع كليات جامعة الإسكندرية ومستشفى الشاطبي',
          latitude: 31.2089,
          longitude: 29.9092,
          exactAddress: '45 شارع بورسعيد، الشاطبي، الدور 3 شقة 6',
          floorNumber: 3,
          hasElevator: true,
          maxOccupants: 3,
          allowedGender: 'female_only',
          rentalMode: 'MULTI_ROOM',
          totalRooms: 3,
          roomDetails: [
            { labelAr: 'غرفة 1 (سرير فردي)', bedsCount: 1, nightlyPrice: 240 },
            { labelAr: 'غرفة 2 (سرير مزدوج)', bedsCount: 2, nightlyPrice: 280 },
            { labelAr: 'غرفة 3 (مكتب مذاكرة)', bedsCount: 1, nightlyPrice: 220 },
          ],
          targetAudience: 'FEMALES_ONLY',
          hasHallCamera: false,
          antiSurveillancePledge: true,
          amenities: ['wifi', 'air_conditioning', 'elevator'],
          nightlyPrice: 240,
          securityDeposit: 250,
          isCsrSupported: false,
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      id: SWAGGER_SEED_IDS.PROPERTY_ID,
      title: 'شقة مجهزة ومكيفة أمام مستشفى القصر العيني',
      moderationStatus: 'APPROVED',
      isActive: true,
      obfuscatedLat: 30.0332,
      obfuscatedLng: 31.2271,
    },
  },
  'PATCH /api/v1/properties/{id}': {
    titleAr: 'تعديل بيانات أو سعر أو إيقاف مؤقت لوحدة سكنية',
    ownerModule: 'member_2_properties_discovery',
    recommendedRole: 'host',
    description: [
      '**الهدف (Purpose):** تعديل بيانات الوحدة السكنية أو سعر الليلة أو التأمين أو إيقافها مؤقتاً (`isPaused: true` أو `isActive: false`).',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` + ملكية الوحدة (أو صلاحية `SUPER_ADMIN`).',
    ].join('\n'),
    requestExamples: {
      update_price: {
        summary: '1. تعديل سعر الليلة والوصف',
        value: {
          nightlyPrice: 260,
          securityDeposit: 250,
          description: 'تحديث: تمت إضافة مكتب مذاكرة وراوتر فائق السرعة.',
        },
      },
      pause_listing: {
        summary: '2. إيقاف الإعلان مؤقتاً',
        value: { isPaused: true },
      },
    },
    responseExample: {
      id: SWAGGER_SEED_IDS.PROPERTY_ID,
      nightlyPrice: 260,
      securityDeposit: 250,
      isActive: true,
    },
  },
  'DELETE /api/v1/properties/{id}': {
    titleAr: 'حذف وحدة سكنية (أو تعطيل آمن عند وجود حجوزات)',
    ownerModule: 'member_2_properties_discovery',
    recommendedRole: 'host',
    description: [
      '**الهدف (Purpose):** حذف الوحدة السكنية من المنصة. إذا كانت مرتبطة بحجوزات تاريخية أو عقود موثقة يتم تعطيلها بأمان (`Soft Deactivate`) حفاظاً على سلامة السجلات القانونية والمحاسبية.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` + ملكية الوحدة (أو `SUPER_ADMIN`).',
    ].join('\n'),
    responseExample: {
      deleted: true,
      mode: 'SOFT_DEACTIVATED',
      propertyId: SWAGGER_SEED_IDS.PROPERTY_ID,
    },
  },
  'GET /api/v1/properties/{id}/comments': {
    titleAr: 'استعراض التعليقات والأسئلة العامة على وحدة',
    ownerModule: 'member_2_properties_discovery',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** استرجاع شجرة التعليقات والأسئلة الشائعة والتقييمات المرتبطة بالوحدة السكنية.',
      '',
      '- **الصلاحية (Access):** عام (`Public`).',
    ].join('\n'),
    responseExample: [
      {
        id: SWAGGER_SEED_IDS.COMMENT_ID,
        propertyId: SWAGGER_SEED_IDS.PROPERTY_ID,
        authorName: 'طالبة تجريبية موثقة',
        content: 'هل الشقة قريبة من محطة المترو؟',
        rating: 5,
        createdAt: '2026-12-09T09:00:00.000Z',
      },
    ],
  },
  'POST /api/v1/properties/{id}/comments': {
    titleAr: 'نشر تعليق أو سؤال عام (مع فلتر منع أرقام الهاتف)',
    ownerModule: 'member_2_properties_discovery',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** إضافة تعليق عام أو رد (`parentId`) أو تقييم (1–5 نجوم) على وحدة سكنية مع تطهير فوري ضد تسريب أرقام الهواتف أو روابط التواصل الخارجي.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`.',
    ].join('\n'),
    requestExamples: {
      post_question: {
        summary: 'إضافة سؤال عام وتقييم',
        value: {
          content: 'هل يوجد مصعد يعمل طوال اليوم وواي فاي سريع للمذاكرة؟',
          rating: 5,
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      id: SWAGGER_SEED_IDS.COMMENT_ID,
      propertyId: SWAGGER_SEED_IDS.PROPERTY_ID,
      content: 'هل يوجد مصعد يعمل طوال اليوم وواي فاي سريع للمذاكرة؟',
      rating: 5,
    },
  },
  'GET /api/v1/properties/{id}/availability': {
    titleAr: 'استعراض تقويم التوفر والتواريخ المحجوزة',
    ownerModule: 'member_2_properties_discovery',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** إرجاع حالة الأيام (`AVAILABLE`, `SOFT_LOCKED`, `BOOKED`, `BLOCKED_BY_HOST`) لوحدة سكنية ضمن نطاق اختياري `from`..`to`.',
      '',
      '- **الصلاحية (Access):** عام (`Public`).',
    ].join('\n'),
    responseExample: [
      { date: '2026-12-20', status: 'AVAILABLE' },
      { date: '2026-12-21', status: 'BOOKED' },
    ],
  },
  'POST /api/v1/properties/{id}/availability/block': {
    titleAr: 'حجب أو فتح تواريخ في تقويم الوحدة',
    ownerModule: 'member_2_properties_discovery',
    recommendedRole: 'host',
    description: [
      '**الهدف (Purpose):** تمكين المضيف من حجب تواريخ محددة (`BLOCKED_BY_HOST`) للصيانة أو إتاحتها مجدداً (`AVAILABLE`)، مع التحقق من عدم وجود حجوزات مؤكدة متداخلة.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` + ملكية الوحدة.',
    ].join('\n'),
    requestExamples: {
      block_two_days: {
        summary: 'حجب يومين للصيانة',
        value: {
          dates: ['2026-12-28', '2026-12-29'],
          status: 'BLOCKED_BY_HOST',
        },
      },
    },
    responseStatus: '201',
    responseExample: { updatedDatesCount: 2, status: 'BLOCKED_BY_HOST' },
  },
  'POST /api/v1/properties/upload-video': {
    titleAr: 'رفع فيديو معاينة للوحدة (Multipart حتى 100MB)',
    ownerModule: 'member_2_properties_discovery',
    recommendedRole: 'host',
    description: [
      '**الهدف (Purpose):** رفع فيديو جولة المعاينة (`MP4/WebM/MOV/AVI/MKV`) مباشرة إلى القرص مع فحص الـ **Magic Bytes** لمنع الملفات المزيفة.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` + `VerifiedUserGuard`. حقل الملف: `file`.',
    ].join('\n'),
    responseStatus: '201',
    responseExample: {
      ok: true,
      relativeVideoUrl: '/uploads/properties/video-1234.mp4',
      videoUrl: 'http://localhost:3000/uploads/properties/video-1234.mp4',
      filename: 'video-1234.mp4',
      sizeBytes: 4200100,
      mimeType: 'video/mp4',
    },
  },
  'POST /api/v1/properties/upload-images': {
    titleAr: 'رفع حتى 8 صور للوحدة دفعة واحدة (Multipart)',
    ownerModule: 'member_2_properties_discovery',
    recommendedRole: 'host',
    description: [
      '**الهدف (Purpose):** رفع مجموعة صور (`JPG/PNG/WebP/GIF/AVIF` — حتى 8 صور، 10MB للصورة) مع فحص Magic Bytes ومنع SVG.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` + `VerifiedUserGuard`. حقل الملفات: `files`.',
    ].join('\n'),
    responseStatus: '201',
    responseExample: {
      ok: true,
      count: 2,
      relativeUrls: ['/uploads/properties/prop-1.jpg', '/uploads/properties/prop-2.jpg'],
      urls: [
        'http://localhost:3000/uploads/properties/prop-1.jpg',
        'http://localhost:3000/uploads/properties/prop-2.jpg',
      ],
    },
  },
  'POST /api/v1/properties/upload-image': {
    titleAr: 'رفع صورة مفردة (شخصية أو عقار أو إيصال)',
    ownerModule: 'member_2_properties_discovery',
    recommendedRole: 'any',
    description: [
      '**الهدف (Purpose):** رفع صورة مفردة (صورة شخصية، صورة عقار، أو إيصال إيداع) حتى 10MB مع فحص Magic Bytes.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`. حقل الملف: `file`.',
    ].join('\n'),
    responseStatus: '201',
    responseExample: {
      ok: true,
      relativeUrl: '/uploads/properties/avatar-1234.jpg',
      url: 'http://localhost:3000/uploads/properties/avatar-1234.jpg',
      sizeBytes: 184220,
      mimeType: 'image/jpeg',
    },
  },

  // =========================================================================
  // 05. Inquiries (3 endpoints)
  // =========================================================================
  'GET /api/v1/inquiries/host/my': {
    titleAr: 'استفسارات الضيوف الواردة للمضيف الحالي',
    ownerModule: 'member_4_host_contracts_handover',
    recommendedRole: 'host',
    description: [
      '**الهدف (Purpose):** عرض جميع محادثات الاستفسارات ما قبل الحجز الواردة لجميع عقارات المضيف المصادق عليه.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`.',
    ].join('\n'),
    responseExample: [
      {
        id: 'inq-1001',
        propertyId: SWAGGER_SEED_IDS.PROPERTY_ID,
        senderId: SWAGGER_SEED_IDS.GUEST_ID,
        receiverId: SWAGGER_SEED_IDS.HOST_ID,
        messageText: 'هل يوجد مصعد يعمل 24 ساعة؟',
        createdAt: '2026-12-09T09:15:00.000Z',
      },
    ],
  },
  'GET /api/v1/inquiries/{propertyId}': {
    titleAr: 'سجل محادثة الاستفسار حول وحدة محددة',
    ownerModule: 'member_4_host_contracts_handover',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** جلب رسائل المحادثة الخاصة بوحدة سكنية مع عزل خصوصية كل ضيف (الضيف يرى محادثته فقط؛ المضيف يمرّر `?guestId=` لتصفية محادثة ضيف بعينه).',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`.',
    ].join('\n'),
    responseExample: [
      {
        id: 'inq-1001',
        propertyId: SWAGGER_SEED_IDS.PROPERTY_ID,
        senderId: SWAGGER_SEED_IDS.GUEST_ID,
        receiverId: SWAGGER_SEED_IDS.HOST_ID,
        messageText: 'هل الشقة قريبة من بوابة الكلية؟',
        wasBlocked: false,
      },
    ],
  },
  'POST /api/v1/inquiries/{propertyId}': {
    titleAr: 'إرسال استفسار محمي بجدار Regex ضد تسريب الأرقام',
    ownerModule: 'member_4_host_contracts_handover',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** إرسال رسالة استفسار قبل الحجز مع **جدار حماية Regex فوري** يحجب أرقام الهواتف المصرية (`010/011/012/015` أو الأرقام الهندية `٠١٠...`) وروابط واتساب وInstaPay، ويسجّل المخالفة في لوحة الإدارة لمنع الالتفاف على نظام الضمان.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`. عند رد المضيف على ضيف يجب تمرير `guestId` أو `receiverId`.',
    ].join('\n'),
    requestExamples: {
      clean_question: {
        summary: '1. استفسار نظيف مقبول',
        value: {
          messageText: 'مساء الخير، هل الوحدة هادئة للمذاكرة وهل يوجد مصعد يعمل 24 ساعة؟',
        },
      },
      blocked_contact_leak: {
        summary: '2. اختبار حجب رقم هاتف (سيُرفض/يُحجب)',
        value: {
          messageText: 'كلمني واتساب على 01012345678 عشان نتفق بره التطبيق',
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      id: 'inq-1001',
      propertyId: SWAGGER_SEED_IDS.PROPERTY_ID,
      senderId: SWAGGER_SEED_IDS.GUEST_ID,
      receiverId: SWAGGER_SEED_IDS.HOST_ID,
      messageText: 'مساء الخير، هل الوحدة هادئة للمذاكرة وهل يوجد مصعد يعمل 24 ساعة؟',
      wasSanitized: false,
      createdAt: '2026-12-09T09:20:00.000Z',
    },
    extraResponses: {
      '400': {
        description: 'تم حجب الرسالة لاحتوائها على رقم هاتف أو وسيلة تواصل خارجية',
        example: {
          statusCode: 400,
          errorCode: 'INQUIRY_CONTACT_LEAK_BLOCKED',
          messageAr: 'ممنوع تبادل أرقام الهواتف أو وسائل التواصل الخارجية قبل تأكيد الحجز لضمان حقوقك في الضمان المالي.',
          messageEn: 'Direct contact exchange is prohibited before booking confirmation',
          moduleName: 'inquiries',
          useCaseName: 'SendInquiryUseCase',
          timestamp: '2026-12-09T09:20:00.000Z',
          path: `/api/v1/inquiries/${SWAGGER_SEED_IDS.PROPERTY_ID}`,
        },
      },
    },
  },

  // =========================================================================
  // 06. Bookings & Escrow (15 endpoints)
  // =========================================================================
  'POST /api/v1/bookings/validate-coupon': {
    titleAr: 'التحقق من كوبون الخصم ومعاينة التسعير المالي',
    ownerModule: 'member_3_bookings_engine',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** فحص صلاحية كود الخصم الترويجي (مثل `RAHAL50`) وإرجاع التفصيل المالي الحتمي: الإيجار الأساسي، عمولة المنصة، قيمة الخصم (يُخصم من عمولة المنصة فقط دون المساس بحق المضيف 100%)، مبلغ التأمين، والإجمالي.',
      '',
      '- **الصلاحية (Access):** عام (`Public`).',
    ].join('\n'),
    requestExamples: {
      rahal_coupon: {
        summary: 'تجربة الكوبون التجريبي RAHAL50',
        value: {
          code: 'RAHAL50',
          propertyId: SWAGGER_SEED_IDS.PROPERTY_ID,
          nightsCount: 2,
          applyCsrDiscount: false,
          roomsBooked: 1,
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      valid: true,
      code: 'RAHAL50',
      grossRentEgp: 440,
      platformFeeBeforeDiscountEgp: 35.2,
      discountAmountEgp: 17.6,
      finalPlatformFeeEgp: 17.6,
      netHostRentEgp: 440,
      securityDepositEgp: 200,
      totalEscrowAmountEgp: 657.6,
    },
  },
  'POST /api/v1/bookings/request': {
    titleAr: 'إنشاء طلب حجز (قفل 30 دقيقة + حجز الضمان + عقد رقمي)',
    ownerModule: 'member_3_bookings_engine',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** قلب المنصة المالي — ينفّذ داخل معاملة PostgreSQL ذرية:',
      '1. التحقق من هوية الضيف (`VerifiedUserGuard`) وتوافق الفئة (`targetAudience`) والإقرار القانوني.',
      '2. فحص توفر التواريخ ومنع الحجز المزدوج (Soft-Lock لمدة 30 دقيقة بانتظار رد المضيف).',
      '3. فحص رصيد المحفظة (يرجع **402 Payment Required** عند عدم كفاية الرصيد) وتجميد الإيجار + التأمين في `Escrow`.',
      '4. تجميد لقطة العقد القانوني (Non-Retroactive Snapshot) بموجب القانون 4 لسنة 1996.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` + `VerifiedUserGuard`.',
    ].join('\n'),
    requestExamples: {
      standard_booking: {
        summary: '1. حجز قياسي ليلتين',
        value: {
          propertyId: SWAGGER_SEED_IDS.PROPERTY_ID,
          checkInDate: '2027-01-10',
          checkOutDate: '2027-01-12',
          companionsCount: 1,
          guestPurpose: 'إقامة قصيرة لمتابعة الامتحانات / الفحوصات',
          paymentMethod: 'wallet_escrow',
          applyCsrSubsidy: true,
          promoCouponCode: 'RAHAL50',
          roomsBooked: 1,
          acceptedLegalLiability: true,
          occupantRelation: 'لنفسي',
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      id: SWAGGER_SEED_IDS.BOOKING_ID,
      status: 'AWAITING_HOST_APPROVAL',
      nightsCount: 2,
      grossRent: 440,
      securityDeposit: 200,
      rentEscrowStatus: 'CAPTURED_IN_ESCROW',
      depositHoldStatus: 'AUTHORIZED_HOLD',
    },
    extraResponses: {
      '402': {
        description: 'رصيد المحفظة المتاح غير كافٍ لتغطية الإيجار والتأمين',
        example: {
          statusCode: 402,
          errorCode: 'INSUFFICIENT_WALLET_BALANCE',
          messageAr: 'رصيد المحفظة المتاح غير كافٍ لتغطية إجمالي الإيجار ومبلغ التأمين.',
          messageEn: 'Insufficient wallet balance for escrow hold',
          moduleName: 'bookings',
          useCaseName: 'RequestBookingUseCase',
          timestamp: '2026-12-09T10:00:00.000Z',
          path: '/api/v1/bookings/request',
        },
      },
    },
  },
  'GET /api/v1/bookings/guest/my': {
    titleAr: 'قائمة حجوزات الضيف الحالي',
    ownerModule: 'member_3_bookings_engine',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** إرجاع كافة الحجوزات التي قام بها المستخدم المصادق عليه كضيف، مع تفاصيل الوحدة وحالة الضمان ورموز المصافحة المسموح بعرضها.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`.',
    ].join('\n'),
    responseExample: [
      {
        id: SWAGGER_SEED_IDS.BOOKING_ID,
        propertyId: SWAGGER_SEED_IDS.PROPERTY_ID,
        status: 'CONFIRMED',
        checkInDate: '2026-12-19',
        checkOutDate: '2026-12-21',
        grossRent: 440,
        securityDeposit: 200,
      },
    ],
  },
  'GET /api/v1/bookings/host/my': {
    titleAr: 'قائمة الحجوزات الواردة للمضيف الحالي',
    ownerModule: 'member_3_bookings_engine',
    recommendedRole: 'host',
    description: [
      '**الهدف (Purpose):** إرجاع كافة طلبات الحجز المعلقة والمؤكدة والنشطة والمكتملة الواردة على عقارات المضيف المصادق عليه.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`.',
    ].join('\n'),
    responseExample: [
      {
        id: SWAGGER_SEED_IDS.BOOKING_ID,
        propertyId: SWAGGER_SEED_IDS.PROPERTY_ID,
        guestId: SWAGGER_SEED_IDS.GUEST_ID,
        status: 'CONFIRMED',
        netHostRent: 404.8,
      },
    ],
  },
  'GET /api/v1/bookings/{id}': {
    titleAr: 'تفاصيل حجز محدد مع اللقطات المجمدة ورموز QR/OTP',
    ownerModule: 'member_3_bookings_engine',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** إرجاع تفاصيل الحجز الكاملة مع فحص ملكية صارم (الضيف صاحب الحجز أو المضيف المالك أو مشرف مخول). يكشف العنوان الدقيق المفكوك تشفيره فقط بعد وصول الحجز لحالة `CONFIRMED` أو `CHECKED_IN`.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (حماية BOLA/IDOR).',
    ].join('\n'),
    responseExample: {
      id: SWAGGER_SEED_IDS.BOOKING_ID,
      status: 'CONFIRMED',
      checkInOtp: '849201',
      checkInQrToken: 'RAHAL-CHECKIN-abcdef123456',
      decryptedExactAddress: '14 شارع قصر العيني، أمام المعهد القومي للأورام',
    },
  },
  'GET /api/v1/bookings/{id}/confirmed-details': {
    titleAr: 'كشف العنوان التفصيلي وإحداثيات GPS الدقيقة بعد التأكيد',
    ownerModule: 'member_3_bookings_engine',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** فك تشفير عنوان الوحدة (`AES-256-GCM`) وإرجاع إحداثيات GPS الدقيقة (`exactLat/exactLng`) حصرياً بعد تأكيد المضيف للحجز.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (طرفي الحجز أو الإدارة المخولة).',
    ].join('\n'),
    responseExample: {
      id: SWAGGER_SEED_IDS.BOOKING_ID,
      status: 'CONFIRMED',
      exactAddress: '14 شارع قصر العيني، أمام المعهد القومي للأورام، الدور الأول شقة 3',
      exactLat: 30.0244,
      exactLng: 31.2308,
    },
  },
  'POST /api/v1/bookings/{id}/approve': {
    titleAr: 'موافقة المضيف على الحجز وإصدار رموز QR/OTP',
    ownerModule: 'member_3_bookings_engine',
    recommendedRole: 'host',
    description: [
      '**الهدف (Purpose):** تحويل الحجز من `AWAITING_HOST_APPROVAL` إلى `CONFIRMED`، وتثبيت التواريخ في التقويم كـ `BOOKED`، وتوليد رموز المصافحة الثنائية (`checkInOtp`, `checkInQrToken`, `checkOutOtp`, `checkOutQrToken`) وتوقيع العقد الرقمي.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (مالك الوحدة فقط أو `SUPER_ADMIN`).',
    ].join('\n'),
    responseStatus: '201',
    responseExample: {
      id: SWAGGER_SEED_IDS.BOOKING_ID,
      status: 'CONFIRMED',
      checkInOtp: '849201',
      checkInQrToken: 'RAHAL-CHECKIN-abcdef123456',
      checkOutOtp: '637192',
    },
  },
  'POST /api/v1/bookings/{id}/reject': {
    titleAr: 'رفض المضيف للحجز واسترداد كامل المبلغ للضيف',
    ownerModule: 'member_3_bookings_engine',
    recommendedRole: 'host',
    description: [
      '**الهدف (Purpose):** رفض طلب حجز معلق، فك قفل التواريخ (`AVAILABLE`)، ورد 100% من المبلغ المحتجز إلى محفظة الضيف المتاحة فوراً مع تسجيل قيد دفتر أستاذ `LedgerEntry`.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (مالك الوحدة أو `SUPER_ADMIN`).',
    ].join('\n'),
    requestExamples: {
      reject_with_reason: {
        summary: 'رفض الطلب مع ذكر السبب',
        value: { reason: 'تعارض طارئ في جدول صيانة الوحدة خلال التواريخ المطلوبة' },
      },
    },
    responseStatus: '201',
    responseExample: {
      id: SWAGGER_SEED_IDS.BOOKING_ID,
      status: 'REJECTED',
      refundedToGuestEgp: 640,
    },
  },
  'POST /api/v1/bookings/{id}/check-in-handshake': {
    titleAr: 'المصافحة #1 (تأكيد الوصول عند الباب بالـ QR/OTP)',
    ownerModule: 'member_3_bookings_engine',
    recommendedRole: 'host',
    description: [
      '**الهدف (Purpose):** التحقق من رمز الوصول (`checkInOtp` أو `checkInQrToken`) الذي يعرضه الضيف للمضيف عند استلام المفتاح؛ يرقّي الحجز إلى `CHECKED_IN` ويثبّت استحقاق صافي الإيجار للمضيف.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (طرفي الحجز).',
    ].join('\n'),
    requestExamples: {
      verify_otp: {
        summary: 'تأكيد الوصول برمز OTP (6 أرقام)',
        value: {
          otp: '849201',
          biometricConfirmed: true,
          locationVerified: true,
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      id: SWAGGER_SEED_IDS.BOOKING_ID,
      status: 'CHECKED_IN',
      actualCheckInAt: '2026-12-19T14:00:00.000Z',
      rentEscrowStatus: 'RELEASED_TO_HOST',
    },
  },
  'POST /api/v1/bookings/{id}/check-out-handshake': {
    titleAr: 'المصافحة #2 (إخلاء الطرف ورد التأمين 100% للضيف)',
    ownerModule: 'member_3_bookings_engine',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** تأكيد سلامة الوحدة عند المغادرة باستخدام رمز إخلاء الطرف (`checkOutOtp` أو `checkOutQrToken`) -> رد **100% من مبلغ التأمين** فوراً إلى محفظة الضيف وإغلاق الحجز كـ `COMPLETED`.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`.',
    ].join('\n'),
    requestExamples: {
      clean_checkout: {
        summary: 'إخلاء طرف سليم واسترداد التأمين',
        value: {
          otp: '637192',
          propertyConditionOk: true,
          claimDamages: false,
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      id: SWAGGER_SEED_IDS.BOOKING_ID,
      status: 'COMPLETED',
      depositHoldStatus: 'AUTO_RELEASED',
      refundedSecurityDepositEgp: 200,
    },
  },
  'POST /api/v1/bookings/{id}/unilateral-checkout': {
    titleAr: 'تسجيل خروج أحادي (بدء نافذة فحص 120 دقيقة)',
    ownerModule: 'member_3_bookings_engine',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** مسار احتياطي إذا غادر الضيف ولم يحضر المضيف لإجراء مصافحة الخروج: يبدأ عداد فحص مدته **120 دقيقة** يُحرّر بعدها التأمين تلقائياً للضيف ما لم يرفع المضيف مطالبة تلفيات مصورة.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (الضيف صاحب الحجز).',
    ].join('\n'),
    responseStatus: '201',
    responseExample: {
      id: SWAGGER_SEED_IDS.BOOKING_ID,
      unilateralCheckoutInitiatedAt: '2026-12-21T12:00:00.000Z',
      inspectionWindowMinutes: 120,
      autoReleaseAt: '2026-12-21T14:00:00.000Z',
    },
  },
  'POST /api/v1/bookings/{id}/abort': {
    titleAr: 'محرك الإلغاء وفض التعاقد حسب الطرف المخطئ (6 سيناريوهات)',
    ownerModule: 'member_3_bookings_engine',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** محرك تسوية ذري للإلغاء حسب المخطئ (قبل الموافقة، إلغاء الضيف مبكراً/متأخراً، تخلف المضيف، عدم مطابقة عند الباب، أو إنهاء منتصف الإقامة) مع تحديث القيود المالية ونقاط الثقة (`TrustScore`) تلقائياً.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (طرفي الحجز أو الإدارة).',
    ].join('\n'),
    requestExamples: {
      guest_early_cancel: {
        summary: '1. إلغاء مبكر من الضيف (استرداد كامل)',
        value: {
          scenario: 'GUEST_EARLY_CANCEL',
          notes: 'تأجيل موعد الامتحان قبل الوصول بأكثر من 24 ساعة.',
        },
      },
      host_default: {
        summary: '2. تخلف المضيف عن التسليم',
        value: {
          scenario: 'HOST_DEFAULT',
          notes: 'لم يحضر المضيف لتسليم المفتاح في الموعد المحدد.',
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      bookingId: SWAGGER_SEED_IDS.BOOKING_ID,
      status: 'CANCELLED',
      refundedToGuestEgp: 640,
      hostPenaltyAppliedEgp: 0,
    },
  },
  'POST /api/v1/bookings/{id}/damage-claim': {
    titleAr: 'تقديم مطالبة تلفيات عند المغادرة وتجميد التأمين',
    ownerModule: 'member_3_bookings_engine',
    recommendedRole: 'host',
    description: [
      '**الهدف (Purpose):** عند وجود أضرار بالوحدة يرفض المضيف مصافحة الخروج ويرفع مطالبة موثقة بصور حية لتجميد مبلغ التأمين وإحالته لتحكيم المشرف المالي/النزاعات.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (المضيف مالك الوحدة).',
    ].join('\n'),
    requestExamples: {
      damage_claim: {
        summary: 'مطالبة تعويض 150 ج.م عن تلف أثاث',
        value: {
          claimedAmountEgp: 150,
          description: 'كسر في لوح زجاج طاولة المذاكرة موثق بصور لحظة المغادرة.',
          evidencePhotos: [`/api/v1/disputes/evidence/${SWAGGER_SEED_IDS.EVIDENCE_FILENAME}`],
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      claimId: SWAGGER_SEED_IDS.CLAIM_ID,
      bookingId: SWAGGER_SEED_IDS.BOOKING_ID,
      status: 'OPEN',
      claimedAmountEgp: 150,
      depositHoldStatus: 'FROZEN_IN_DISPUTE',
    },
  },
  'POST /api/v1/bookings/maintenance/release-expired-locks': {
    titleAr: 'تحرير الأقفال المؤقتة المنتهية (30 دقيقة) — صيانة الإدارة',
    ownerModule: 'member_3_bookings_engine',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** مهمة صيانة تفحص كافة طلبات الحجز التي تجاوزت نافذة رد المضيف (30 دقيقة) وتحرر تواريخها وترد المبلغ المحجوز للضيوف.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` + `SUPER_ADMIN` مع صلاحية (`manage_users` / `manage_disputes` / `manage_finances` / `manage_staff`).',
    ].join('\n'),
    responseStatus: '201',
    responseExample: { releasedCount: 0, checkedAt: '2026-12-09T10:00:00.000Z' },
  },
  'POST /api/v1/bookings/{id}/extend': {
    titleAr: 'تمديد مدة الإقامة لحجز مؤكد أو نشط',
    ownerModule: 'member_3_bookings_engine',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** تمديد الحجز بعدد ليالٍ إضافية (`additionalNights`) بعد فحص توفر الأيام الجديدة وخصم فرق الإيجار والعمولة ذرياً من محفظة الضيف.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (الضيف صاحب الحجز أو الإدارة).',
    ].join('\n'),
    requestExamples: {
      extend_one_night: {
        summary: 'تمديد الإقامة ليلتين إضافيتين',
        value: { additionalNights: 2 },
      },
    },
    responseStatus: '201',
    responseExample: {
      bookingId: SWAGGER_SEED_IDS.BOOKING_ID,
      additionalNights: 2,
      addedGrossRentEgp: 440,
      newCheckOutDate: '2026-12-23',
    },
  },

  // =========================================================================
  // 07. Payments & Wallet (7 endpoints)
  // =========================================================================
  'GET /api/v1/payments/financial-config': {
    titleAr: 'السياسات المالية العامة (العمولة، التأمين، خصم CSR)',
    ownerModule: 'member_5_wallet_disputes_verify',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** استرجاع إعدادات السياسة المالية النشطة للقراءة العامة (نسبة عمولة المنصة، خصم CSR، حدود الإيداع والسحب، وقنوات التحويل الرسمية).',
      '',
      '- **الصلاحية (Access):** عام (`Public`).',
    ].join('\n'),
    responseExample: {
      commissionType: 'PERCENTAGE',
      commissionValue: 8,
      securityDepositMode: 'HOST_DEFINED',
      csrDiscountEnabled: true,
      csrCommissionDiscountValue: 35,
      minPayoutAmountEgp: 100,
      maxPayoutAmountEgp: 250000,
    },
  },
  'GET /api/v1/payments/wallet/my': {
    titleAr: 'محفظة المستخدم الحالي وقيود دفتر الأستاذ المزدوج',
    ownerModule: 'member_5_wallet_disputes_verify',
    recommendedRole: 'any',
    description: [
      '**الهدف (Purpose):** عرض الرصيد المتاح (`availableWalletBalance`)، الرصيد المحتجز في الضمان (`escrowHeldBalance`)، المسحوبات، سجل قيود `LedgerEntry`، وطلبات الإيداع والسحب.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`.',
    ].join('\n'),
    responseExample: {
      userId: SWAGGER_SEED_IDS.GUEST_ID,
      availableWalletBalance: 2500,
      escrowHeldBalance: 640,
      withdrawnBalance: 0,
      ledgerEntries: [],
      payoutRequests: [],
    },
  },
  'POST /api/v1/payments/wallet/deposit': {
    titleAr: 'تقديم طلب شحن/إيداع رصيد في المحفظة',
    ownerModule: 'member_5_wallet_disputes_verify',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** إنشاء طلب شحن محفظة عبر `INSTAPAY` أو المحافظ الإلكترونية المصرية (`VODAFONE_CASH` / `ORANGE_CASH` / `ETISALAT_CASH` / `WE_PAY` / `BANK_TRANSFER`) بمبلغ بين 50 و200,000 ج.م مع إرفاق المرجع وإيصال التحويل.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`. في وضع التشغيل القياسي يُعتمد الطلب عبر `PATCH /api/v1/admin/deposits/{id}/approve`.',
    ].join('\n'),
    requestExamples: {
      instapay_deposit: {
        summary: 'طلب شحن 1,500 ج.م عبر InstaPay',
        value: {
          amountEgp: 1500,
          paymentMethod: 'INSTAPAY',
          referenceIdentifier: 'INSTAPAY-TXN-2026-88412',
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      depositId: SWAGGER_SEED_IDS.DEPOSIT_ID,
      status: 'PENDING',
      amountEgp: 1500,
      paymentMethod: 'INSTAPAY',
    },
  },
  'POST /api/v1/payments/payouts/request': {
    titleAr: 'تقديم طلب سحب أرباح المضيف (InstaPay / فودافون كاش)',
    ownerModule: 'member_5_wallet_disputes_verify',
    recommendedRole: 'host',
    description: [
      '**الهدف (Purpose):** سحب الرصيد المتاح للمضيف (الحد الأدنى 100 ج.م) عبر معاملة معزولة (`Serializable`) تمنع السحب المزدوج وتنشئ طلب سحب بانتظار اعتماد المشرف المالي.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` + `VerifiedUserGuard`.',
    ].join('\n'),
    requestExamples: {
      instapay_payout: {
        summary: '1. سحب عبر InstaPay',
        value: {
          amountEgp: 500,
          method: 'INSTAPAY',
          accountIdentifier: 'host.cairo@instapay',
        },
      },
      vodafone_cash_payout: {
        summary: '2. سحب عبر فودافون كاش',
        value: {
          amountEgp: 300,
          method: 'VODAFONE_CASH',
          accountIdentifier: '01012345678',
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      id: SWAGGER_SEED_IDS.PAYOUT_ID,
      status: 'PENDING',
      amountEgp: 500,
      method: 'INSTAPAY',
      accountIdentifier: 'host.cairo@instapay',
    },
  },
  'POST /api/v1/payments/escrow/release-eligible': {
    titleAr: 'تحرير الضمانات المؤهلة (مرور 24 ساعة بعد الوصول بدون نزاع)',
    ownerModule: 'member_5_wallet_disputes_verify',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** تشغيل دورة تحرير جميع أموال الضمان المؤهلة تلقائياً (مرور >= 24 ساعة من تسجيل الوصول دون نزاعات مفتوحة) وتحويل صافي الإيجار للمضيفين.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` + `SUPER_ADMIN` بصلاحية `manage_finances` أو `manage_staff`.',
    ].join('\n'),
    responseStatus: '201',
    responseExample: { releasedCount: 1, totalReleasedEgp: 404.8 },
  },
  'POST /api/v1/payments/escrow/release/{bookingId}': {
    titleAr: 'تحرير فوري/يدوي لضمان حجز محدد (للإدارة المالية)',
    ownerModule: 'member_5_wallet_disputes_verify',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** تدخل إداري مالي لتحرير ضمان حجز معين بشكل فوري وموثق في دفتر الأستاذ.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` + `SUPER_ADMIN` بصلاحية `manage_finances` أو `manage_staff`.',
    ].join('\n'),
    responseStatus: '201',
    responseExample: {
      success: true,
      bookingId: SWAGGER_SEED_IDS.BOOKING_ID,
      releasedAmount: 404.8,
    },
  },
  'GET /api/v1/payments/booking/{bookingId}': {
    titleAr: 'قيود دفتر الأستاذ المزدوج لحجز محدد',
    ownerModule: 'member_5_wallet_disputes_verify',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** استرجاع القيود المحاسبية غير القابلة للتعديل (`LedgerEntry`) الخاصة بحجز محدد. المستخدم العادي يرى قيوده فقط، بينما المشرف المالي يرى جميع القيود.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (حماية BOLA).',
    ].join('\n'),
    responseExample: [
      {
        id: 'led-001',
        bookingId: SWAGGER_SEED_IDS.BOOKING_ID,
        type: 'ESCROW_CAPTURE',
        direction: 'DEBIT',
        amountEgp: 640,
        balanceAfterEgp: 2500,
      },
    ],
  },

  // =========================================================================
  // 08. Contracts (4 endpoints)
  // =========================================================================
  'GET /api/v1/contracts/template': {
    titleAr: 'قالب العقد القانوني المصري النشط (قانون 4 لسنة 1996)',
    ownerModule: 'member_4_host_contracts_handover',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** عرض الإصدار النشط الحالي من قالب عقد الإيجار الإلكتروني الموحد وبنوده القانونية ومرجع القانون المدني المصري رقم 4 لسنة 1996 وقانون التوقيع الإلكتروني 15 لسنة 2004.',
      '',
      '- **الصلاحية (Access):** عام (`Public`).',
    ].join('\n'),
    responseExample: {
      versionNumber: 1,
      title: 'عقد الإيجار الإلكتروني الموحد — الإصدار الأول (قانون ٤ لسنة ١٩٩٦)',
      lawReferenceAr: 'قانون رقم ٤ لسنة ١٩٩٦ وقانون التوقيع الإلكتروني رقم ١٥ لسنة ٢٠٠٤',
      clauses: [],
    },
  },
  'GET /api/v1/contracts/{bookingId}': {
    titleAr: 'جلب العقد الرقمي المجمّد لحجز وبصمة SHA-256',
    ownerModule: 'member_4_host_contracts_handover',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** استرجاع لقطة العقد الرقمي غير القابلة للتعديل بأثر رجعي (`Non-Retroactive Snapshot`) مع بصمة `contractHashSha256` وتوقيعي الضيف والمضيف.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (طرفي الحجز أو الإدارة المخولة).',
    ].join('\n'),
    responseExample: {
      id: 'contract-001',
      bookingId: SWAGGER_SEED_IDS.BOOKING_ID,
      contractVersionNumber: 1,
      contractHashSha256: SWAGGER_SEED_IDS.SHA256_SAMPLE,
      guestSignatureHash: 'a1b2c3d4e5f6...',
      hostSignatureHash: 'f6e5d4c3b2a1...',
      contractPdfUrl: `/api/v1/contracts/${SWAGGER_SEED_IDS.BOOKING_ID}/download`,
    },
  },
  'GET /api/v1/contracts/{bookingId}/download': {
    titleAr: 'تنزيل وثيقة العقد الرقمي (PDF ثنائي أو JSON معاينة)',
    ownerModule: 'member_4_host_contracts_handover',
    recommendedRole: 'guest',
    binaryResponseContentType: 'application/pdf',
    description: [
      '**الهدف (Purpose):** توليد وتحميل ملف **PDF** رسمي للعقد الرقمي العربي عبر `PDFKit` مرفق به رمز QR والبصمة التشفيرية. مرّر `?format=json` للحصول على معاينة JSON بدلاً من ملف PDF.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (طرفي الحجز أو الإدارة).',
    ].join('\n'),
    responseDescription: 'Official Arabic Digital Contract PDF binary (or JSON when ?format=json)',
  },
  'POST /api/v1/contracts/{bookingId}/csr-voucher': {
    titleAr: 'إصدار إيصال دعم مجتمعي (CSR) موثق ضريبياً لحجز',
    ownerModule: 'member_4_host_contracts_handover',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** إصدار وتوثيق قسيمة تكافل طبي/طلابي (CSR) مرتبطة بحجز فعلي مع رمز تحقق ضريبي للجهة الشريكة.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`.',
    ].join('\n'),
    requestExamples: {
      medical_csr: {
        summary: 'قسيمة دعم لمرضى معهد الأورام',
        value: {
          partnerOrganizationName: 'صندوق رحال للرعاية الطبية CSR',
          amountEgp: 150,
          beneficiaryHospital: 'المعهد القومي للأورام - فم الخليج',
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      voucherCode: 'CSR-EG-2026-0091',
      bookingId: SWAGGER_SEED_IDS.BOOKING_ID,
      amountEgp: 150,
      beneficiaryHospital: 'المعهد القومي للأورام - فم الخليج',
    },
  },

  // =========================================================================
  // 09. Disputes & Evidence (10 endpoints)
  // =========================================================================
  'POST /api/v1/disputes/evidence/upload': {
    titleAr: 'رفع دليل نزاع محمي وحساب بصمته SHA-256 فورياً',
    ownerModule: 'member_5_wallet_disputes_verify',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** رفع ملف دليل جنائي (`JPEG/PNG/WEBP/PDF/MP4/MOV` حتى 25MB)، التحقق من تطابق الـ Magic Bytes والامتداد، حفظه في مجلد معزول خارج `/uploads` (`private_storage/evidence`)، وحساب بصمة **SHA-256** فورية لبايتات الملف.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`. حقل الملف: `file`.',
    ].join('\n'),
    responseStatus: '201',
    responseExample: {
      url: `/api/v1/disputes/evidence/${SWAGGER_SEED_IDS.EVIDENCE_FILENAME}`,
      storedFileName: SWAGGER_SEED_IDS.EVIDENCE_FILENAME,
      sha256: SWAGGER_SEED_IDS.SHA256_SAMPLE,
      badgeAr: 'تم توثيق البصمة الرقمية للملف (SHA-256)',
    },
  },
  'GET /api/v1/disputes/evidence/{filename}': {
    titleAr: 'تنزيل/بث ملف دليل نزاع محمي (Bearer فقط)',
    ownerModule: 'member_5_wallet_disputes_verify',
    recommendedRole: 'guest',
    binaryResponseContentType: 'application/octet-stream',
    description: [
      '**الهدف (Purpose):** بث ملف دليل نزاع محمي بعد التحقق الصارم من أن الطالب هو أحد طرفي الحجز المرتبط بالدليل أو مشرف مخول (يُمنع الوصول عبر `/uploads/evidence` العام نهائياً).',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` عبر ترويسة `Authorization: Bearer` فقط.',
    ].join('\n'),
    responseDescription: 'Binary protected evidence file stream with Cache-Control: no-store',
  },
  'POST /api/v1/disputes/report': {
    titleAr: 'فتح بلاغ نزاع رسمي وتجميد أموال الضمان فوراً',
    ownerModule: 'member_5_wallet_disputes_verify',
    recommendedRole: 'host',
    description: [
      '**الهدف (Purpose):** فتح ملف نزاع رسمي، تجميد الضمان البنكي والتأمين، توليد رقم مرجع جنائي (`EG-FORENSIC-...`) وبصمة حزمة أدلة SHA-256، وتصعيد الملف إلى لوحة التحكيم الإداري.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (أحد طرفي الحجز).',
    ].join('\n'),
    requestExamples: {
      property_damage_dispute: {
        summary: 'بلاغ تلفيات مدعوم بدليل مصور وبنود مطالبة',
        value: {
          bookingId: SWAGGER_SEED_IDS.BOOKING_ID,
          incidentCategory: 'PROPERTY_DAMAGE',
          incidentOccurredAt: '2026-12-21T11:30:00.000Z',
          reasonCode: 'CHECKOUT_DAMAGE_CLAIM',
          description: 'كسر في لوح زجاج طاولة المعيشة تم توثيقه أثناء معاينة المغادرة.',
          claimedAmountEgp: 150,
          itemizedClaims: [
            {
              itemAr: 'استبدال زجاج طاولة المعيشة',
              estimatedEgp: 150,
              notesAr: 'موثق بصورة الكاميرا الحية',
            },
          ],
          evidencePhotos: [`/api/v1/disputes/evidence/${SWAGGER_SEED_IDS.EVIDENCE_FILENAME}`],
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      id: SWAGGER_SEED_IDS.DISPUTE_ID,
      bookingId: SWAGGER_SEED_IDS.BOOKING_ID,
      status: 'OPEN',
      policeReportRef: SWAGGER_SEED_IDS.POLICE_REF_SAMPLE,
      evidenceBundleHash: SWAGGER_SEED_IDS.SHA256_SAMPLE,
    },
  },
  'PATCH /api/v1/disputes/{id}/police-report': {
    titleAr: 'ربط رقم محضر الشرطة الرسمي ورد الطرف المشكو في حقه',
    ownerModule: 'member_5_wallet_disputes_verify',
    recommendedRole: 'host',
    description: [
      '**الهدف (Purpose):** تحديث ملف النزاع برقم محضر الشرطة الرسمي وقسم الشرطة وتاريخ المحضر، أو تسجيل مذكرة دفاع الطرف الآخر.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (طرفي النزاع أو الإدارة).',
    ].join('\n'),
    requestExamples: {
      link_police_report: {
        summary: 'ربط محضر قسم السيدة زينب',
        value: {
          officialPoliceReportNumber: '4512 لسنة 2026 إداري السيدة زينب',
          officialPoliceStationAr: 'قسم شرطة السيدة زينب - القاهرة',
          officialPoliceReportDate: '2026-12-21',
          respondentDefenseAr: 'تم تسليم الوحدة بحالة سليمة.',
        },
      },
    },
    responseExample: {
      id: SWAGGER_SEED_IDS.DISPUTE_ID,
      officialPoliceReportNumber: '4512 لسنة 2026 إداري السيدة زينب',
      officialPoliceStationAr: 'قسم شرطة السيدة زينب - القاهرة',
    },
  },
  'GET /api/v1/disputes/booking/{bookingId}': {
    titleAr: 'تفاصيل النزاع القائم لحجز محدد',
    ownerModule: 'member_5_wallet_disputes_verify',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** استرجاع ملف النزاع المرتبط بحجز معين والأدلة وحالة التحكيم.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (طرفي الحجز أو الإدارة).',
    ].join('\n'),
    responseExample: {
      id: SWAGGER_SEED_IDS.DISPUTE_ID,
      bookingId: SWAGGER_SEED_IDS.BOOKING_ID,
      status: 'OPEN',
      claimedAmountEgp: 150,
    },
  },
  'GET /api/v1/disputes/booking/{bookingId}/police-report-kit': {
    titleAr: 'توليد حقيبة محضر الشرطة والتقرير الجنائي (JSON)',
    ownerModule: 'member_5_wallet_disputes_verify',
    recommendedRole: 'guest',
    description: [
      '**الهدف (Purpose):** تجميع حقيبة جنائية رسمية موثقة من سجلات PostgreSQL (بيانات الحجز، توثيق الهوية المقنّع، العقد، الخط الزمني، بصمات SHA-256، والأدلة) لتقديمها لقسم الشرطة.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (طرفي الحجز أو الإدارة).',
    ].join('\n'),
    responseExample: {
      reportNumber: SWAGGER_SEED_IDS.POLICE_REF_SAMPLE,
      bookingId: SWAGGER_SEED_IDS.BOOKING_ID,
      forensicSealSha256: SWAGGER_SEED_IDS.SHA256_SAMPLE,
      parties: {},
      evidenceItems: [],
    },
  },
  'GET /api/v1/disputes/reference/{refNumber}': {
    titleAr: 'البحث عن التقرير الجنائي بالرقم المرجعي للمحضر',
    ownerModule: 'member_5_wallet_disputes_verify',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** استرجاع حقيبة التقرير الجنائي الكاملة باستخدام الرقم المرجعي (`EG-FORENSIC-...` أو `disp-...` أو معرّف الحجز).',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (طرفي النزاع أو الإدارة).',
    ].join('\n'),
    responseExample: {
      reportNumber: SWAGGER_SEED_IDS.POLICE_REF_SAMPLE,
      status: 'OPEN',
      forensicSealSha256: SWAGGER_SEED_IDS.SHA256_SAMPLE,
    },
  },
  'GET /api/v1/disputes/verify-hash/{hash}': {
    titleAr: 'التحقق العام من بصمة SHA-256 لمستند أو عقد أو محضر',
    ownerModule: 'member_5_wallet_disputes_verify',
    recommendedRole: 'none',
    description: [
      '**الهدف (Purpose):** مسار تحقق عام يسمح لأي جهة رسمية أو محكمة أو مستخدم بالتحقق من أصالة بصمة **SHA-256** لعقد أو ختم جنائي أو رقم مرجع محضر دون كشف بيانات شخصية حساسة.',
      '',
      '- **الصلاحية (Access):** عام (`Public`).',
    ].join('\n'),
    responseExample: {
      verified: true,
      matchType: 'CONTRACT_HASH',
      hash: SWAGGER_SEED_IDS.SHA256_SAMPLE,
      issuedAt: '2026-12-09T10:00:00.000Z',
    },
  },
  'GET /api/v1/disputes/booking/{bookingId}/police-report.pdf': {
    titleAr: 'تنزيل ملف PDF الرسمي لحقيبة محضر الشرطة (بمعرف الحجز)',
    ownerModule: 'member_5_wallet_disputes_verify',
    recommendedRole: 'guest',
    binaryResponseContentType: 'application/pdf',
    description: [
      '**الهدف (Purpose):** تصدير التقرير الجنائي ومحضر الشرطة كملف **PDF** جاهز للطباعة والتقديم الرسمي، ممهوراً ببصمات SHA-256 ورمز QR للتحقق.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (طرفي الحجز أو الإدارة).',
    ].join('\n'),
    responseDescription: 'Official Forensic Police Report PDF binary',
  },
  'GET /api/v1/disputes/reference/{refNumber}/police-report.pdf': {
    titleAr: 'تنزيل ملف PDF لمحضر الشرطة (بالرقم المرجعي)',
    ownerModule: 'member_5_wallet_disputes_verify',
    recommendedRole: 'admin',
    binaryResponseContentType: 'application/pdf',
    description: [
      '**الهدف (Purpose):** تصدير ملف **PDF** الرسمي للتقرير الجنائي مباشرة باستخدام الرقم المرجعي `EG-FORENSIC-...`.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (طرفي النزاع أو الإدارة).',
    ].join('\n'),
    responseDescription: 'Official Forensic Police Report PDF binary by reference number',
  },

  // =========================================================================
  // 10. Verification (2 endpoints)
  // =========================================================================
  'GET /api/v1/verification/lookup': {
    titleAr: 'مركز التحقق التشفيري الشامل (بصمة SHA-256 / رقم محضر)',
    ownerModule: 'member_5_wallet_disputes_verify',
    recommendedRole: 'any',
    description: [
      '**الهدف (Purpose):** البحث التشفيري عبر جميع العقود والتوقيعات وأختام الأدلة وأرقام المحاضر الجنائية. يكفي تمرير أحد المعاملات: `hash` أو `q` أو `ref`.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (مقيد بنطاق ملكية المستخدم، وموسّع للمشرفين).',
      '- **ملاحظة مسار بديل:** يدعم السيرفر أيضاً الرابط المختصر `/api/verification/lookup`.',
    ].join('\n'),
    responseExample: {
      matched: true,
      matchType: 'CONTRACT_HASH',
      verificationStatus: 'AUTHENTIC_MATCH',
      bookingId: SWAGGER_SEED_IDS.BOOKING_ID,
      contractHashSha256: SWAGGER_SEED_IDS.SHA256_SAMPLE,
    },
  },
  'POST /api/v1/verification/verify-file': {
    titleAr: 'فحص سلامة ملف (صورة أو PDF) بمقارنة SHA-256 لحظياً',
    ownerModule: 'member_5_wallet_disputes_verify',
    recommendedRole: 'any',
    description: [
      '**الهدف (Purpose):** رفع صورة أو ملف PDF (حتى 25MB) لحساب بصمته **SHA-256** لحظياً ومقارنتها بالأدلة والعقود المحفوظة لكشف أي تلاعب (`AUTHENTIC_MATCH` مقابل `TAMPERED_OR_UNKNOWN`).',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`. حقل الملف: `file`.',
    ].join('\n'),
    responseStatus: '200',
    responseExample: {
      computedSha256: SWAGGER_SEED_IDS.SHA256_SAMPLE,
      status: 'AUTHENTIC_MATCH',
      matchedFilename: SWAGGER_SEED_IDS.EVIDENCE_FILENAME,
    },
  },

  // =========================================================================
  // 11. Notifications (4 endpoints)
  // =========================================================================
  'GET /api/v1/notifications': {
    titleAr: 'صندوق إشعارات المستخدم الحالي',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'any',
    description: [
      '**الهدف (Purpose):** استرجاع قائمة الإشعارات الفورية والمثبّتة (`isPinned`) وعدد غير المقروء للمستخدم الحالي.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`. معامل `?userId=` يُقبل فقط للمشرف المخول بصلاحية `manage_notifications`.',
    ].join('\n'),
    responseExample: {
      unreadCount: 1,
      items: [
        {
          id: SWAGGER_SEED_IDS.NOTIFICATION_ID,
          type: 'BOOKING_STATUS_UPDATE',
          titleAr: 'تم تأكيد حجزك بنجاح',
          bodyAr: 'يمكنك الآن استعراض رمز الوصول QR والعنوان التفصيلي.',
          isRead: false,
          isPinned: true,
        },
      ],
    },
  },
  'PATCH /api/v1/notifications/read-all': {
    titleAr: 'تحديد جميع الإشعارات كمقروءة',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'any',
    description: [
      '**الهدف (Purpose):** تعليم كافة الإشعارات غير المقروءة للمستخدم الحالي كمقروءة دفعة واحدة.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard`.',
    ].join('\n'),
    requestExamples: {
      mark_my_all_read: {
        summary: 'تعليم إشعاراتي كمقروءة',
        value: {},
      },
    },
    responseExample: { updatedCount: 3, success: true },
  },
  'PATCH /api/v1/notifications/{id}/read': {
    titleAr: 'تحديد إشعار واحد كمقروء',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'any',
    description: [
      '**الهدف (Purpose):** تحديث حالة قراءة إشعار محدد للمستخدم المصادق عليه.',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` (ملك المستخدم فقط).',
    ].join('\n'),
    responseExample: { id: SWAGGER_SEED_IDS.NOTIFICATION_ID, isRead: true },
  },
  'POST /api/v1/notifications/emit': {
    titleAr: 'بث إشعار نظام لمستخدم محدد (إداري)',
    ownerModule: 'member_1_auth_kyc_notifications',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** إرسال إشعار نظام مباشر لمستخدم مع رابط توجيه داخلي آمن (`actionUrl` يبدأ بـ `/`).',
      '',
      '- **الصلاحية (Access):** يتطلب `JwtAuthGuard` + `RolesGuard(SUPER_ADMIN)` + `AdminRoleGuard` (`manage_notifications`).',
    ].join('\n'),
    requestExamples: {
      emit_booking_alert: {
        summary: 'إرسال إشعار تحديث حجز لمستخدم',
        value: {
          userId: SWAGGER_SEED_IDS.GUEST_ID,
          type: 'BOOKING_STATUS_UPDATE',
          titleAr: 'تحديث حالة حجزك رقم #20000000',
          bodyAr: 'تم اعتماد الحجز وتوليد رمز تسجيل الوصول QR.',
          actionUrl: `/bookings/${SWAGGER_SEED_IDS.BOOKING_ID}/active`,
          bookingId: SWAGGER_SEED_IDS.BOOKING_ID,
          isPinned: true,
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      id: SWAGGER_SEED_IDS.NOTIFICATION_ID,
      dispatched: true,
    },
  },

  // =========================================================================
  // 12. Admin Center (41 endpoints — All protected by JwtAuthGuard + RolesGuard(SUPER_ADMIN) + AdminRoleGuard)
  // =========================================================================
  'GET /api/v1/admin/kpis': {
    titleAr: 'مؤشرات الأداء التنفيذية الحية (KPIs)',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** استرجاع مؤشرات الأداء الفورية للوحة التحكم (عدد المستخدمين، العقارات النشطة، حجم الضمان المحتجز، الإيرادات، النزاعات المفتوحة، وطلبات السحب والإيداع المعلقة).',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `super_admin` أو أي من (`manage_finances`, `manage_properties`, `manage_users`, `manage_disputes`).',
    ].join('\n'),
    responseExample: {
      totalUsers: 4,
      verifiedUsers: 4,
      activeProperties: 6,
      activeEscrowVolumeEgp: 640,
      openDisputesCount: 0,
      pendingPayoutsCount: 1,
      pendingDepositsCount: 0,
    },
  },
  'GET /api/v1/admin/users': {
    titleAr: 'قائمة جميع المستخدمين مع الفلترة والبحث',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** استعراض كافة المستخدمين وحالة التوثيق ونقاط الثقة وأرصدة المحافظ مع إمكانية البحث عبر `?search=` أو `?q=`.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_users` أو `manage_staff` (أو `manage_notifications` للقراءة).',
    ].join('\n'),
    responseExample: [
      {
        id: SWAGGER_SEED_IDS.GUEST_ID,
        email: 'guest.demo@example.com',
        role: 'GUEST',
        isKycVerified: true,
        trustScore: 4.95,
        availableWalletBalance: 2500,
      },
    ],
  },
  'GET /api/v1/admin/users/{id}/dossier': {
    titleAr: 'الملف الشامل 360° للمستخدم (هوية، وثائق، محفظة، حجوزات، نزاعات)',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** عرض ملف تحقيقي شامل (360° Dossier) لمستخدم محدد يضم بيانات KYC والوثائق، سجل المحفظة، العقارات، الحجوزات، النزاعات، وسجل التدقيق.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_users` أو `manage_staff`.',
    ].join('\n'),
    responseExample: {
      user: { id: SWAGGER_SEED_IDS.GUEST_ID, role: 'GUEST', isKycVerified: true },
      kyc: { status: 'VERIFIED', nationalIdMasked: '2990515******45' },
      wallet: { availableWalletBalance: 2500, escrowHeldBalance: 0 },
      bookings: [],
      disputes: [],
      auditLogs: [],
    },
  },
  'GET /api/v1/admin/lookup': {
    titleAr: 'البحث الإداري والجنائي الشامل عبر كامل المنصة',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** بحث موحّد عبر المستخدمين والحجوزات والنزاعات ومحاضر الشرطة وبصمات SHA-256 عبر `?q=` أو `?search=`.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_users` أو `manage_disputes` أو `manage_staff`.',
    ].join('\n'),
    responseExample: { query: 'guest.demo', users: [], bookings: [], disputes: [], contracts: [] },
  },
  'GET /api/v1/admin/staff': {
    titleAr: 'قائمة فريق الإدارة والرتب الصلاحيات',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** عرض جميع أعضاء الطاقم الرقابي (`super_admin`, `finance_admin`, `trust_safety_admin`, `ops_moderator`) وصلاحياتهم التفصيلية.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_staff` (المدير التنفيذي الأعلى).',
    ].join('\n'),
    responseExample: [
      {
        id: SWAGGER_SEED_IDS.SUPER_ADMIN_ID,
        email: 'admin.demo@example.com',
        role: 'SUPER_ADMIN',
        adminRoleTier: 'super_admin',
      },
    ],
  },
  'POST /api/v1/admin/staff': {
    titleAr: 'تعيين أو ترقية موظف إداري برتبة وصلاحيات محددة',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** إنشاء حساب مشرف جديد أو ترقية مستخدم قائم (`userId`) إلى رتبة إدارية (`finance_admin`, `trust_safety_admin`, `ops_moderator`, أو `super_admin`) مع مصفوفة صلاحيات اختيارية.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_staff`.',
    ].join('\n'),
    requestExamples: {
      create_finance_admin: {
        summary: 'تعيين مدير مالي جديد (finance_admin)',
        value: {
          fullNameAr: 'أحمد يحيى — المشرف المالي',
          email: 'finance.lead@rahal.eg',
          phoneNumber: '+201055544433',
          adminRoleTier: 'finance_admin',
          adminPermissions: ['manage_finances', 'manage_financial_config', 'view_audit_logs'],
          reason: 'إسناد مراجعة طلبات السحب والإيداع',
          password: 'FinanceStrongPassword2026!',
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      id: '00000000-0000-4000-8000-000000000010',
      role: 'SUPER_ADMIN',
      adminRoleTier: 'finance_admin',
    },
  },
  'PATCH /api/v1/admin/users/{id}/status': {
    titleAr: 'تحديث حوكمة مستخدم (تفعيل/إيقاف/اعتماد KYC/نقاط الثقة)',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** تفعيل أو تعليق أو حظر مستخدم، اعتماد أو رفض توثيق KYC أو الحالة الخاصة، أو تعديل درجة الثقة (`1.0`–`5.0`) مع تسجيل العملية في `AuditLog`.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_users` (وتتطلب `manage_staff` عند تعديل `role` أو `adminRoleTier` أو `adminPermissions`).',
    ].join('\n'),
    requestExamples: {
      verify_user: {
        summary: '1. تفعيل الحساب واعتماد KYC',
        value: {
          isActive: true,
          isKycVerified: true,
          accountStatus: 'ACTIVE',
          kycStatus: 'verified',
          reason: 'تمت المطابقة الإدارية بنجاح',
        },
      },
      suspend_user: {
        summary: '2. إيقاف مؤقت للحساب',
        value: {
          isActive: false,
          accountStatus: 'SUSPENDED',
          suspensionReason: 'مخالفة قواعد عدم التواصل الخارجي',
        },
      },
    },
    responseExample: {
      id: SWAGGER_SEED_IDS.GUEST_ID,
      isActive: true,
      isKycVerified: true,
      accountStatus: 'ACTIVE',
    },
  },
  'PATCH /api/v1/admin/staff/{id}/role': {
    titleAr: 'تعديل رتبة أو صلاحيات أحد أفراد الطاقم الإداري',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** تعديل `adminRoleTier` أو مصفوفة `adminPermissions` التفصيلية (من أصل 8 مفاتيح صلاحية) لمشرف إداري.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_staff`.',
    ].join('\n'),
    requestExamples: {
      update_staff_permissions: {
        summary: 'تعديل صلاحيات مشرف الثقة والسلامة',
        value: {
          adminRoleTier: 'trust_safety_admin',
          adminPermissions: ['manage_users', 'manage_properties', 'manage_disputes', 'view_audit_logs'],
          reason: 'تحديث نطاق المسؤوليات الدورية',
        },
      },
    },
    responseExample: {
      id: SWAGGER_SEED_IDS.SUPER_ADMIN_ID,
      adminRoleTier: 'trust_safety_admin',
    },
  },
  'DELETE /api/v1/admin/users/{id}': {
    titleAr: 'تعطيل/أرشفة حساب مستخدم إدارياً (Soft Deactivate)',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** تعطيل ناعم (`isActive: false`) لحساب مستخدم مع الاحتفاظ بكافة السجلات القانونية والمحاسبية للرقابة.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `super_admin` أو `manage_staff`.',
    ].join('\n'),
    responseExample: { id: SWAGGER_SEED_IDS.GUEST_ID, isActive: false },
  },
  'GET /api/v1/admin/properties': {
    titleAr: 'قائمة جميع العقارات للإشراف والرقابة',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** استعراض كل الوحدات السكنية عبر المحافظات (المعتمدة، المعلقة، المرفوضة، والموقوفة) للمراجعة الإشرافية.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_properties`.',
    ].join('\n'),
    responseExample: [
      {
        id: SWAGGER_SEED_IDS.PROPERTY_ID,
        title: 'غرفة هادئة ومجهزة للمرضى بجوار المعهد القومي للأورام',
        moderationStatus: 'APPROVED',
        isActive: true,
      },
    ],
  },
  'PATCH /api/v1/admin/properties/{id}/moderate': {
    titleAr: 'اعتماد أو إيقاف أو رفض وحدة سكنية',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** اتخاذ قرار إشرافي (`approve` | `pause` | `reject`) على إعلان وحدة سكنية مع حفظ ملاحظات المراجعة وتسجيل الحدث في `AuditLog`.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_properties`.',
    ].join('\n'),
    requestExamples: {
      approve_property: {
        summary: 'اعتماد ونشر الوحدة',
        value: {
          action: 'approve',
          moderationNotes: 'جميع الصور والبيانات مطابقة لمعايير رحال.',
        },
      },
    },
    responseExample: {
      id: SWAGGER_SEED_IDS.PROPERTY_ID,
      moderationStatus: 'APPROVED',
      isApproved: true,
      isActive: true,
    },
  },
  'GET /api/v1/admin/disputes': {
    titleAr: 'قائمة النزاعات المفتوحة والمغلقة مع الفلترة',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** استعراض جميع النزاعات مع روابط الأدلة المحمية والبحث عبر بصمة SHA-256 أو رقم محضر الشرطة (`?search=` / `?q=`).',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_disputes`.',
    ].join('\n'),
    responseExample: [],
  },
  'GET /api/v1/admin/disputes/{id}': {
    titleAr: 'تفاصيل ملف نزاع واحد لصفحة التحكيم',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** جلب كامل ملف النزاع أو مطالبة التأمين بما يشمل صور الأدلة والخط الزمني وبيانات الطرفين لصفحة الفصل التحكيمي.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_disputes`.',
    ].join('\n'),
    responseExample: {
      id: SWAGGER_SEED_IDS.DISPUTE_ID,
      bookingId: SWAGGER_SEED_IDS.BOOKING_ID,
      status: 'OPEN',
      claimedAmountEgp: 150,
    },
  },
  'PATCH /api/v1/admin/disputes/{id}/resolve': {
    titleAr: 'إصدار حكم تحكيمي ملزم ومقفل مالياً في نزاع',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** الفصل النهائي في نزاع مفتوح (`FULL_REFUND_TO_GUEST`, `RELEASE_TO_HOST`, أو `SPLIT_50_50`) وترحيل قيود `LedgerEntry` ذرياً. يُمنع إعادة تسوية النزاع المغلق.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_disputes`.',
    ].join('\n'),
    requestExamples: {
      split_50_50: {
        summary: '1. تسوية عادلة 50/50',
        value: {
          resolutionType: 'SPLIT_50_50',
          adminNotes: 'تقسيم التأمين مناصفة بعد فحص الأدلة.',
          hostAwardAmountEgp: 100,
          guestRefundAmountEgp: 100,
        },
      },
      refund_guest: {
        summary: '2. رد كامل المبلغ للضيف',
        value: {
          resolutionType: 'FULL_REFUND_TO_GUEST',
          adminNotes: 'ثبوت عدم مطابقة المرافق.',
          hostAwardAmountEgp: 0,
          guestRefundAmountEgp: 200,
        },
      },
    },
    responseExample: {
      disputeId: SWAGGER_SEED_IDS.DISPUTE_ID,
      status: 'RESOLVED',
      resolutionType: 'SPLIT_50_50',
    },
  },
  'GET /api/v1/admin/contracts': {
    titleAr: 'قائمة جميع العقود الرقمية الموقعة وبصماتها SHA-256',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** استعراض كل العقود الرقمية المسجلة وبصماتها التشفيرية مع إمكانية التصفية ببادئة الـ Hash أو اسم الطرف.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_disputes` أو `manage_finances` أو `manage_staff`.',
    ].join('\n'),
    responseExample: [
      {
        bookingId: SWAGGER_SEED_IDS.BOOKING_ID,
        contractHashSha256: SWAGGER_SEED_IDS.SHA256_SAMPLE,
      },
    ],
  },
  'GET /api/v1/admin/contracts/versions': {
    titleAr: 'استعراض إصدارات قوالب العقود القانونية',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** عرض جميع إصدارات قوالب العقود (`DRAFT`, `SCHEDULED`, `ACTIVE`, `ARCHIVED`) ضمن محرك عدم الأثر الرجعي (Non-Retroactive Versioning).',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_disputes` أو `manage_finances` أو `manage_staff`.',
    ].join('\n'),
    responseExample: [
      {
        id: SWAGGER_SEED_IDS.CONTRACT_VERSION_ID,
        versionNumber: 1,
        status: 'ACTIVE',
      },
    ],
  },
  'POST /api/v1/admin/contracts/versions': {
    titleAr: 'إنشاء إصدار جديد لقالب العقد القانوني (DRAFT)',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** إنشاء مسودة إصدار جديد للعقد القانوني. لا يؤثر أبداً على العقود الموقعة سابقاً لأن كل حجز يحتفظ بلقطة مجمّدة من إصداره.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `super_admin` أو `manage_staff`.',
    ].join('\n'),
    requestExamples: {
      create_draft_v2: {
        summary: 'إنشاء مسودة الإصدار القانوني الجديد',
        value: {
          title: 'عقد رحال الإيجاري الموحد — الإصدار الثاني',
          lawReferenceAr: 'القانون المدني المصري رقم ٤ لسنة ١٩٩٦ وقانون التوقيع الإلكتروني ١٥ لسنة ٢٠٠٤',
          preambleAr: 'يسري هذا الإصدار على الحجوزات الجديدة اعتباراً من تاريخ التفعيل.',
          effectiveFrom: '2027-01-01T00:00:00.000Z',
          publishImmediately: false,
          content: [
            {
              clauseNumber: 'البند الأول',
              titleAr: 'نطاق الإقامة المؤقتة',
              bodyAr: 'تُؤجر الوحدة لغرض الإقامة السكنية أو الدراسية أو العلاجية فقط.',
              isMandatory: true,
            },
          ],
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      id: SWAGGER_SEED_IDS.CONTRACT_VERSION_ID,
      versionNumber: 2,
      status: 'DRAFT',
    },
  },
  'PATCH /api/v1/admin/contracts/versions/{id}': {
    titleAr: 'تعديل مسودة إصدار عقد قانوني (DRAFT/SCHEDULED فقط)',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** تعديل بنود أو تواريخ سريان إصدار في حالة `DRAFT` أو `SCHEDULED`. الإصدارات النشطة (`ACTIVE`) أو المؤرشفة (`ARCHIVED`) غير قابلة للتعديل.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `super_admin` أو `manage_staff`.',
    ].join('\n'),
    requestExamples: {
      update_draft: {
        summary: 'تحديث عنوان المسودة',
        value: {
          title: 'عقد رحال الإيجاري الموحد — الإصدار الثاني (محدّث)',
        },
      },
    },
    responseExample: {
      id: SWAGGER_SEED_IDS.CONTRACT_VERSION_ID,
      status: 'DRAFT',
    },
  },
  'POST /api/v1/admin/contracts/versions/{id}/publish': {
    titleAr: 'نشر/تفعيل إصدار عقد قانوني للحجوزات الجديدة',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** تفعيل مسودة إصدار العقد (`ACTIVE` أو `SCHEDULED`) لتطبق حصرياً على الحجوزات التي تبدأ من `effectiveFrom`.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `super_admin` أو `manage_staff`.',
    ].join('\n'),
    responseStatus: '201',
    responseExample: {
      id: SWAGGER_SEED_IDS.CONTRACT_VERSION_ID,
      status: 'ACTIVE',
    },
  },
  'POST /api/v1/admin/contracts/versions/{id}/archive': {
    titleAr: 'أرشفة إصدار عقد قانوني',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** أرشفة إصدار عقد قديم دون المساس بأي عقود سابقة موقعة بناءً عليه.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `super_admin` أو `manage_staff`.',
    ].join('\n'),
    responseStatus: '201',
    responseExample: {
      id: SWAGGER_SEED_IDS.CONTRACT_VERSION_ID,
      status: 'ARCHIVED',
    },
  },
  'GET /api/v1/admin/finances/ledger': {
    titleAr: 'مراجعة دفتر الأستاذ المزدوج والخزينة وطلبات السحب',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** استعراض قيود `LedgerEntry` الشاملة وطلبات سحب أرباح المضيفين للرقابة المالية.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_finances`.',
    ].join('\n'),
    responseExample: { ledgerEntries: [], payoutRequests: [] },
  },
  'GET /api/v1/admin/payouts': {
    titleAr: 'قائمة جميع طلبات سحب أرباح المضيفين',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** استرجاع كل طلبات السحب المعلقة والمدفوعة والمرفوضة للمضيفين.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_finances`.',
    ].join('\n'),
    responseExample: [
      {
        id: SWAGGER_SEED_IDS.PAYOUT_ID,
        amountEgp: 1500,
        method: 'INSTAPAY',
        accountIdentifier: 'host.cairo@instapay',
        status: 'PENDING',
      },
    ],
  },
  'PATCH /api/v1/admin/payouts/{id}/approve': {
    titleAr: 'اعتماد طلب سحب أرباح مضيف وتوثيق مرجع التحويل',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** اعتماد طلب سحب معلق، حفظ `transactionRef` وإيصال التحويل، وزيادة `withdrawnBalance` مع قيد تدقيق.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_finances`.',
    ].join('\n'),
    requestExamples: {
      approve_payout: {
        summary: 'اعتماد تحويل InstaPay',
        value: {
          transactionRef: 'INSTAPAY-2026-99104',
          adminNotes: 'تم التحويل لحساب المضيف الموثق.',
        },
      },
    },
    responseExample: {
      id: SWAGGER_SEED_IDS.PAYOUT_ID,
      status: 'PAID',
      transactionRef: 'INSTAPAY-2026-99104',
    },
  },
  'PATCH /api/v1/admin/payouts/{id}/reject': {
    titleAr: 'رفض طلب سحب أرباح وإعادة المبلغ لمحفظة المضيف',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** رفض طلب سحب معلق مع إعادة المبلغ تلقائياً إلى `availableWalletBalance` للمضيف وتسجيل قيد استرداد.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_finances`.',
    ].join('\n'),
    requestExamples: {
      reject_payout: {
        summary: 'رفض الطلب مع سبب واضح',
        value: {
          rejectionReason: 'اسم المستفيد على InstaPay غير مطابق للاسم الموثق في KYC.',
        },
      },
    },
    responseExample: {
      id: SWAGGER_SEED_IDS.PAYOUT_ID,
      status: 'REJECTED',
    },
  },
  'GET /api/v1/admin/deposits/claims': {
    titleAr: 'قائمة مطالبات التلفيات على مبالغ التأمين',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** استعراض مطالبات المضيفين لخصم تعويض من مبالغ التأمين المحتجزة.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_disputes` أو `manage_finances`.',
    ].join('\n'),
    responseExample: [],
  },
  'PATCH /api/v1/admin/deposits/claims/{id}/resolve': {
    titleAr: 'الفصل في مطالبة تلفيات على مبلغ التأمين',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** إصدار قرار (`APPROVED_HOST_AWARD`, `PARTIAL_SETTLEMENT`, أو `REJECTED_REFUND_GUEST`) وتوزيع مبلغ التأمين المحجوز بين المضيف والضيف ذرياً.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_disputes` أو `manage_finances`.',
    ].join('\n'),
    requestExamples: {
      partial_settlement: {
        summary: 'تسوية جزئية للمطالبة',
        value: {
          decision: 'PARTIAL_SETTLEMENT',
          resolvedAmountEgp: 100,
          adminNotes: 'اعتماد 100 ج.م للمضيف ورد الباقي للضيف.',
        },
      },
    },
    responseExample: {
      id: SWAGGER_SEED_IDS.CLAIM_ID,
      status: 'RESOLVED',
      resolvedAmountEgp: 100,
    },
  },
  'GET /api/v1/admin/deposits': {
    titleAr: 'قائمة طلبات شحن/إيداع المحافظ',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** استعراض طلبات الإيداع المعلقة والمعتمدة والمرفوضة المقدمة من الضيوف والمضيفين.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_finances`.',
    ].join('\n'),
    responseExample: [],
  },
  'PATCH /api/v1/admin/deposits/{id}/approve': {
    titleAr: 'اعتماد طلب إيداع وإضافة الرصيد لمحفظة المستخدم',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** قبول طلب شحن المحفظة بعد التحقق من التحويل البنكي/InstaPay، وزيادة `availableWalletBalance` ذرياً مع تسجيل `LedgerEntry` و `AuditLog`.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_finances`.',
    ].join('\n'),
    requestExamples: {
      approve_deposit: {
        summary: 'اعتماد الإيداع',
        value: {
          transactionRef: 'INSTAPAY-IN-2026-44102',
          adminNotes: 'تمت مطابقة الحوالة في كشف الحساب.',
        },
      },
    },
    responseExample: {
      id: SWAGGER_SEED_IDS.DEPOSIT_ID,
      status: 'APPROVED',
    },
  },
  'PATCH /api/v1/admin/deposits/{id}/reject': {
    titleAr: 'رفض طلب إيداع محفظة بدون تعديل الرصيد',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** رفض طلب شحن محفظة غير مطابق دون إضافة أي رصيد وتوثيق سبب الرفض.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_finances`.',
    ].join('\n'),
    requestExamples: {
      reject_deposit: {
        summary: 'رفض طلب إيداع غير مطابق',
        value: {
          rejectionReason: 'لم يصل التحويل المذكور أو صورة الإيصال غير واضحة.',
        },
      },
    },
    responseExample: {
      id: SWAGGER_SEED_IDS.DEPOSIT_ID,
      status: 'REJECTED',
    },
  },
  'GET /api/v1/admin/inquiries/flagged': {
    titleAr: 'قائمة رسائل الشات المحجوبة لمحاولة التواصل الخارجي',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** استعراض التنبيهات والرسائل التي رصدها جدار Regex لمحاولات تبادل أرقام الهواتف أو واتساب قبل الحجز.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_properties` أو `manage_users`.',
    ].join('\n'),
    responseExample: [],
  },
  'GET /api/v1/admin/inquiries/thread': {
    titleAr: 'سياق المحادثة الكامل للإدارة الرقابية',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** عرض سياق المحادثة بين المرسل والمستقبل على وحدة سكنية (`propertyId` مطلوب) لتقييم مخالفة التواصل الخارجي.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_properties` أو `manage_users`.',
    ].join('\n'),
    responseExample: { propertyId: SWAGGER_SEED_IDS.PROPERTY_ID, messages: [] },
  },
  'PATCH /api/v1/admin/inquiries/flagged/{id}/action': {
    titleAr: 'اتخاذ إجراء رقابي على تنبيه محادثة محظورة',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** تنفيذ قرار على تنبيه شات محجوب (`REVIEWED`, `DISMISSED`, `WARN_USER`, `SUSPEND_USER`, أو `SUSPEND_LISTING`).',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_properties` أو `manage_users`.',
    ].join('\n'),
    requestExamples: {
      warn_user: {
        summary: 'توجيه تحذير رسمي للمستخدم',
        value: {
          action: 'WARN_USER',
          notes: 'تحذير أول بشأن محاولة إرسال رقم هاتف قبل تأكيد الحجز.',
        },
      },
    },
    responseExample: {
      id: SWAGGER_SEED_IDS.FLAGGED_INQUIRY_ID,
      action: 'WARN_USER',
      resolved: true,
    },
  },
  'GET /api/v1/admin/audit-logs': {
    titleAr: 'سجلات التدقيق الرقابي غير القابلة للتعديل (AuditLog)',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** استرجاع سجل كافة الإجراءات الإدارية والحساسة عبر المنصة للمراجعة والمساءلة.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `view_audit_logs` أو `manage_staff`.',
    ].join('\n'),
    responseExample: [
      {
        id: 'audit-001',
        actorId: SWAGGER_SEED_IDS.SUPER_ADMIN_ID,
        action: 'MODERATE_PROPERTY',
        createdAt: '2026-12-09T10:00:00.000Z',
      },
    ],
  },
  'GET /api/v1/admin/financial-config': {
    titleAr: 'استعراض إعدادات السياسة المالية والعمولات (إداري)',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** قراءة كافة إعدادات المنصة المالية وقنوات الصرف ونوافذ الإلغاء والتفتيش.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_financial_config` أو `manage_finances`.',
    ].join('\n'),
    responseExample: {
      id: 'default',
      commissionType: 'PERCENTAGE',
      commissionValue: 8,
      csrCommissionDiscountValue: 35,
      inspectionWindowMinutes: 120,
      hostApprovalTimeoutMinutes: 30,
    },
  },
  'PUT /api/v1/admin/financial-config': {
    titleAr: 'تحديث السياسات المالية والعمولات وحدود التأمين',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** تعديل نسبة أو قيمة عمولة المنصة، إعدادات التأمين، خصم CSR، غرامة تخلف المضيف، وقنوات الدفع الرسمية.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_financial_config`.',
    ].join('\n'),
    requestExamples: {
      update_commission: {
        summary: 'تحديث العمولة وخصم CSR',
        value: {
          commissionType: 'PERCENTAGE',
          commissionValue: 8,
          csrDiscountEnabled: true,
          csrCommissionDiscountType: 'PERCENTAGE',
          csrCommissionDiscountValue: 35,
          inspectionWindowMinutes: 120,
          hostApprovalTimeoutMinutes: 30,
        },
      },
    },
    responseExample: {
      id: 'default',
      commissionValue: 8,
      csrCommissionDiscountValue: 35,
    },
  },
  'GET /api/v1/admin/coupons': {
    titleAr: 'قائمة جميع كوبونات الخصم وإحصائيات استخدامها',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** استعراض كل أكواد الخصم الترويجية وعدد مرات الاستخدام وحالة التفعيل وتواريخ الصلاحية.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_finances` أو `manage_financial_config`.',
    ].join('\n'),
    responseExample: [
      {
        id: SWAGGER_SEED_IDS.COUPON_ID,
        code: 'RAHAL50',
        discountType: 'PERCENTAGE',
        discountValue: 50,
        usedCount: 0,
        maxUses: 1000,
        isActive: true,
      },
    ],
  },
  'POST /api/v1/admin/coupons': {
    titleAr: 'إنشاء كوبون خصم جديد (مموّل من عمولة المنصة)',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** إنشاء كود خصم ترويجي جديد (`PERCENTAGE` أو `FIXED`) يُخصم حصرياً من عمولة المنصة دون المساس بصافي أرباح المضيف.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_finances` أو `manage_financial_config`.',
    ].join('\n'),
    requestExamples: {
      create_coupon: {
        summary: 'إنشاء كوبون خصم 20%',
        value: {
          code: 'CARE2026',
          descriptionAr: 'خصم 20% من عمولة المنصة للطلاب والمرضى',
          discountType: 'PERCENTAGE',
          discountValue: 20,
          maxUses: 200,
          validFrom: '2026-12-01T00:00:00.000Z',
          validUntil: '2027-06-01T23:59:59.000Z',
          isActive: true,
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      id: SWAGGER_SEED_IDS.COUPON_ID,
      code: 'CARE2026',
      isActive: true,
    },
  },
  'PATCH /api/v1/admin/coupons/{id}': {
    titleAr: 'تعديل كوبون خصم (القيمة، الحد الأقصى، أو التفعيل)',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** تحديث وصف أو قيمة أو حالة تفعيل كوبون قائم.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_finances` أو `manage_financial_config`.',
    ].join('\n'),
    requestExamples: {
      toggle_coupon: {
        summary: 'تعديل الحد الأقصى للاستخدام',
        value: { maxUses: 500, isActive: true },
      },
    },
    responseExample: { id: SWAGGER_SEED_IDS.COUPON_ID, maxUses: 500, isActive: true },
  },
  'DELETE /api/v1/admin/coupons/{id}': {
    titleAr: 'حذف كوبون خصم',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** حذف كوبون خصم غير مطلوب من النظام.',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_finances` أو `manage_financial_config`.',
    ].join('\n'),
    responseExample: { deleted: true, id: SWAGGER_SEED_IDS.COUPON_ID },
  },
  'POST /api/v1/admin/notifications/broadcast': {
    titleAr: 'بث إشعار جماعي لجميع المستخدمين أو فئة مستهدفة',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** إرسال إعلان رسمي لجميع المستخدمين (`ALL`) أو فئة محددة (`GUEST`, `HOST`, `VERIFIED_USERS`, `UNVERIFIED_USERS`, `SPECIAL_CASE_USERS`, `STAFF`, `CUSTOM_GROUP`, `SINGLE_USER`).',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_notifications`.',
    ].join('\n'),
    requestExamples: {
      broadcast_all: {
        summary: 'بث تنبيه عام للجميع',
        value: {
          targetAudience: 'ALL',
          titleAr: 'تحديث خدمات الضمان الفوري في رحال',
          bodyAr: 'تم تفعيل التسوية التلقائية عبر InstaPay لجميع المضيفين الموثقين.',
          actionUrl: '/notifications',
          type: 'ADMIN_BROADCAST',
          isPinned: false,
        },
      },
    },
    responseStatus: '201',
    responseExample: { sentCount: 4, targetAudience: 'ALL' },
  },
  'POST /api/v1/admin/notifications/direct': {
    titleAr: 'إرسال إشعار إداري مباشر 1-on-1 لمستخدم محدد',
    ownerModule: 'member_6_admin_governance',
    recommendedRole: 'admin',
    description: [
      '**الهدف (Purpose):** توجيه رسالة أو تنبيه رسمي مباشر لمستخدم بعينه (مثل طلب استكمال صورة بطاقة أو إشعار متابعة).',
      '',
      '- **الصلاحية الإدارية المطلوبة:** `manage_notifications`.',
    ].join('\n'),
    requestExamples: {
      direct_message: {
        summary: 'رسالة مباشرة لمستخدم محدد',
        value: {
          targetUserId: SWAGGER_SEED_IDS.GUEST_ID,
          titleAr: 'تأكيد مراجعة حسابك',
          bodyAr: 'تمت مراجعة وثائقك التكميلية بنجاح وأصبحت مؤهلاً لخصم CSR.',
          actionUrl: '/profile',
          type: 'ADMIN_DIRECT_MESSAGE',
          isPinned: true,
        },
      },
    },
    responseStatus: '201',
    responseExample: {
      id: SWAGGER_SEED_IDS.NOTIFICATION_ID,
      targetUserId: SWAGGER_SEED_IDS.GUEST_ID,
      sent: true,
    },
  },
};
