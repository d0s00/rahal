# Rahal (رحال) — Complete API Documentation & Backend Handover Guide (Swagger + Postman)

> **الدليل الشامل لمطوّري الباك إند والشركات المستلمة للمشروع**  
> يغطي هذا الدليل جميع نقاط النهاية (**122 REST Endpoint**) عبر **12 مجموعة وظيفية** مع توثيق متطابق 100% في **Swagger (OpenAPI 3.0)** و**Postman (Collection v2.1 + Environments + E2E Test Scripts)**.

---

## 1. خريطة ملفات التوثيق (Documentation Artifacts)

| الملف / الرابط | الوصف والاستخدام |
|---|---|
| **`http://localhost:3000/api/v1/docs`** | واجهة **Swagger UI** التفاعلية (بحث فوري، أمثلة جاهزة لكل Endpoint، حفظ التوكن تلقائياً) |
| **`http://localhost:3000/api/v1/docs-json`** | رابط تنزيل مباشر لمواصفات **OpenAPI 3.0 JSON** الحية من الخادم |
| **`http://localhost:3000/api/v1/docs-yaml`** | رابط تنزيل مباشر لمواصفات **OpenAPI 3.0 YAML** الحية من الخادم |
| [`docs/api/openapi.json`](./openapi.json) | نسخة ثابتة من مواصفات **OpenAPI 3.0.0 JSON** (للرفع على SwaggerHub / Redoc / CI / توليد SDKs) |
| [`docs/api/openapi.yaml`](./openapi.yaml) | نسخة ثابتة من مواصفات **OpenAPI 3.0.0 YAML** (سهلة المراجعة في Git PRs) |
| [`docs/api/API_ENDPOINTS_CATALOG.md`](./API_ENDPOINTS_CATALOG.md) | فهرس Markdown شامل وقابل للبحث لكل الـ **122 Endpoint** (للقراءة الفورية في GitHub أو VS Code بدون تشغيل سيرفر) |
| [`docs/api/index.html`](./index.html) | بوابة **Swagger UI** تفاعلية مستقلة تعمل مباشرة من المتصفح (Online عبر Swagger UI + وضع Offline مدمج للبحث) |
| [`docs/api/postman/Rahal_API.postman_collection.json`](./postman/Rahal_API.postman_collection.json) | مجموعة **Postman v2.1** الكاملة (**122 Endpoint** + **20 اختبار E2E وأمان تلقائي** + سكربتات حفظ التوكنات والمعرفات تلقائياً) |
| [`docs/api/postman/Rahal_Local.postman_environment.json`](./postman/Rahal_Local.postman_environment.json) | بيئة **Postman** للتشغيل المحلي (`http://localhost:3000`) |
| [`docs/api/postman/Rahal_Production_Template.postman_environment.json`](./postman/Rahal_Production_Template.postman_environment.json) | قالب بيئة **Postman** للسيرفرات المرحلية أو الإنتاجية (بدون أي أسرار) |
| [`backend/src/common/swagger/swagger.setup.ts`](../../backend/src/common/swagger/swagger.setup.ts) | إعدادات Swagger وتطبيع المخطط وبناء الوثيقة (`buildRahalSwaggerDocument`) |
| [`backend/src/common/swagger/swagger-endpoints.registry.ts`](../../backend/src/common/swagger/swagger-endpoints.registry.ts) | السجل الكامل لشرح وأمثلة جميع الـ **122 Endpoint** |
| [`backend/scripts/generate-api-docs.ts`](../../backend/scripts/generate-api-docs.ts) | سكربت إعادة توليد OpenAPI JSON/YAML، الفهرس، البوابة التفاعلية، وحزمة Postman تلقائياً بأمر واحد |
| [`backend/scripts/verify-api-docs.ts`](../../backend/scripts/verify-api-docs.ts) | أداة التحقق الآلي من تطابق التوثيق + مشغّل اختبارات Postman E2E الحية بدون أدوات خارجية |

---

## 2. التشغيل السريع عبر Swagger UI (3 خطوات)

1. شغّل الخادم الخلفي:
   ```bash
   cd backend
   npm run start:dev
   ```
2. افتح المتصفح على:
   - **Swagger UI:** `http://localhost:3000/api/v1/docs`
3. سجّل الدخول وفعّل التوكن:
   - افتح **`02. Auth & Profile`** ➔ نفّذ **`POST /api/v1/auth/login`** (بالبريد/الهاتف وكلمة المرور) أو في بيئة التطوير **`POST /api/v1/auth/switch-profile`** بـ `{ "role": "GUEST" }` (أو `"HOST"` أو `"SUPER_ADMIN"`).
   - انسخ قيمة `accessToken` من الاستجابة.
   - اضغط زر **Authorize** أعلى الصفحة والصق التوكن داخل **`firebase-jwt`** (لا تكتب كلمة `Bearer` — تُضاف تلقائياً) ثم اضغط **Authorize**.
   - الآن جميع المسارات المحمية بالقفل 🔒 جاهزة للتنفيذ الفوري عبر **Try it out**.

> **ملاحظة:** السيرفر يفعّل `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`؛ جميع الأمثلة داخل Swagger وPostman مطابقة 100% لخصائص الـ DTOs لتجنّب أخطاء `400`.

---

## 3. التشغيل السريع والاختبار الآلي عبر Postman

### أ. استيراد الملفات (Import)
1. افتح **Postman Desktop** أو **Postman Web**.
2. اضغط **Import** واسحب الملفات التالية من مجلد `docs/api/postman/`:
   - `Rahal_API.postman_collection.json`
   - `Rahal_Local.postman_environment.json`
   - *(اختياري للنشر)* `Rahal_Production_Template.postman_environment.json`
3. من القائمة العلوية يميناً اختر البيئة: **`Rahal — Local Development (localhost:3000)`**.

### ب. كيف تعمل السكربتات التلقائية داخل Postman (Zero Manual Copy-Paste)
- **Pre-request Script (على مستوى المجموعة):**
  - يولّد تلقائياً `{{idempotencyKey}}` فريد لكل طلب كتابة (`POST/PUT/PATCH`).
  - يحسب تلقائياً تواريخ مستقبلية صالحة `{{checkInDate}}` (+15 يوماً) و `{{checkOutDate}}` (+17 يوماً) لتجنّب أخطاء التواريخ المنتهية.
- **Test Scripts (التقاط المتغيرات تلقائياً — Auto-Chaining):**
  - عند استدعاء أي مسار دخول (`/auth/login`, `/auth/register`, `/auth/switch-profile`) يتم حفظ التوكن تلقائياً في `accessToken` وكذلك في `guestToken` أو `hostToken` أو `adminToken` حسب دور الحساب!
  - كل مسار محمي مضبوط مسبقاً ليستخدم التوكن المناسب لدوره (`{{guestToken}}` للضيف، `{{hostToken}}` للمضيف، `{{adminToken}}` للإدارة، `noauth` للمسارات العامة).
  - يتم حفظ المعرّفات تلقائياً عند إنشائها أو استعراضها: `propertyId`, `bookingId`, `checkInOtp`, `checkOutOtp`, `checkInQrToken`, `checkOutQrToken`, `contractHashSha256`, `disputeId`, `policeReportRef`, `evidenceFilename`, `evidenceSha256`, `payoutId`, `depositId`, `couponId`, `contractVersionId`.

### ج. تشغيل سيناريو E2E واختبارات الأمان بضغطة واحدة
- **في Postman:** اضغط كليك يمين على مجلد **`00. Quickstart & E2E Workflows`** ➔ **Run folder** ➔ **Run** (**20 اختباراً متسلسلاً**).
- **أو من الطرفية مباشرة بدون تثبيت أي أدوات إضافية (Built-in Runner):**
  ```bash
  # 1) فحص تطابق ملفات Swagger/OpenAPI وPostman والفهرس (0 أخطاء / 0 نواقص)
  npm run docs:verify

  # 2) تشغيل جميع اختبارات Postman E2E والأمان الـ 20 حياً ضد السيرفر المحلي
  npm run test:api-e2e
  ```
- **أو عبر Newman CLI (في pipelines الـ CI/CD):**
  ```bash
  npx newman run docs/api/postman/Rahal_API.postman_collection.json \
    -e docs/api/postman/Rahal_Local.postman_environment.json \
    --folder "00. Quickstart & E2E Workflows (سيناريوهات التشغيل الشاملة)"
  ```

---

## 4. معمارية الباك إند وخريطة الوحدات (Backend Architecture Map)

يعتمد الخادم على **NestJS + Prisma ORM + PostgreSQL** بنمط **Layered Modular Monolith**:
`HTTP Request` ➔ `Global Pipes & Guards` ➔ `Controller` ➔ `Service (Use Cases)` ➔ `Repository` ➔ `PrismaService (PostgreSQL)` ➔ `GlobalExceptionFilter`.

| مجلد الوحدة في `backend/src/modules/` | المسؤولية والملفات | مجموعات API المرتبطة |
|---|---|---|
| `member_1_auth_kyc_notifications` | المصادقة (`JWT HS256` + `Firebase Google OAuth` + `TokenRevocation`), الملف الشخصي، التوثيق الحي للرقم القومي `KYC`، والإشعارات | `02. Auth & Profile` (13) • `03. Live KYC` (6) • `11. Notifications` (4) |
| `member_2_properties_discovery` | البحث العربي الموحّد، خريطة الخصوصية **500م**، رفع الصور/الفيديو (Magic Bytes)، تقويم الإتاحة، والبيانات الوصفية (`Meta`) | `01. Health & Meta` (4) • `04. Properties` (13) |
| `member_3_bookings_engine` | محرك الحجوزات الذري، كوبونات الخصم، القفل المؤقت **30 دقيقة**، موافقة/رفض المضيف، التمديد، ومحرك الإلغاء الذري | `06. Bookings & Escrow` (الجزء الأساسي) |
| `member_4_host_contracts_handover` | استفسارات ما قبل الحجز (Regex Firewall)، العقود الرقمية **PDF** (قانون 4 لسنة 1996)، مصافحة الوصول والمغادرة `QR/OTP`، وإشراف العقارات والعقود | `05. Inquiries` (3) • `06. Bookings & Escrow` (المصافحة) • `08. Contracts` (4) • `12. Admin Center` (العقود/العقارات) |
| `member_5_wallet_disputes_verify` | المحفظة ودفتر الأستاذ المزدوج `LedgerEntry`، الإيداع والسحب، النزاعات، الأدلة المحمية بـ `SHA-256`، حقائب محاضر الشرطة `PDF`، ومركز التحقق التشفيري | `07. Payments & Wallet` (7) • `09. Disputes & Evidence` (10) • `10. Verification` (2) • `12. Admin Center` (الخزينة/النزاعات) |
| `member_6_admin_governance` | لوحة المؤشرات `KPIs`، حوكمة المستخدمين (360° Dossier)، الطاقم الإداري `RBAC`، الإعدادات المالية، الكوبونات، وبث الإشعارات | `12. Admin Center` (41 إجمالي) |

**إجمالي نقاط النهاية الموثقة:** `122 Endpoint` across `12 Tag Groups`.

---

## 5. نموذج الأمان والمصادقة والصلاحيات (Security & RBAC Matrix)

### أ. حراس المسارات (NestJS Guards — `backend/src/common/guards/auth.guards.ts`)
1. **`JwtAuthGuard`**: يتحقق من `Authorization: Bearer <JWT>` (خوارزمية **HS256** فقط)، ويرفض توكنات الـ onboarding/QR، ويفحص قائمة الإبطال (`TokenRevocationService` بعد `/auth/logout`)، ويتأكد أن الحساب نشط في PostgreSQL.
2. **`OptionalJwtAuthGuard`**: يقرأ التوكن إن وُجد دون رفض الزوار (مستخدم في تصفح وتفاصيل العقارات).
3. **`VerifiedUserGuard`**: يشترط `isKycVerified === true` (توثيق الرقم القومي المصري) قبل إنشاء حجز أو إضافة عقار أو طلب سحب أرباح.
4. **`RolesGuard` + `AdminRoleGuard`**: يحمي كل مسارات `/api/v1/admin/*` ويطبق مصفوفة الصلاحيات التفصيلية من قاعدة البيانات فقط (**Zero-Trust**).

### ب. مصفوفة الرتب الإدارية الـ 4 والصلاحيات الـ 8 (`platform.constants.ts`)

| الرتبة الإدارية (`adminRoleTier`) | الصلاحيات الافتراضية (`adminPermissions`) |
|---|---|
| **`super_admin`** | جميع الصلاحيات الثمانية (`manage_users`, `manage_properties`, `manage_disputes`, `manage_finances`, `manage_financial_config`, `manage_notifications`, `view_audit_logs`, `manage_staff`) |
| **`finance_admin`** | `manage_finances`, `manage_financial_config`, `view_audit_logs` |
| **`trust_safety_admin`** | `manage_users`, `manage_properties`, `manage_disputes`, `view_audit_logs` |
| **`ops_moderator`** | `manage_properties`, `manage_notifications` |

### ج. الضمانات الأمنية الجوهرية
- **تشفير العناوين:** `AES-256-GCM` (`ENCRYPTION_MASTER_KEY`) — لا يُفك التشفير إلا بعد تأكيد الحجز (`CONFIRMED`).
- **خصوصية الخريطة:** تشويش إحداثيات GPS في دائرة **500 متر** (`obfuscatedLat/obfuscatedLng`).
- **كلمات المرور:** `scrypt` بملح عشوائي 16 بايت فريد لكل مستخدم + مقارنة `timingSafeEqual`.
- **الرقم القومي المصري:** يُخزّن كبصمة `HMAC-SHA256` مقنّعة (`2990515******45`) دون حفظ النص الصريح.
- **حماية الملفات المرفوعة:** فحص **Magic Bytes** ومنع `SVG`؛ أدلة النزاعات ووثائق KYC معزولة داخل `private_storage/` ومحمية بترويسة `Bearer` (والمسار العام `/uploads/evidence` محظور بـ `403`).

---

## 6. دورة الحجز والضمان المالي (Core Escrow Lifecycle)

```text
[1] GET /properties  (بحث + إحداثيات مشوشة 500م)
         │
         ▼
[2] POST /bookings/validate-coupon  (حساب العمولة والخصم — المضيف يأخذ 100% من الإيجار)
         │
         ▼
[3] POST /bookings/request  (قفل 30 دقيقة + خصم/حجز الإيجار والتأمين في Escrow + لقطة العقد)
         │
    ┌────┴──────────────────────┐
    ▼                           ▼
POST /bookings/{id}/approve   POST /bookings/{id}/reject
(CONFIRMED + OTP/QR + عنوان)  (REJECTED + استرداد 100%)
    │
    ▼
[4] POST /bookings/{id}/check-in-handshake  (مسح OTP/QR عند الباب ➔ CHECKED_IN ➔ استحقاق الإيجار للمضيف)
    │
    ├─────────────────────────────────────┐
    ▼                                     ▼
[5A] POST /bookings/{id}/check-out-handshake   [5B] POST /bookings/{id}/damage-claim
     (COMPLETED + رد التأمين 100% للضيف)            أو POST /disputes/report
                                                    (تجميد التأمين + بصمة SHA-256 + تحكيم إداري)
```

---

## 7. بنية الخطأ الموحدة وأكواد HTTP (`GlobalExceptionFilter`)

جميع الأخطاء في المنصة (سواء أخطاء نطاق العمل `AppDomainException` أو أخطاء `class-validator` أو `Prisma`) ترجع بنفس البنية الثنائية اللغة:

```json
{
  "statusCode": 402,
  "errorCode": "INSUFFICIENT_WALLET_BALANCE",
  "messageAr": "رصيد المحفظة المتاح غير كافٍ لتغطية إجمالي الإيجار ومبلغ التأمين.",
  "messageEn": "Insufficient wallet balance for escrow hold",
  "moduleName": "bookings",
  "useCaseName": "RequestBookingUseCase",
  "timestamp": "2026-12-09T10:00:00.000Z",
  "path": "/api/v1/bookings/request"
}
```

| HTTP Status | الدلالة القياسية في رحال |
|---|---|
| `200` / `201` | نجاح القراءة / نجاح الإنشاء |
| `400` | خطأ تحقق في المدخلات (`VALIDATION_FAILED`) أو حظر تسريب هاتف (`INQUIRY_CONTACT_LEAK_BLOCKED`) أو فشل Magic Bytes |
| `401` | غياب أو انتهاء أو إبطال رمز `Bearer JWT` (`MISSING_JWT_BEARER_TOKEN` / `INVALID_OR_EXPIRED_JWT_TOKEN`) |
| `402` | رصيد المحفظة غير كافٍ لإتمام حجز الضمان (`INSUFFICIENT_WALLET_BALANCE`) |
| `403` | نقص الصلاحية (`ROLE_ACCESS_DENIED`, `ADMIN_TIER_FORBIDDEN_*`, `KYC_VERIFICATION_REQUIRED`, `PRIVATE_EVIDENCE_FORBIDDEN`) |
| `404` | السجل غير موجود (`RESOURCE_NOT_FOUND` / Prisma `P2025`) |
| `409` | تعارض حالة أو قيد فريد أو تواريخ محجوزة (`UNIQUE_CONSTRAINT_VIOLATION` / `TRANSACTION_CONCURRENCY_CONFLICT`) |

---

## 8. كيف تحافظ على التوثيق محدثاً عند تعديل الكود (Developer Maintenance Workflow)

عند إضافة أي Endpoint جديد أو تعديل أي DTO مستقبلاً:
1. أضف `@ApiOperation` و `@ApiProperty` / `@ApiPropertyOptional` و `@ApiQuery` على الـ Controller/DTO.
2. أضف وصف المسار وأمثلته في [`backend/src/common/swagger/swagger-endpoints.registry.ts`](../../backend/src/common/swagger/swagger-endpoints.registry.ts).
3. نفّذ أمر التوليد الموحد:
   ```bash
   cd backend
   npm run docs:generate
   ```
   سيعيد السكربت تلقائياً توليد `openapi.json` و `openapi.yaml` وحزمة **Postman** كاملة ويبلّغك فوراً إن كان هناك أي Endpoint غير موثق (`Undocumented Operations: 0`).
