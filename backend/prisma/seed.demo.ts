/**
 * ============================================================================
 * Rahal (رحال) — ISOLATED LOCAL DEMO DATA SEED (`prisma/seed.demo.ts`)
 * ============================================================================
 * NOTE: This file is strictly for LOCAL ACADEMIC DEMONSTRATIONS and can be
 * safely deleted without affecting the application.
 *
 * SECURITY GUARDS:
 *   1. Immediately aborts if `NODE_ENV === 'production'` OR `ALLOW_DEMO_SEED !== 'true'`.
 *   2. Requires `DEMO_USER_PASSWORD` and `DEMO_ADMIN_PASSWORD` via environment
 *      variables (throws if missing — zero hardcoded passwords).
 *   3. Generates a unique random 16-byte salt per user using `crypto.randomBytes`.
 *   4. NEVER updates `passwordHash` or `role` inside any `upsert` -> `update` block.
 * ============================================================================
 */
import 'dotenv/config';
import {
  AllowedGender,
  BookingStatus,
  ContractTemplateStatus,
  DepositHoldStatus,
  Gender,
  IntentProofType,
  LedgerDirection,
  LedgerEntryType,
  PayoutMethod,
  PayoutStatus,
  PrismaClient,
  PropertyAvailabilityStatus,
  RentalMode,
  RentEscrowStatus,
  TargetAudience,
  UnitType,
  UserRole,
  UserType,
  VerificationStatus,
} from '@prisma/client';
import * as crypto from 'crypto';

// Guard Line 1: Hard-abort outside explicit demo opt-in
const isAcademicHostedDemo =
  process.env.ALLOW_ACADEMIC_DEMO_MODE?.trim().toLowerCase() === 'true';
if (
  (process.env.NODE_ENV === 'production' && !isAcademicHostedDemo) ||
  process.env.ALLOW_DEMO_SEED !== 'true'
) {
  console.error(
    '❌ SECURITY GUARD: seed.demo.ts is blocked. Requires ALLOW_DEMO_SEED=true and (NODE_ENV !== "production" or ALLOW_ACADEMIC_DEMO_MODE=true).',
  );
  process.exit(1);
}

const prisma = new PrismaClient();

interface DemoZoneFixture {
  id: string;
  nameAr: string;
  governorate: string;
  latitude: number;
  longitude: number;
  sampleProperty: {
    title: string;
    description: string;
    unitType: UnitType;
    allowedGender: AllowedGender;
    basePricePerNight: number;
    securityDepositAmount: number;
    floorNumber: number;
    hasElevator: boolean;
    maxOccupants: number;
    isCsrSupported: boolean;
    exactAddress: string;
    latOffsetMeters: number;
    lngOffsetMeters: number;
  };
}

const DEMO_SAFE_ZONES: DemoZoneFixture[] = [
  {
    id: 'nci-cairo',
    nameAr: 'المعهد القومي للأورام - فم الخليج',
    governorate: 'Cairo',
    latitude: 30.0244,
    longitude: 31.2308,
    sampleProperty: {
      title: 'غرفة هادئة ومجهزة للمرضى بجوار المعهد القومي للأورام',
      description:
        'غرفة خاصة نظيفة ومعقمة بالدور الأول مع مصعد، مخصصة للمرضى ومرافقيهم على بعد دقائق من فم الخليج.',
      unitType: UnitType.private_room,
      allowedGender: AllowedGender.families_only,
      basePricePerNight: 220,
      securityDepositAmount: 200,
      floorNumber: 1,
      hasElevator: true,
      maxOccupants: 2,
      isCsrSupported: true,
      exactAddress:
        '14 شارع قصر العيني، أمام المعهد القومي للأورام، الدور الأول شقة 3',
      latOffsetMeters: 180,
      lngOffsetMeters: -140,
    },
  },
  {
    id: 'qasr-el-eyni',
    nameAr: 'مستشفيات قصر العيني الجامعي - المنيرة',
    governorate: 'Cairo',
    latitude: 30.0318,
    longitude: 31.2285,
    sampleProperty: {
      title: 'استوديو اقتصادي للمرضى والمرافقين قرب مستشفى القصر العيني',
      description:
        'وحدة مستقلة مريحة قريبة من العيادات الخارجية ومستشفى المنيرة، مناسبة للإقامات القصيرة والطارئة.',
      unitType: UnitType.entire_apartment,
      allowedGender: AllowedGender.any,
      basePricePerNight: 350,
      securityDepositAmount: 250,
      floorNumber: 2,
      hasElevator: true,
      maxOccupants: 3,
      isCsrSupported: true,
      exactAddress:
        '8 شارع مجلس الشعب، السيدة زينب، بجوار مترو سعد زغلول، الدور الثاني شقة 7',
      latOffsetMeters: -210,
      lngOffsetMeters: 165,
    },
  },
  {
    id: 'hospital-57357',
    nameAr: 'مستشفى سرطان الأطفال 57357 - السيدة زينب',
    governorate: 'Cairo',
    latitude: 30.0225,
    longitude: 31.2378,
    sampleProperty: {
      title: 'غرفة عائلية مدعمة للأمهات ومرافقي أطفال مستشفى 57357',
      description:
        'استضافة آمنة وموثقة بالكامل للأمهات والعائلات القادمين من المحافظات لمتابعة جلسات العلاج في 57357.',
      unitType: UnitType.private_room,
      allowedGender: AllowedGender.female_only,
      basePricePerNight: 150,
      securityDepositAmount: 150,
      floorNumber: 3,
      hasElevator: true,
      maxOccupants: 2,
      isCsrSupported: true,
      exactAddress:
        '22 شارع سكة حديد المحجر، السيدة زينب، الدور الثالث شقة 12',
      latOffsetMeters: 195,
      lngOffsetMeters: 175,
    },
  },
  {
    id: 'magdi-yacoub-aswan',
    nameAr: 'مركز مجدي يعقوب للقلب - أسوان',
    governorate: 'Aswan',
    latitude: 24.0889,
    longitude: 32.8998,
    sampleProperty: {
      title: 'سكن ضيافة هادئ ومكيف بجوار مركز مجدي يعقوب للقلب بأسوان',
      description:
        'غرفة مجهزة بالتكييف وكافة سبل الراحة لمرضى القلب ومرافقيهم بأسوان، شاملة دعم وجبات الخير.',
      unitType: UnitType.private_room,
      allowedGender: AllowedGender.families_only,
      basePricePerNight: 200,
      securityDepositAmount: 200,
      floorNumber: 0,
      hasElevator: false,
      maxOccupants: 2,
      isCsrSupported: true,
      exactAddress:
        'شارع كسر الحجر، بجوار مستشفى أسوان الجامعي ومركز القلب، الدور الأرضي',
      latOffsetMeters: -160,
      lngOffsetMeters: 190,
    },
  },
  {
    id: 'borg-el-arab-tech-uni',
    nameAr: 'جامعة برج العرب التكنولوجية - الإسكندرية',
    governorate: 'Alexandria',
    latitude: 30.8693,
    longitude: 29.5692,
    sampleProperty: {
      title: 'غرفة طلابية مشتركة لأيام الامتحانات - جامعة برج العرب التكنولوجية',
      description:
        'سرير في غرفة طلابية مجهزة بمكتب مذاكرة وإنترنت فائق السرعة لطلاب الأقاليم خلال أيام السكاشن والامتحانات.',
      unitType: UnitType.shared_room,
      allowedGender: AllowedGender.male_only,
      basePricePerNight: 120,
      securityDepositAmount: 150,
      floorNumber: 2,
      hasElevator: false,
      maxOccupants: 2,
      isCsrSupported: false,
      exactAddress:
        'الحي السكني الثالث، برج العرب الجديدة، المجاورة الثانية عمارة 41 شقة 6',
      latOffsetMeters: 230,
      lngOffsetMeters: -180,
    },
  },
  {
    id: 'alexandria-university-shatby',
    nameAr: 'مجمع كليات جامعة الإسكندرية ومستشفى الشاطبي',
    governorate: 'Alexandria',
    latitude: 31.2089,
    longitude: 29.9092,
    sampleProperty: {
      title: 'غرفة خاصة للطالبات والباحثات أمام مجمع كليات الشاطبي بالإسكندرية',
      description:
        'غرفة آمنة وموثقة للطالبات المغتربات لحضور مناقشات الدراسات العليا والامتحانات العملية في جامعة الإسكندرية.',
      unitType: UnitType.private_room,
      allowedGender: AllowedGender.female_only,
      basePricePerNight: 240,
      securityDepositAmount: 200,
      floorNumber: 4,
      hasElevator: true,
      maxOccupants: 2,
      isCsrSupported: false,
      exactAddress:
        '19 شارع بورسعيد، الشاطبي، أمام كلية الهندسة والعلوم، الدور الرابع شقة 11',
      latOffsetMeters: -175,
      lngOffsetMeters: -210,
    },
  },
];

const DEMO_PROPERTY_IMAGES = [
  'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1554995207-c18c203602cb?auto=format&fit=crop&w=1000&q=80',
];

function hashPasswordWithUniqueSalt(plainPassword: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function encryptAddress(plainText: string, hexKey: string): string {
  const key = Buffer.from(hexKey, 'hex');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

function hashNationalId(nationalId: string, pepper: string): string {
  return crypto.createHmac('sha256', pepper).update(nationalId.trim()).digest('hex');
}

function shiftCoordinates(
  lat: number,
  lng: number,
  northMeters: number,
  eastMeters: number,
): { approxLat: number; approxLng: number } {
  const earthRadiusMeters = 6378137;
  const dLat = northMeters / earthRadiusMeters;
  const dLng = eastMeters / (earthRadiusMeters * Math.cos((Math.PI * lat) / 180));
  return {
    approxLat: Number((lat + (dLat * 180) / Math.PI).toFixed(6)),
    approxLng: Number((lng + (dLng * 180) / Math.PI).toFixed(6)),
  };
}

function requireStrongEnvPassword(varName: string): string {
  const value = process.env[varName]?.trim();
  if (!value || value.length < 8) {
    throw new Error(
      `Missing or weak ${varName}: set a local password (>= 8 chars) in backend/.env before running seed.demo.ts.`,
    );
  }
  return value;
}

async function main(): Promise<void> {
  // Re-verify guard inside main()
  if (process.env.NODE_ENV === 'production' || process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('seed.demo.ts is disabled in this environment.');
  }

  const demoUserPassword = requireStrongEnvPassword('DEMO_USER_PASSWORD');
  const demoAdminPassword = requireStrongEnvPassword('DEMO_ADMIN_PASSWORD');

  const encryptionKey = process.env.ENCRYPTION_MASTER_KEY?.trim();
  const hashPepper = process.env.HASH_PEPPER_SECRET?.trim();
  if (!encryptionKey || !/^[0-9a-fA-F]{64}$/.test(encryptionKey)) {
    throw new Error('ENCRYPTION_MASTER_KEY (64-char hex) must be set in backend/.env.');
  }
  if (!hashPepper || hashPepper.length < 16) {
    throw new Error('HASH_PEPPER_SECRET (>= 16 chars) must be set in backend/.env.');
  }

  console.log('🚀 Seeding local Rahal academic demo dataset...');
  await prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS "pgcrypto";`);

  // 1. Seed Demo Users (unique random salt per account; NEVER overwrite passwordHash or role on update)
  const guestUser = await prisma.user.upsert({
    where: { firebaseUid: 'demo-guest-001' },
    update: {},
    create: {
      firebaseUid: 'demo-guest-001',
      email: 'guest.demo@example.com',
      emailVerified: true,
      passwordHash: hashPasswordWithUniqueSalt(demoUserPassword),
      authProvider: 'jwt',
      phoneNumber: '+201012349805',
      fullName: 'طالبة تجريبية موثقة (ضيف - البحيرة)',
      role: UserRole.GUEST,
      userType: UserType.student,
      gender: Gender.female,
      trustScore: 4.95,
      availableWalletBalance: 2500.0,
      escrowHeldBalance: 0.0,
      isKycVerified: true,
      isActive: true,
    },
  });

  await prisma.kycVerification.upsert({
    where: { userId: guestUser.id },
    update: {},
    create: {
      userId: guestUser.id,
      nationalIdHash: hashNationalId('29905151801245', hashPepper),
      nationalIdMasked: '2990515******45',
      fullNameOnId: 'طالبة تجريبية موثقة',
      birthDate: '1999-05-15',
      governorateOnId: 'البحيرة',
      genderOnId: Gender.female,
      idFrontImagePath: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=800&q=80',
      idBackImagePath: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=800&q=80',
      selfieLiveImagePath: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=600&q=80',
      faceMatchConfidence: 98.5,
      intentProofType: IntentProofType.student_id,
      intentProofImagePath: 'https://images.unsplash.com/photo-1523050854058-8df90110c9f1?auto=format&fit=crop&w=800&q=80',
      ocrExtractedData: { governorate: 'البحيرة', gender: 'female' },
      status: VerificationStatus.VERIFIED,
      verifiedAt: new Date(),
    },
  });

  const cairoHostUser = await prisma.user.upsert({
    where: { firebaseUid: 'demo-host-cairo-001' },
    update: {},
    create: {
      firebaseUid: 'demo-host-cairo-001',
      email: 'host.cairo@example.com',
      emailVerified: true,
      passwordHash: hashPasswordWithUniqueSalt(demoUserPassword),
      authProvider: 'jwt',
      phoneNumber: '+201000000001',
      fullName: 'مضيف تجريبي موثق (القاهرة)',
      role: UserRole.HOST,
      userType: UserType.host,
      gender: Gender.male,
      trustScore: 4.96,
      availableWalletBalance: 8400.0,
      escrowHeldBalance: 600.0,
      isKycVerified: true,
      isActive: true,
    },
  });

  await prisma.kycVerification.upsert({
    where: { userId: cairoHostUser.id },
    update: {},
    create: {
      userId: cairoHostUser.id,
      nationalIdHash: hashNationalId('27501010101234', hashPepper),
      nationalIdMasked: '2750101******34',
      fullNameOnId: 'مضيف تجريبي موثق',
      birthDate: '1975-01-01',
      governorateOnId: 'القاهرة',
      genderOnId: Gender.male,
      idFrontImagePath: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=800&q=80',
      idBackImagePath: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=800&q=80',
      selfieLiveImagePath: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=600&q=80',
      faceMatchConfidence: 97.9,
      intentProofType: IntentProofType.property_deed,
      intentProofImagePath: 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?auto=format&fit=crop&w=800&q=80',
      ocrExtractedData: { governorate: 'القاهرة', gender: 'male' },
      status: VerificationStatus.VERIFIED,
      verifiedAt: new Date(),
    },
  });

  const alexHostUser = await prisma.user.upsert({
    where: { firebaseUid: 'demo-host-alex-001' },
    update: {},
    create: {
      firebaseUid: 'demo-host-alex-001',
      email: 'host.alex@example.com',
      emailVerified: true,
      passwordHash: hashPasswordWithUniqueSalt(demoUserPassword),
      authProvider: 'jwt',
      phoneNumber: '+201200000004',
      fullName: 'مضيف تجريبي موثق (الإسكندرية)',
      role: UserRole.HOST,
      userType: UserType.host,
      gender: Gender.male,
      trustScore: 4.92,
      availableWalletBalance: 4200.0,
      escrowHeldBalance: 0.0,
      isKycVerified: true,
      isActive: true,
    },
  });

  const adminUser = await prisma.user.upsert({
    where: { firebaseUid: 'demo-admin-001' },
    update: {},
    create: {
      firebaseUid: 'demo-admin-001',
      email: 'admin.demo@example.com',
      emailVerified: true,
      passwordHash: hashPasswordWithUniqueSalt(demoAdminPassword),
      authProvider: 'jwt',
      phoneNumber: '+201099990000',
      fullName: 'مدير المنصة التجريبي (Super Admin)',
      role: UserRole.SUPER_ADMIN,
      adminRoleTier: 'super_admin',
      userType: UserType.both,
      gender: Gender.male,
      trustScore: 5.0,
      availableWalletBalance: 10000.0,
      escrowHeldBalance: 0.0,
      isKycVerified: true,
      isActive: true,
    },
  });

  // 2. Seed Reference Financial Config & Active V1 Legal Contract Template
  await prisma.platformFinancialConfig.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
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
      updatedById: adminUser.id,
    },
  });

  const v1Clauses = [
    {
      clauseNumber: 'البند الأول',
      titleAr: 'نطاق العقد والإقامة المؤقتة',
      bodyAr:
        'يلتزم المؤجر بتمكين المستأجر من الانتفاع بالوحدة المحددة لمدة الإقامة المتفق عليها وفقاً لأحكام القانون رقم ٤ لسنة ١٩٩٦.',
      isMandatory: true,
    },
    {
      clauseNumber: 'البند الثاني',
      titleAr: 'حماية الخصوصية وحظر الكاميرات الداخلية',
      bodyAr:
        'يقر المالك بخلو الوحدة من أي كاميرات مراقبة داخلية، ويُعد الإخلال بذلك مخالفة جسيمة تستوجب الفسخ الفوري.',
      isMandatory: true,
    },
    {
      clauseNumber: 'البند الثالث',
      titleAr: 'الضمان المالي وإخلاء الطرف',
      bodyAr:
        'يُحتجز مبلغ التأمين في حساب الضمان (Escrow) ويُرد للمستأجر فور إتمام مصافحة المغادرة وعدم وجود تلفيات.',
      isMandatory: true,
    },
  ];

  const contractV1 = await prisma.contractTemplate.upsert({
    where: { versionNumber: 1 },
    update: {},
    create: {
      versionNumber: 1,
      title: 'عقد الإيجار الإلكتروني الموحد — الإصدار الأول (قانون ٤ لسنة ١٩٩٦)',
      lawReferenceAr:
        'قانون رقم ٤ لسنة ١٩٩٦ وقانون التوقيع الإلكتروني رقم ١٥ لسنة ٢٠٠٤',
      preambleAr:
        'يخضع هذا العقد لأحكام القانون المدني المصري رقم ٤ لسنة ١٩٩٦ ويُعد ترخيصاً بالإقامة المؤقتة المرنة عبر منصة رحال.',
      content: v1Clauses,
      effectiveFrom: new Date('2025-01-01T00:00:00.000Z'),
      effectiveTo: null,
      status: ContractTemplateStatus.ACTIVE,
      createdByAdminId: adminUser.id,
      publishedAt: new Date('2025-01-01T00:00:00.000Z'),
    },
  });

  // 3. Seed Demo Properties, Images, and 30-Day Availability Calendar
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  let firstPropertyId: string | null = null;

  for (let i = 0; i < DEMO_SAFE_ZONES.length; i++) {
    const zone = DEMO_SAFE_ZONES[i];
    const propertyUuid = `10000000-0000-4000-8000-0000000001${String(i + 1).padStart(2, '0')}`;
    if (i === 0) firstPropertyId = propertyUuid;

    const assignedHostId =
      zone.governorate === 'Alexandria' ? alexHostUser.id : cairoHostUser.id;
    const encryptedAddress = encryptAddress(
      zone.sampleProperty.exactAddress,
      encryptionKey,
    );
    const { approxLat, approxLng } = shiftCoordinates(
      zone.latitude,
      zone.longitude,
      zone.sampleProperty.latOffsetMeters,
      zone.sampleProperty.lngOffsetMeters,
    );

    const targetAudience =
      zone.sampleProperty.allowedGender === AllowedGender.female_only
        ? TargetAudience.FEMALES_ONLY
        : zone.sampleProperty.allowedGender === AllowedGender.male_only
          ? TargetAudience.MALES_ONLY
          : zone.sampleProperty.allowedGender === AllowedGender.families_only
            ? TargetAudience.FAMILIES_ONLY
            : TargetAudience.ALL;

    const rentalMode =
      i === 1
        ? RentalMode.MULTI_ROOM
        : zone.sampleProperty.unitType === UnitType.private_room
          ? RentalMode.SINGLE_ROOM
          : RentalMode.WHOLE_APARTMENT;

    const totalRooms = rentalMode === RentalMode.MULTI_ROOM ? 3 : 1;
    const customRules = [
      'ممنوع التدخين تماماً داخل الوحدة',
      'لا يوجد دخول بعد الساعة 12 منتصف الليل',
      'ممنوع اصطحاب الحيوانات الأليفة',
    ];

    const property = await prisma.property.upsert({
      where: { id: propertyUuid },
      update: {},
      create: {
        id: propertyUuid,
        hostId: assignedHostId,
        title: zone.sampleProperty.title,
        description: zone.sampleProperty.description,
        unitType: zone.sampleProperty.unitType,
        governorate: zone.governorate,
        city: zone.nameAr,
        safeZoneName: zone.nameAr,
        exactLat: zone.latitude,
        exactLng: zone.longitude,
        obfuscatedLat: approxLat,
        obfuscatedLng: approxLng,
        encryptedAddress,
        floorNumber: zone.sampleProperty.floorNumber,
        hasElevator: zone.sampleProperty.hasElevator,
        maxOccupants: zone.sampleProperty.maxOccupants,
        allowedGender: zone.sampleProperty.allowedGender,
        rentalMode,
        totalRooms,
        availableRooms: totalRooms,
        roomDetailsJson:
          rentalMode === RentalMode.MULTI_ROOM
            ? [
                { labelAr: 'غرفة ١ (سرير مزدوج)', bedsCount: 1 },
                { labelAr: 'غرفة ٢ (سريرين منفصلين)', bedsCount: 2 },
                { labelAr: 'غرفة ٣ (سرير فردي هادئ)', bedsCount: 1 },
              ]
            : [],
        targetAudience,
        customOwnerRules: customRules,
        hasHallCamera: true,
        antiSurveillancePledge: true,
        amenities: ['wifi', 'air_conditioning', 'clean_bedding', 'hot_water', 'elevator'],
        houseRules: customRules,
        nightlyPrice: zone.sampleProperty.basePricePerNight,
        securityDeposit: zone.sampleProperty.securityDepositAmount,
        isCsrSupported: zone.sampleProperty.isCsrSupported,
        isActive: true,
        isApproved: true,
        moderationStatus: 'APPROVED',
      },
    });

    const existingImages = await prisma.propertyImage.count({
      where: { propertyId: property.id },
    });
    if (existingImages === 0) {
      await prisma.propertyImage.createMany({
        data: Array.from({ length: 4 }, (_, k) => ({
          propertyId: property.id,
          imageUrl: DEMO_PROPERTY_IMAGES[(i + k) % DEMO_PROPERTY_IMAGES.length],
          sortOrder: k,
        })),
      });
    }

    const availabilityRows = Array.from({ length: 30 }, (_, dayOffset) => {
      const date = new Date(today);
      date.setUTCDate(today.getUTCDate() + dayOffset);
      return {
        propertyId: property.id,
        date,
        status: PropertyAvailabilityStatus.AVAILABLE,
      };
    });
    await prisma.propertyAvailability.createMany({
      data: availabilityRows,
      skipDuplicates: true,
    });
  }

  // 4. Seed Sample Confirmed Booking, Digital Contract & Ledger Entries
  if (firstPropertyId) {
    const checkInDate = new Date(today);
    checkInDate.setUTCDate(today.getUTCDate() + 10);
    const checkOutDate = new Date(today);
    checkOutDate.setUTCDate(today.getUTCDate() + 12);

    const checkInOtp = String(crypto.randomInt(100000, 999999));
    const checkOutOtp = String(crypto.randomInt(100000, 999999));

    const sampleBooking = await prisma.booking.upsert({
      where: { id: '20000000-0000-4000-8000-000000000201' },
      update: {},
      create: {
        id: '20000000-0000-4000-8000-000000000201',
        propertyId: firstPropertyId,
        guestId: guestUser.id,
        checkInDate,
        checkOutDate,
        nightsCount: 2,
        companionsCount: 1,
        guestPurpose: 'إقامة تجريبية بالقرب من المعهد القومي للأورام',
        roomsBooked: 1,
        acceptedLegalLiability: true,
        liabilityAcceptedAt: new Date(),
        occupantRelation: 'لنفسي',
        contractVersionId: contractV1.id,
        legalTermsSnapshot: {
          versionId: contractV1.id,
          versionNumber: 1,
          title: contractV1.title,
          clauses: v1Clauses,
        },
        ownerRulesSnapshot: ['ممنوع التدخين تماماً داخل الوحدة'],
        nightlyPriceSnapshot: 220.0,
        securityDepositSnapshot: 200.0,
        houseRulesSnapshot: ['ممنوع التدخين تماماً داخل الوحدة'],
        grossRent: 440.0,
        platformFee: 35.2,
        netHostRent: 404.8,
        securityDeposit: 200.0,
        checkInOtp,
        checkInQrToken: `RAHAL-CHECKIN-${crypto.randomBytes(12).toString('hex')}`,
        checkOutOtp,
        checkOutQrToken: `RAHAL-CHECKOUT-${crypto.randomBytes(12).toString('hex')}`,
        status: BookingStatus.CONFIRMED,
        rentEscrowStatus: RentEscrowStatus.CAPTURED_IN_ESCROW,
        depositHoldStatus: DepositHoldStatus.AUTHORIZED_HOLD,
        paymentMethod: 'CARD',
      },
    });

    const contractLegalText =
      'عقد إيجار محدد المدة خاضع لأحكام القانون المدني المصري رقم 4 لسنة 1996 بين المُضيف والضيف عبر منصة رحال.';
    await prisma.digitalContract.upsert({
      where: { bookingId: sampleBooking.id },
      update: {},
      create: {
        bookingId: sampleBooking.id,
        contractVersionId: contractV1.id,
        contractHashSha256: crypto
          .createHash('sha256')
          .update(`${sampleBooking.id}:${contractLegalText}`)
          .digest('hex'),
        legalTextAr: contractLegalText,
        contractPdfUrl: `/api/v1/contracts/${sampleBooking.id}/download`,
        guestSignatureHash: crypto
          .createHash('sha256')
          .update(`GUEST:${guestUser.id}`)
          .digest('hex'),
        hostSignatureHash: crypto
          .createHash('sha256')
          .update(`HOST:${cairoHostUser.id}`)
          .digest('hex'),
        guestIpAddress: '127.0.0.1',
        legalTermsSnapshot: {
          versionId: contractV1.id,
          versionNumber: 1,
          title: contractV1.title,
          clauses: v1Clauses,
        },
        ownerRulesSnapshot: ['ممنوع التدخين تماماً داخل الوحدة'],
        bookingStartDate: checkInDate,
        bookingEndDate: checkOutDate,
        termsJsonSnapshot: {
          law: 'Law No. 4 of 1996',
          contractVersionId: contractV1.id,
          contractVersionNumber: 1,
          grossRent: 440,
          securityDeposit: 200,
        },
      },
    });

    const existingLedger = await prisma.ledgerEntry.count({
      where: { bookingId: sampleBooking.id },
    });
    if (existingLedger === 0) {
      await prisma.ledgerEntry.createMany({
        data: [
          {
            bookingId: sampleBooking.id,
            userId: guestUser.id,
            type: LedgerEntryType.ESCROW_CAPTURE,
            direction: LedgerDirection.DEBIT,
            amountEgp: 640.0,
            balanceAfterEgp: 2500.0,
            descriptionAr: 'تجميد قيمة الإيجار ومبلغ التأمين في حساب الضمان',
          },
          {
            bookingId: sampleBooking.id,
            userId: cairoHostUser.id,
            type: LedgerEntryType.PREAUTH_HOLD,
            direction: LedgerDirection.CREDIT,
            amountEgp: 404.8,
            balanceAfterEgp: 8400.0,
            descriptionAr: 'حجز صافي الإيجار في الضمان لحين تسجيل الدخول',
          },
        ],
      });
    }
  }

  // 5. Seed Sample Payout Request & Promo Coupons
  await prisma.payoutRequest.upsert({
    where: { id: '30000000-0000-4000-8000-000000000301' },
    update: {},
    create: {
      id: '30000000-0000-4000-8000-000000000301',
      hostId: cairoHostUser.id,
      amountEgp: 1500.0,
      method: PayoutMethod.INSTAPAY,
      accountIdentifier: 'host.cairo@instapay',
      status: PayoutStatus.PENDING,
    },
  });

  await prisma.promoCoupon.upsert({
    where: { code: 'RAHAL50' },
    update: {},
    create: {
      code: 'RAHAL50',
      descriptionAr: 'خصم 50% من عمولة المنصة للمستخدمين الجدد',
      discountType: 'PERCENTAGE',
      discountValue: 50.0,
      maxUses: 1000,
      usedCount: 0,
      validFrom: new Date(),
      validUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
      isActive: true,
      createdById: adminUser.id,
    },
  });

  console.log('✅ Local demo dataset seeded successfully:');
  console.log('   - Guest : guest.demo@example.com (password from DEMO_USER_PASSWORD)');
  console.log('   - Host  : host.cairo@example.com (password from DEMO_USER_PASSWORD)');
  console.log('   - Host 2: host.alex@example.com  (password from DEMO_USER_PASSWORD)');
  console.log('   - Admin : admin.demo@example.com (password from DEMO_ADMIN_PASSWORD)');
}

main()
  .catch((error) => {
    console.error('❌ Demo seeding failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
