# 🛡️ الأمان، الأداء، الاختبارات الحية، ورحلات المستخدم (`Security, Tests & Journeys`)

> **🖼️ المخططات المرجعية:** `diagrams/infographic_04_security_layers_shield.jpg` • `diagrams/infographic_03_booking_escrow_lifecycle.jpg` • `diagrams/04_booking_escrow_flowchart.png` • `diagrams/05_auth_kyc_flowchart.png` • `diagrams/06_checkin_qr_sequence.png` • `diagrams/07_dispute_forensic_flowchart.png`

---

## 🔐 1. درع الأمان ذو الـ 7 طبقات (100% محقق من الكود)

| الطبقة | الآلية الفعلية | موقعها في الكود |
|---|---|---|
| **1. أمان الجهاز والنقل** | حفظ JWT مشفر بـ `FlutterSecureStorage` (Keystore/Keychain) + حظر HTTP عالمياً (`cleartextTrafficPermitted="false"` باستثناء المحلي) + `allowBackup="false"`. | `cache_helper.dart` • `network_security_config.xml` • `AndroidManifest.xml` |
| **2. المصادقة وإبطال الجلسات** | `HS256 JWT` بدون مفاتيح افتراضية + فصل `CHECKIN_QR_JWT_SECRET` + إبطال فوري بالذاكرة في `TokenRevocationService` (`Map SHA-256`) + تحقق Google عبر **شهادات x509 العامة**. | `auth.guards.ts` • `token-revocation.service.ts` • `FirebaseAuthVerifierService` |
| **3. كلمات السر والرقم القومي** | `scrypt` بملح عشوائي 16 بايت + `crypto.timingSafeEqual` + تخزين الرقم القومي كـ `HMAC-SHA256 + Pepper` (`UNIQUE`) ونسخة مقنّعة (`2990515******45`). | `auth_kyc_notifications.service.ts` • `crypto.module.ts` |
| **4. خصوصية العقار والعنوان** | دائرة **500م** مموهة (`obfuscatedLat/Lng`) قبل الحجز + تشفير العنوان بـ **`AES-256-GCM`** (AuthTag 16 بايت) يُفك بعد `CONFIRMED` فقط + تعهد حظر الكاميرات. | `crypto.module.ts` • `properties_discovery.service.ts` • `safe_zone_map_widget.dart` |
| **5. الصلاحيات و OWASP** | 5 حراس (`Jwt`, `OptionalJwt`, `VerifiedUser`, `Roles`, `AdminRole O(1)` لـ 4 رتب و 8 صلاحيات) + فحص BOLA بكل UseCase + `ValidationPipe(whitelist, forbidNonWhitelisted)` + `Helmet` + `Fail-Fast env.validation.ts`. | `auth.guards.ts` • `main.ts` • `env.validation.ts` • `role_guard.dart` |
| **6. الملفات والشات المعقم** | فصل `uploads/` عن `private_storage/` + حظر `/uploads/evidence` بـ **`403`** + فحص **Magic Bytes** وحظر `SVG` + جدار شات مزدوج (`ChatSanitizer` + `inspectInquiryChatMessage`) يكشف الهواتف حتى بالحروف (*«زيرو عشرة»*). | `main.ts` • `storage.module.ts` • `common.utils.ts` • `app_helpers.dart` |
| **7. النزاهة الجنائية والمالية** | بصمات `SHA-256` للعقود والأدلة + فحص الملف الحي (`/verification/verify-file`) + `prisma.$transaction` + `Decimal(12,2)` + `LedgerEntry` Append-Only + عزل `seed.demo.ts`. | `crypto.module.ts` • `wallet_disputes_verify.service.ts` • `seed.demo.ts` |

---

## ⚡ 2. الأداء والاختبارات الآلية الحية (4 مستويات تحقق)

- **تحسينات الأداء المطبّقة:** 45+ فهرس PostgreSQL مركب • `compression()` و `etag` في Express • تحميل متوازٍ `Future.wait` (بما فيه 14 استدعاء ذكي حسب الصلاحية في `AdminCubit`) • إلغاء ردود البحث المتأخرة `_requestToken` • `Optimistic UI` للإشعارات • `IndexedStack` في `MainLayout` • فحص حداثة Flutter Web (`isFlutterWebBuildStale`).
- **نتائج الاختبارات الحية المُتحقق منها:**
  1. **`cd backend; npx jest`:** ✅ **3 Test Suites Passed / 11 Unit Tests Passed (100%)** (`token-revocation`, `auth-password-security`, `staff-promotion`).
  2. **`npm run docs:verify`:** ✅ **122/122 OpenAPI & Postman Operations Parity (0 Undocumented)**.
  3. **`npm run test:api-e2e`:** ✅ **20 Live E2E & Security Tests** (Health, Auth, RBAC, 403 Evidence Block, Chat Firewall, Booking + Coupon + QR + SHA-256 Verify).
  4. **`npm run build` + `flutter analyze`:** ✅ **0 Errors / No issues found**.

---

## 🧭 3. ملخص رحلات المستخدم الـ 7 End-to-End

1. **التسجيل و KYC (M1):** دخول Email أو Google (`POST /auth/firebase`) ➔ استكمال البيانات لو مستخدم جديد ➔ `KycWizardScreen` (`EgyptianNationalIdParser` للـ 14 رقماً) ➔ `POST /kyc/live-verify` ➔ تخزين في `private_storage/kyc` و `HMAC-SHA256` ➔ `isKycVerified = true`.
2. **الاستكشاف والشات المعقم (M2 & M4):** بحث عربي (`PropertyCubit._requestToken`) ➔ خريطة 500م مموهة ➔ استفسار في `SanitizedChatWidget` ➔ أي محاولة لكتابة رقم هاتف أو *"زيرو عشرة"* أو واتساب تُحظر بـ `400` وتُسجّل تنبيهاً في `admin/inquiries/flagged`.
3. **الحجز، الكوبون، والعقد PDF (M3 & M4):** `POST /bookings/validate-coupon` (`RAHAL50` يُخصم من العمولة فقط) ➔ `POST /bookings/request` (فحص رصيد 402 + قفل أيام 30 دقيقة + تجميد Escrow + لقطة العقد) ➔ إن لم يرد المضيف يحررها `BookingLifecycleSchedulerService` تلقائياً؛ وإن وافق (`POST /approve`) يتولد **عقد قانون 4/1996 PDF (`PDFKit`)** ورموز QR/OTP ويُفك تشفير العنوان الدقيق (`120م`)!
4. **المصافحة المزدوجة QR/OTP (M4):**
   ```mermaid
   sequenceDiagram
       actor Guest as الضيف
       actor Host as المضيف
       participant API as HandoverController & DB ($transaction)
       Guest->>Host: يعرض QR/OTP الدخول (RahalQrCodeWidget)
       Host->>API: POST /bookings/:id/check-in-handshake
       API-->>Host: CHECKED_IN + صرف 100% من الإيجار الصافي لمحفظة المضيف ✅
       Host->>Guest: رمز المغادرة (أو Unilateral Checkout ➔ نافذة فحص 120د)
       Guest->>API: POST /bookings/:id/check-out-handshake
       API-->>Guest: COMPLETED + رد 100% من مبلغ التأمين للضيف ✅
   ```
5. **المحفظة والشحن والسحب (M5):** الضيف يرفع إيصال الشحن (`POST /payments/wallet/deposit`) ➔ الأدمن المالي يعتمد (`PATCH /admin/deposits/:id/approve`) ➔ يُضاف الرصيد و `LedgerEntry`. المضيف يسحب أرباحه (`POST /payments/payouts/request`) ➔ اعتماد برقم مرجعي (`PATCH /admin/payouts/:id/approve`) أو رفض ورد تلقائي.
6. **النزاعات ومحضر الشرطة والتحقق `SHA-256` (M5):** رفع أدلة لـ `private_storage/evidence` بحساب `SHA-256` ➔ `POST /disputes/report` (تجميد الضمان) ➔ تنزيل `police-report.pdf` ➔ حكم أدمن ملزم (`FULL_REFUND` / `RELEASE_TO_HOST` / `SPLIT_50_50`) ➔ التحقق المستقل عبر رفع الملف في `VerificationCenterScreen` (`AUTHENTIC_MATCH` vs `TAMPERED_OR_UNKNOWN`).
7. **الحوكمة الإدارية وملف 360° (M6):** `AdminDashboardScreen` محمي بـ `RoleGuardWidget` + `AdminRoleGuard` ➔ `AdminUserDossierScreen` يعرض سجل المستخدم الكامل (KYC، محفظة، عقارات، حجوزات، نزاعات، `AuditLog`) مع إدارة الـ 4 رتب والـ 8 صلاحيات.
