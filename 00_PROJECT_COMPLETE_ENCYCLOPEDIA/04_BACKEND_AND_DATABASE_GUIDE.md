# 🖥️ الدليل الشامل للـ Backend وقاعدة البيانات (`46 TS • 20 Models • 21 Enums`)

> **🖼️ المخططات المرجعية:** `diagrams/02_database_erd.png` • `diagrams/03_backend_architecture.png`

---

## 🔄 1. مسار الطلب في NestJS (`backend/src/main.ts` & `common/`)

`HTTP Request` ➔ **Middlewares** (`disable x-powered-by`, `Helmet`, `compression`, `json 10MB`, `CORS`, حظر `/uploads/evidence` بـ `403`, Route Aliases) ➔ **`ValidationPipe`** (`whitelist: true`, `forbidNonWhitelisted: true`) ➔ **5 Guards** (`JwtAuth`, `OptionalJwt`, `VerifiedUser`, `Roles`, `AdminRole O(1)`) ➔ **Controller** ➔ **Service / UseCase** ➔ **Prisma Repository (`$transaction`)** ➔ **`GlobalExceptionFilter`** (غلاف خطأ موحد ثنائي اللغة + ترجمة أكواد Prisma `P2002/P2025/P2034`).

### خريطة الـ 46 ملف TypeScript في `backend/`:
- **الجذر والبنية التحتية (`3`):** `src/main.ts` • `src/app.module.ts` (`HealthController` + 15 Feature Modules) • `src/infrastructure/prisma/prisma.module.ts`.
- **النواة المشتركة `src/common/` (`13`):**
  - `config/env.validation.ts` (Fail-Fast + Zero-Trust Production) • `constants/platform.constants.ts` (4 رتب، 8 صلاحيات، `FinancialPolicy`)
  - `crypto/crypto.module.ts` (`AES-256-GCM`, `HMAC-SHA256`, `SHA-256`) • `pdf/arabic-pdf-renderer.ts` (تشكيل وربط العربية RTL بـ `PDFKit`)
  - `guards/auth.guards.ts` (5 حراس) • `decorators/auth.decorators.ts` • `exceptions/app-domain.exception.ts`
  - `security/token-revocation.service.ts` + `.spec.ts` (إبطال JWT بالذاكرة `Map SHA-256` بلا Redis)
  - `storage/storage.module.ts` (`DiskStorageService` + فحص Magic Bytes ومنع SVG) • `utils/common.utils.ts` (البحث العربي + Regex Firewall للشات)
  - `swagger/swagger.setup.ts` + `swagger-endpoints.registry.ts` (توثيق الـ 122 Endpoint).
- **الوحدات الستة المتوازنة `src/modules/` (`26` ملفاً = `module/controller/service/repository` لكل عضو + اختباران):**
  1. **`member_1_auth_kyc_notifications`** (+ `auth-password-security.spec.ts`): `Auth/Kyc/Notifications` (23 API — `scrypt`, Google x509, KYC 14-digit).
  2. **`member_2_properties_discovery`**: `Properties/Meta` (16 API — بحث عربي، تشفير العنوان، إزاحة 500م، رفع صور/فيديو، تقويم، تعليقات).
  3. **`member_3_bookings_engine`**: `Bookings` (11 API — قفل 30 دقيقة، كوبونات، `$transaction`، إلغاء ذري 6 سيناريوهات، ومجدول **`BookingLifecycleSchedulerService`** بـ `setInterval`).
  4. **`member_4_host_contracts_handover`**: `Inquiries/Contracts/Handover/AdminContractsModeration` (18 API — Regex Firewall، عقود PDF وإصداراتها، مصافحة QR/OTP، نافذة فحص 120د، ومراجعة العقارات).
  5. **`member_5_wallet_disputes_verify`**: `Payments/Disputes/Verification/AdminTreasury` (31 API — المحفظة و `LedgerEntry`، الشحن/السحب، النزاعات وتقرير الشرطة PDF، التحكيم، والتحقق `SHA-256`).
  6. **`member_6_admin_governance`** (+ `staff-promotion.spec.ts`): `Admin` (22 API — KPIs، Lookup، ملف 360°، طاقم RBAC، الإعدادات، الكوبونات، الإشعارات، و `AuditLog`).
- **البذر والسكربتات (`4`):** `prisma/seed.ts` (آمن للإنتاج)، `prisma/seed.demo.ts` (معزول وينتحر في الإنتاج)، `scripts/generate-api-docs.ts`، `scripts/verify-api-docs.ts`.

---

## 🗄️ 2. قاعدة البيانات PostgreSQL (`backend/prisma/schema.prisma` — 20 Models & 21 Enums)

```mermaid
erDiagram
    User ||--o| KycVerification : "1:1"
    User ||--o{ Property : "hosts"
    User ||--o{ Booking : "books"
    User ||--o{ LedgerEntry : "double-entry"
    User ||--o{ PayoutRequest : "payouts"
    User ||--o{ WalletDepositRequest : "deposits"
    Property ||--o{ PropertyImage : "photos"
    Property ||--o{ PropertyAvailability : "UNIQUE(prop,date)"
    Property ||--o{ Booking : "bookings"
    Property ||--o{ BookingInquiry : "sanitized chat"
    Property ||--o{ PropertyComment : "comments"
    Booking ||--o| DigitalContract : "Law 4/1996 SHA-256"
    Booking ||--o| Dispute : "forensic evidence"
    Booking ||--o| DepositClaim : "damage claim"
    Booking ||--o| CsrContribution : "CSR voucher"
    ContractTemplate ||--o{ DigitalContract : "versioning"
```

### ملخص الجداول الـ 20 مقسّمة وظيفياً:
1. **الهوية (2):** `User` (أرصدة `Decimal(12,2)`، `trustScore`، `adminRoleTier/Permissions`، `passwordHash`) • `KycVerification` (`nationalIdHash @unique` بـ `HMAC-SHA256`، `nationalIdMasked`).
2. **العقارات (4):** `Property` (`encryptedAddress` AES-256-GCM، `obfuscatedLat/Lng`، `rentalMode`، `targetAudience`، `antiSurveillancePledge`) • `PropertyImage` • `PropertyAvailability` (`@@unique([propertyId, date])` + `lockedUntil`) • `PropertyComment`.
3. **الحجوزات والعقود والتواصل (4):** `Booking` (8 حالات + لقطات ثابتة `nightlyPriceSnapshot` / `legalTermsSnapshot` / `financialSnapshotJson` + QR/OTP) • `DigitalContract` (`contractHashSha256`) • `ContractTemplate` (نسخ عقود غير رجعية V1/V2) • `BookingInquiry`.
4. **المالية والنزاعات والـ CSR (6):** `LedgerEntry` (`DEBIT`/`CREDIT` غير قابل للحذف) • `WalletDepositRequest` (بصورة إيصال) • `PayoutRequest` • `DepositClaim` • `Dispute` (`evidenceFileHashes`, `evidenceBundleHash`, محضر الشرطة) • `CsrContribution`.
5. **الحوكمة (4):** `PlatformFinancialConfig` (`default`: عمولة 8%، CSR 35%، قفل 30د، فحص 120د) • `PromoCoupon` (`RAHAL50`) • `Notification` • `AuditLog`.

### الـ 21 Enum والـ 6 Migrations وضمانات التزامن:
- **أهم الـ Enums (21 إجمالاً):** `UserRole` (`GUEST/HOST/SUPER_ADMIN`), `BookingStatus` (8 حالات: `AWAITING_HOST_APPROVAL ➔ CONFIRMED ➔ CHECKED_IN ➔ CHECKOUT_PENDING_INSPECTION ➔ COMPLETED` + `CANCELLED/DISPUTED/EXPIRED`), `RentEscrowStatus` (5), `DepositHoldStatus` (5), `LedgerEntryType` (16 نوعاً), `RentalMode` (3), `TargetAudience` (4), `DisputeResolutionType` (3), `PayoutMethod` (6), `ContractTemplateStatus` (4).
- **الترحيلات الـ 6 (`prisma/migrations/`):** `init_baseline` ➔ `flexible_rental_contracts_audience` ➔ `stage1_indexes_and_constraints` (45+ فهرساً) ➔ `handover_remediation_escrow_alerts` ➔ `wallet_deposit_requests` ➔ `deposit_receipt_url`.
- **منع الحجز المزدوج وضمان المال:** القيد الفريد `@@unique([propertyId, date])` + `prisma.$transaction` + `Decimal(12, 2)` + `onDelete: Restrict` على السجلات المالية والتعاقدية.
