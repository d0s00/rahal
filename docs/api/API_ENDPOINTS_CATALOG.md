# Rahal (رحال) — Complete API Endpoints Catalog (122 Endpoints)

> **Auto-generated directly from NestJS OpenAPI 3.0 metadata via `npm run docs:generate` (Zero Drift).**  
> راجع أيضاً: [دليل التوثيق والتشغيل](./README.md) • [بوابة Swagger التفاعلية (Offline/Online)](./index.html) • [OpenAPI JSON](./openapi.json) • [Postman Collection](./postman/Rahal_API.postman_collection.json)

**إجمالي نقاط النهاية (Total Endpoints):** `122` موزّعة على `12` مجموعة وظيفية.

## الفهرس السريع (Quick Index)

| المجموعة (Group) | عدد الـ Endpoints | الوصف |
|---|---:|---|
| [01. Health & Meta](#01-health-meta) | **4** | فحص صحة النظام، الإعدادات العامة، المحافظات المصرية، المعالم، وبرامج CSR — System health & public metadata |
| [02. Auth & Profile](#02-auth-profile) | **13** | تسجيل الدخول، إنشاء الحساب، Google/Firebase OAuth، إبطال الجلسة (Logout)، والملف الشخصي — Identity & profile management |
| [03. Live KYC](#03-live-kyc) | **6** | التوثيق البيومتري الآلي بالرقم القومي المصري (14 رقم) والمستندات المحمية — 4-stage live KYC verification |
| [04. Properties](#04-properties) | **13** | الوحدات السكنية، البحث العربي الذكي، الخريطة الآمنة 500م، التعليقات، والتقويم — Listings, media uploads & availability |
| [05. Inquiries](#05-inquiries) | **3** | الاستفسارات والمحادثة المنقّاة بجدار Regex ضد تسريب أرقام الهواتف وواتساب — Sanitized pre-booking chat |
| [06. Bookings & Escrow](#06-bookings-escrow) | **15** | طلب الحجز، القفل المؤقت 30 دقيقة، الموافقة، مصافحة QR/OTP، التمديد، والإلغاء الذري — Booking lifecycle & escrow |
| [07. Payments & Wallet](#07-payments-wallet) | **7** | المحفظة، الإيداع، طلبات السحب (InstaPay/محافظ إلكترونية)، ودفتر الأستاذ المزدوج — Wallet ledger & host payouts |
| [08. Contracts](#08-contracts) | **4** | العقود الرقمية المصرية (قانون 4 لسنة 1996) بصيغة PDF وإيصالات CSR — Digital leases & CSR vouchers |
| [09. Disputes & Evidence](#09-disputes-evidence) | **10** | البلاغات، رفع وعرض الأدلة المحمية بـ SHA-256، وحقائب محاضر الشرطة PDF — Disputes & forensic kits |
| [10. Verification](#10-verification) | **2** | مركز التحقق التشفيري من البصمات والملفات SHA-256 — Cryptographic document & file verification |
| [11. Notifications](#11-notifications) | **4** | الإشعارات الفورية وتحديث حالة القراءة وبث التنبيهات — User & system notifications |
| [12. Admin Center](#12-admin-center) | **41** | لوحة التحكم الإدارية، الحوكمة، التحكيم، الخزينة، وإصدارات العقود — Super Admin governance & granular RBAC |

---

## 01. Health & Meta

> فحص صحة النظام، الإعدادات العامة، المحافظات المصرية، المعالم، وبرامج CSR — System health & public metadata

| Method | Endpoint | الوظيفة (Arabic / Summary) | المصادقة (Auth) | الوحدة المالكة (Backend Module) | المدخلات (Params/Body) | الأكواد (HTTP) |
|---|---|---|---|---|---|---|
| `GET` | `/api/v1/health` | **فحص صحة السيرفر وقاعدة البيانات**<br><sub>Health check for Rahal API and PostgreSQL database</sub> | 🌐 Public | `app.module.ts` | — | `200, 500` |
| `GET` | `/api/v1/meta/landing-content` | **محتوى الصفحة الرئيسية والإحصائيات الحية**<br><sub>Get dynamic content for the landing page (Hero, Real-Time Stats, CSR, FAQs, Guarantees)</sub> | 🌐 Public | `member_2_properties_discovery` | — | `200, 500` |
| `GET` | `/api/v1/meta/csr-programs` | **برامج الدعم المجتمعي (CSR) للمستشفيات والجامعات**<br><sub>List CSR medical & educational discount partner programs</sub> | 🌐 Public | `member_2_properties_discovery` | — | `200, 500` |
| `GET` | `/api/v1/meta/options` | **خيارات الفلترة والإنشاء (المحافظات، المعالم، المرافق)**<br><sub>Get all dynamic filter & creation options (governorates, landmarks, unitTypes, allowedGenders, amenities)</sub> | 🌐 Public | `member_2_properties_discovery` | — | `200, 500` |

---

## 02. Auth & Profile

> تسجيل الدخول، إنشاء الحساب، Google/Firebase OAuth، إبطال الجلسة (Logout)، والملف الشخصي — Identity & profile management

| Method | Endpoint | الوظيفة (Arabic / Summary) | المصادقة (Auth) | الوحدة المالكة (Backend Module) | المدخلات (Params/Body) | الأكواد (HTTP) |
|---|---|---|---|---|---|---|
| `GET` | `/api/v1/auth/demo-accounts` | **استعراض الحسابات التجريبية (وضع التطوير)**<br><sub>List available seeded demo accounts for local academic demo mode</sub> | 🌐 Public | `member_1_auth_kyc_notifications` | — | `200, 500` |
| `POST` | `/api/v1/auth/switch-profile` | **تبديل سريع لحساب تجريبي وإصدار JWT (وضع التطوير)**<br><sub>Issue a signed JWT for a seeded demo account (development/academic demo only)</sub> | 🌐 Public | `member_1_auth_kyc_notifications` | `JSON Body` | `200, 400` |
| `POST` | `/api/v1/auth/login` | **تسجيل الدخول بالبريد/الهاتف وكلمة المرور**<br><sub>Authenticate existing user with password and issue a signed JWT</sub> | 🌐 Public | `member_1_auth_kyc_notifications` | `JSON Body` | `200, 400` |
| `POST` | `/api/v1/auth/logout` | **تسجيل الخروج وإبطال الجلسة (JWT Revocation)**<br><sub>Logout and revoke the current Bearer JWT server-side</sub> | 🔒 Bearer (ANY) | `member_1_auth_kyc_notifications` | — | `200, 401` |
| `POST` | `/api/v1/auth/register` | **إنشاء حساب جديد (ضيف أو مضيف)**<br><sub>Register a new GUEST or HOST account with hashed password and issue JWT</sub> | 🌐 Public | `member_1_auth_kyc_notifications` | `JSON Body` | `201, 400` |
| `POST` | `/api/v1/auth/firebase` | **تسجيل الدخول عبر Google / Firebase ID Token**<br><sub>Verify Firebase ID Token via Google public x509 certs and exchange for Rahal JWT or onboardingToken</sub> | 🌐 Public | `member_1_auth_kyc_notifications` | `JSON Body` | `200, 400` |
| `POST` | `/api/v1/auth/firebase/complete-registration` | **استكمال بيانات حساب Google الجديد**<br><sub>Complete registration for a new verified Google user and issue standard Rahal JWT</sub> | 🌐 Public | `member_1_auth_kyc_notifications` | `JSON Body` | `200, 400` |
| `POST` | `/api/v1/auth/link-firebase` | **ربط حساب Google بالمستخدم الحالي**<br><sub>Securely link and verify a Google account to the authenticated user via Firebase ID Token</sub> | 🔒 Bearer (GUEST) | `member_1_auth_kyc_notifications` | `JSON Body` | `200, 400, 401` |
| `GET` | `/api/v1/auth/me` | **بيانات المستخدم الحالي (من JWT فقط)**<br><sub>Get current authenticated user profile from verified JWT</sub> | 🔒 Bearer (ANY) | `member_1_auth_kyc_notifications` | — | `200, 401` |
| `GET` | `/api/v1/auth/users/{id}/public-profile` | **الملف الشخصي العام لمستخدم (مع العقارات والتقييمات)**<br><sub>Get safe public user profile with listed properties (500m privacy) and reviews</sub> | 🌐 Public | `member_1_auth_kyc_notifications` | `id` (path*) | `200, 400, 404` |
| `PATCH` | `/api/v1/auth/profile` | **تحديث الملف الشخصي للمستخدم الحالي**<br><sub>Partially update authenticated user profile (Anti-Spoofing JWT bound)</sub> | 🔒 Bearer (GUEST) | `member_1_auth_kyc_notifications` | `JSON Body` | `200, 400, 401, 403` |
| `POST` | `/api/v1/auth/change-password` | **تعيين أو تغيير كلمة المرور**<br><sub>Set or change password for the authenticated user account</sub> | 🔒 Bearer (GUEST) | `member_1_auth_kyc_notifications` | `JSON Body` | `200, 400, 401` |
| `POST` | `/api/v1/auth/close-account` | **إغلاق الحساب ذاتياً (Self-Service Legal Closure)**<br><sub>Self-service legal account closure (soft-deactivates account and refunds available wallet balance)</sub> | 🔒 Bearer (GUEST) | `member_1_auth_kyc_notifications` | — | `200, 401` |

---

## 03. Live KYC

> التوثيق البيومتري الآلي بالرقم القومي المصري (14 رقم) والمستندات المحمية — 4-stage live KYC verification

| Method | Endpoint | الوظيفة (Arabic / Summary) | المصادقة (Auth) | الوحدة المالكة (Backend Module) | المدخلات (Params/Body) | الأكواد (HTTP) |
|---|---|---|---|---|---|---|
| `GET` | `/api/v1/kyc/stages` | **قائمة مراحل التوثيق الحي للبطاقة القومية**<br><sub>List official Zero-Human KYC capture stages and instructions</sub> | 🌐 Public | `member_1_auth_kyc_notifications` | — | `200, 500` |
| `POST` | `/api/v1/kyc/live-verify` | **تنفيذ التحقق البيومتري الآلي بالرقم القومي المصري (14 رقم)**<br><sub>Execute 4-step WebRTC Live Camera KYC + 14-digit Egyptian National ID verification</sub> | 🔒 Bearer (GUEST) | `member_1_auth_kyc_notifications` | `JSON Body` | `201, 400, 401` |
| `GET` | `/api/v1/kyc/status` | **استعلام حالة توثيق الهوية للمستخدم الحالي**<br><sub>Get authenticated user KYC status and masked National ID summary</sub> | 🔒 Bearer (GUEST) | `member_1_auth_kyc_notifications` | — | `200, 401` |
| `POST` | `/api/v1/kyc/supplementary-document` | **رفع مستند تكميلي محمي (كارنيه جامعة / تقرير طبي)**<br><sub>Privately upload internal-only supplementary document (university ID / medical proof) without affecting public KYC verification status</sub> | 🔒 Bearer (GUEST) | `member_1_auth_kyc_notifications` | `multipart/form-data` | `201, 400, 401` |
| `POST` | `/api/v1/kyc/presigned-stream-urls` | **توليد مفاتيح رفع مؤمنة لبث الكاميرا الحية**<br><sub>Generate encrypted presigned upload keys for live WebRTC KYC frames and property walkthrough streams</sub> | 🔒 Bearer (GUEST) | `member_1_auth_kyc_notifications` | `JSON Body` | `201, 400, 401` |
| `GET` | `/api/v1/kyc/documents/{filename}` | **بث/تنزيل وثيقة KYC المحمية (للمالك أو المشرف فقط)**<br><sub>Stream or download protected KYC document for owner or super admin</sub> | 🔒 Bearer (GUEST) | `member_1_auth_kyc_notifications` | `filename` (path*) | `200, 400, 401, 404` |

---

## 04. Properties

> الوحدات السكنية، البحث العربي الذكي، الخريطة الآمنة 500م، التعليقات، والتقويم — Listings, media uploads & availability

| Method | Endpoint | الوظيفة (Arabic / Summary) | المصادقة (Auth) | الوحدة المالكة (Backend Module) | المدخلات (Params/Body) | الأكواد (HTTP) |
|---|---|---|---|---|---|---|
| `GET` | `/api/v1/properties` | **البحث الذكي في الوحدات السكنية وخريطة الخصوصية 500م**<br><sub>Search active properties with 500m coordinate obfuscation and availability filtering</sub> | 🌐 Public | `member_2_properties_discovery` | `governorate` (query), `searchQuery` (query), `q` (query), `unitType` (query), `allowedGender` (query), `targetAudience` (query), `rentalMode` (query), `minPrice` (query), `minPricePerNight` (query), `maxPrice` (query), `maxPricePerNight` (query), `amenity` (query), `sortBy` (query), `latitude` (query), `exactLat` (query), `approxLat` (query), `longitude` (query), `exactLng` (query), `approxLng` (query), `radiusMeters` (query), `checkInDate` (query), `checkOutDate` (query), `limit` (query), `page` (query), `excludeHostId` (query), `viewerUserId` (query), `currentUserId` (query), `guestGender` (query), `guestType` (query) | `200, 400` |
| `POST` | `/api/v1/properties` | **إضافة وحدة سكنية جديدة (مع تشفير AES-256-GCM)**<br><sub>Create a new property with DiskStorage multi-photo upload, AES-256-GCM address encryption, and 500m coordinate obfuscation</sub> | 🔒 Bearer (HOST) | `member_2_properties_discovery` | `JSON Body` | `201, 400, 401` |
| `GET` | `/api/v1/properties/host/my` | **قائمة عقارات المضيف الحالي**<br><sub>List properties owned by the authenticated Host (Anti-Spoofing)</sub> | 🔒 Bearer (HOST) | `member_2_properties_discovery` | — | `200, 401` |
| `GET` | `/api/v1/properties/{id}` | **تفاصيل وحدة سكنية وتقويم التوفر**<br><sub>Get property details with obfuscated coordinates and availability calendar (supports Admin/Owner preview)</sub> | 🌐 Public | `member_2_properties_discovery` | `id` (path*) | `200, 400, 404` |
| `PATCH` | `/api/v1/properties/{id}` | **تعديل بيانات أو سعر أو إيقاف مؤقت لوحدة سكنية**<br><sub>Update property details and disk photos (Ownership verified via JWT)</sub> | 🔒 Bearer (HOST) | `member_2_properties_discovery` | `id` (path*), `JSON Body` | `200, 400, 401, 403, 404` |
| `DELETE` | `/api/v1/properties/{id}` | **حذف وحدة سكنية (أو تعطيل آمن عند وجود حجوزات)**<br><sub>Delete property or safely soft-deactivate if linked to historical/active bookings</sub> | 🔒 Bearer (HOST) | `member_2_properties_discovery` | `id` (path*) | `200, 400, 401, 403, 404` |
| `GET` | `/api/v1/properties/{id}/comments` | **استعراض التعليقات والأسئلة العامة على وحدة**<br><sub>List public comments and Q&A for a property</sub> | 🌐 Public | `member_2_properties_discovery` | `id` (path*) | `200, 400, 404` |
| `POST` | `/api/v1/properties/{id}/comments` | **نشر تعليق أو سؤال عام (مع فلتر منع أرقام الهاتف)**<br><sub>Post a sanitized public comment or reply on a property</sub> | 🔒 Bearer (GUEST) | `member_2_properties_discovery` | `id` (path*), `JSON Body` | `201, 400, 401, 404` |
| `GET` | `/api/v1/properties/{id}/availability` | **استعراض تقويم التوفر والتواريخ المحجوزة**<br><sub>List blocked and booked calendar dates for a property</sub> | 🌐 Public | `member_2_properties_discovery` | `id` (path*), `from` (query), `to` (query) | `200, 400, 404` |
| `POST` | `/api/v1/properties/{id}/availability/block` | **حجب أو فتح تواريخ في تقويم الوحدة**<br><sub>Block or unblock specific calendar dates by host</sub> | 🔒 Bearer (HOST) | `member_2_properties_discovery` | `id` (path*), `JSON Body` | `201, 400, 401, 404` |
| `POST` | `/api/v1/properties/upload-video` | **رفع فيديو معاينة للوحدة (Multipart حتى 100MB)**<br><sub>Upload property walkthrough video directly to disk (100MB default)</sub> | 🔒 Bearer (HOST) | `member_2_properties_discovery` | `multipart/form-data` | `201, 400, 401` |
| `POST` | `/api/v1/properties/upload-images` | **رفع حتى 8 صور للوحدة دفعة واحدة (Multipart)**<br><sub>Upload up to 8 property images via multipart/form-data to DiskStorage</sub> | 🔒 Bearer (HOST) | `member_2_properties_discovery` | `prefix` (query), `multipart/form-data` | `201, 400, 401` |
| `POST` | `/api/v1/properties/upload-image` | **رفع صورة مفردة (شخصية أو عقار أو إيصال)**<br><sub>Upload a single image via multipart/form-data to DiskStorage</sub> | 🔒 Bearer (ANY) | `member_2_properties_discovery` | `prefix` (query), `multipart/form-data` | `201, 400, 401` |

---

## 05. Inquiries

> الاستفسارات والمحادثة المنقّاة بجدار Regex ضد تسريب أرقام الهواتف وواتساب — Sanitized pre-booking chat

| Method | Endpoint | الوظيفة (Arabic / Summary) | المصادقة (Auth) | الوحدة المالكة (Backend Module) | المدخلات (Params/Body) | الأكواد (HTTP) |
|---|---|---|---|---|---|---|
| `GET` | `/api/v1/inquiries/host/my` | **استفسارات الضيوف الواردة للمضيف الحالي**<br><sub>List all inquiry messages for the authenticated Host</sub> | 🔒 Bearer (HOST) | `member_4_host_contracts_handover` | — | `200, 401` |
| `GET` | `/api/v1/inquiries/{propertyId}` | **سجل محادثة الاستفسار حول وحدة محددة**<br><sub>List sanitized inquiry messages for a property</sub> | 🔒 Bearer (GUEST) | `member_4_host_contracts_handover` | `propertyId` (path*), `guestId` (query) | `200, 400, 401, 404` |
| `POST` | `/api/v1/inquiries/{propertyId}` | **إرسال استفسار محمي بجدار Regex ضد تسريب الأرقام**<br><sub>Send pre-booking inquiry message protected by Real-Time Egyptian Phone & WhatsApp Regex Firewall</sub> | 🔒 Bearer (GUEST) | `member_4_host_contracts_handover` | `propertyId` (path*), `JSON Body` | `201, 400, 401, 404` |

---

## 06. Bookings & Escrow

> طلب الحجز، القفل المؤقت 30 دقيقة، الموافقة، مصافحة QR/OTP، التمديد، والإلغاء الذري — Booking lifecycle & escrow

| Method | Endpoint | الوظيفة (Arabic / Summary) | المصادقة (Auth) | الوحدة المالكة (Backend Module) | المدخلات (Params/Body) | الأكواد (HTTP) |
|---|---|---|---|---|---|---|
| `POST` | `/api/v1/bookings/validate-coupon` | **التحقق من كوبون الخصم ومعاينة التسعير المالي**<br><sub>Validate a promo coupon and return instant calculation breakdown funded from platform commission</sub> | 🌐 Public | `member_3_bookings_engine` | `JSON Body` | `201, 400` |
| `POST` | `/api/v1/bookings/request` | **إنشاء طلب حجز (قفل 30 دقيقة + حجز الضمان + عقد رقمي)**<br><sub>Request a booking with Mandatory 402 Balance Check, KYC Guard, and Escrow Hold</sub> | 🔒 Bearer (GUEST) | `member_3_bookings_engine` | `JSON Body` | `201, 400, 401, 402` |
| `GET` | `/api/v1/bookings/guest/my` | **قائمة حجوزات الضيف الحالي**<br><sub>List bookings for the authenticated Guest (Anti-Spoofing)</sub> | 🔒 Bearer (GUEST) | `member_3_bookings_engine` | — | `200, 401` |
| `GET` | `/api/v1/bookings/host/my` | **قائمة الحجوزات الواردة للمضيف الحالي**<br><sub>List bookings for the authenticated Host (Anti-Spoofing)</sub> | 🔒 Bearer (HOST) | `member_3_bookings_engine` | — | `200, 401` |
| `GET` | `/api/v1/bookings/{id}` | **تفاصيل حجز محدد مع اللقطات المجمدة ورموز QR/OTP**<br><sub>Get booking details, immutable snapshots, QR/OTP handshakes, and confirmed address reveal</sub> | 🔒 Bearer (GUEST) | `member_3_bookings_engine` | `id` (path*) | `200, 400, 401, 404` |
| `GET` | `/api/v1/bookings/{id}/confirmed-details` | **كشف العنوان التفصيلي وإحداثيات GPS الدقيقة بعد التأكيد**<br><sub>Get decrypted exact street address and GPS coordinates after booking confirmation</sub> | 🔒 Bearer (GUEST) | `member_3_bookings_engine` | `id` (path*) | `200, 400, 401, 404` |
| `POST` | `/api/v1/bookings/{id}/approve` | **موافقة المضيف على الحجز وإصدار رموز QR/OTP**<br><sub>Host approves booking -> marks dates BOOKED and generates Dual-Handshake QR/OTP tokens</sub> | 🔒 Bearer (HOST) | `member_3_bookings_engine` | `id` (path*) | `201, 400, 401, 404` |
| `POST` | `/api/v1/bookings/{id}/reject` | **رفض المضيف للحجز واسترداد كامل المبلغ للضيف**<br><sub>Host rejects booking -> voids pre-auth hold and releases PropertyAvailability dates</sub> | 🔒 Bearer (HOST) | `member_3_bookings_engine` | `id` (path*), `JSON Body` | `201, 400, 401, 404` |
| `POST` | `/api/v1/bookings/{id}/abort` | **محرك الإلغاء وفض التعاقد حسب الطرف المخطئ (6 سيناريوهات)**<br><sub>Uber/DiDi Fault-Based Cancel & Abort Transaction Engine (6 scenarios with automated Ledger & TrustScore mutations)</sub> | 🔒 Bearer (GUEST) | `member_3_bookings_engine` | `id` (path*), `JSON Body` | `201, 400, 401, 404` |
| `POST` | `/api/v1/bookings/maintenance/release-expired-locks` | **تحرير الأقفال المؤقتة المنتهية (30 دقيقة) — صيانة الإدارة**<br><sub>Release expired 30-minute soft-locks on PropertyAvailability (Admin only)</sub> | 🔒 Bearer (ADMIN) | `member_3_bookings_engine` | — | `201, 401` |
| `POST` | `/api/v1/bookings/{id}/extend` | **تمديد مدة الإقامة لحجز مؤكد أو نشط**<br><sub>Extend active or confirmed booking stay by additional nights and update escrow ledger</sub> | 🔒 Bearer (GUEST) | `member_3_bookings_engine` | `id` (path*), `JSON Body` | `201, 400, 401, 404` |
| `POST` | `/api/v1/bookings/{id}/check-in-handshake` | **المصافحة #1 (تأكيد الوصول عند الباب بالـ QR/OTP)**<br><sub>Handshake #1 (Check-In): Verify Guest QR/OTP at the door -> Instant 100% Net Rent payout to Host wallet</sub> | 🔒 Bearer (HOST) | `member_3_bookings_engine` | `id` (path*), `JSON Body` | `201, 400, 401, 404` |
| `POST` | `/api/v1/bookings/{id}/check-out-handshake` | **المصافحة #2 (إخلاء الطرف ورد التأمين 100% للضيف)**<br><sub>Handshake #2 (Check-Out Clearance): Guest verifies Owner Check-Out QR/OTP -> Instant 100% Security Deposit refund to Guest</sub> | 🔒 Bearer (GUEST) | `member_3_bookings_engine` | `id` (path*), `JSON Body` | `201, 400, 401, 404` |
| `POST` | `/api/v1/bookings/{id}/unilateral-checkout` | **تسجيل خروج أحادي (بدء نافذة فحص 120 دقيقة)**<br><sub>Fallback Unilateral Check-Out: Starts 120-minute inspection window before auto-releasing deposit</sub> | 🔒 Bearer (GUEST) | `member_3_bookings_engine` | `id` (path*) | `201, 400, 401, 404` |
| `POST` | `/api/v1/bookings/{id}/damage-claim` | **تقديم مطالبة تلفيات عند المغادرة وتجميد التأمين**<br><sub>Host refuses Check-Out QR and uploads live camera damage photos -> Freezes Security Deposit Vault & escalates to Super Admin</sub> | 🔒 Bearer (HOST) | `member_3_bookings_engine` | `id` (path*), `JSON Body` | `201, 400, 401, 404` |

---

## 07. Payments & Wallet

> المحفظة، الإيداع، طلبات السحب (InstaPay/محافظ إلكترونية)، ودفتر الأستاذ المزدوج — Wallet ledger & host payouts

| Method | Endpoint | الوظيفة (Arabic / Summary) | المصادقة (Auth) | الوحدة المالكة (Backend Module) | المدخلات (Params/Body) | الأكواد (HTTP) |
|---|---|---|---|---|---|---|
| `GET` | `/api/v1/payments/financial-config` | **السياسات المالية العامة (العمولة، التأمين، خصم CSR)**<br><sub>Public read-only Platform Financial Configuration (commission, security deposit, CSR rates)</sub> | 🌐 Public | `member_5_wallet_disputes_verify` | — | `200, 500` |
| `GET` | `/api/v1/payments/wallet/my` | **محفظة المستخدم الحالي وقيود دفتر الأستاذ المزدوج**<br><sub>Get authenticated user wallet balances, double-entry LedgerEntries, and PayoutRequests</sub> | 🔒 Bearer (ANY) | `member_5_wallet_disputes_verify` | — | `200, 401` |
| `POST` | `/api/v1/payments/wallet/deposit` | **تقديم طلب شحن/إيداع رصيد في المحفظة**<br><sub>Deposit funds into user wallet (for guests and hosts)</sub> | 🔒 Bearer (GUEST) | `member_5_wallet_disputes_verify` | `JSON Body` | `201, 400, 401` |
| `POST` | `/api/v1/payments/payouts/request` | **تقديم طلب سحب أرباح المضيف (InstaPay / فودافون كاش)**<br><sub>Request Host wallet payout via InstaPay or Vodafone Cash (JWT bound)</sub> | 🔒 Bearer (HOST) | `member_5_wallet_disputes_verify` | `JSON Body` | `201, 400, 401` |
| `POST` | `/api/v1/payments/escrow/release-eligible` | **تحرير الضمانات المؤهلة (مرور 24 ساعة بعد الوصول بدون نزاع)**<br><sub>Trigger release of all eligible held escrows (>= 24 hours post-checkin with no active disputes)</sub> | 🔒 Bearer (ADMIN) | `member_5_wallet_disputes_verify` | — | `201, 401` |
| `POST` | `/api/v1/payments/escrow/release/{bookingId}` | **تحرير فوري/يدوي لضمان حجز محدد (للإدارة المالية)**<br><sub>Admin forced or early release of held escrow for a specific booking</sub> | 🔒 Bearer (ADMIN) | `member_5_wallet_disputes_verify` | `bookingId` (path*) | `201, 400, 401, 404` |
| `GET` | `/api/v1/payments/booking/{bookingId}` | **قيود دفتر الأستاذ المزدوج لحجز محدد**<br><sub>Get immutable Double-Entry LedgerEntry rows for a specific booking</sub> | 🔒 Bearer (GUEST) | `member_5_wallet_disputes_verify` | `bookingId` (path*) | `200, 400, 401, 404` |

---

## 08. Contracts

> العقود الرقمية المصرية (قانون 4 لسنة 1996) بصيغة PDF وإيصالات CSR — Digital leases & CSR vouchers

| Method | Endpoint | الوظيفة (Arabic / Summary) | المصادقة (Auth) | الوحدة المالكة (Backend Module) | المدخلات (Params/Body) | الأكواد (HTTP) |
|---|---|---|---|---|---|---|
| `GET` | `/api/v1/contracts/template` | **قالب العقد القانوني المصري النشط (قانون 4 لسنة 1996)**<br><sub>Get active Egyptian Legal Rental Contract Template, Law Reference and Clauses</sub> | 🌐 Public | `member_4_host_contracts_handover` | — | `200, 500` |
| `GET` | `/api/v1/contracts/{bookingId}` | **جلب العقد الرقمي المجمّد لحجز وبصمة SHA-256**<br><sub>Get Egyptian Law No. 4/1996 Digital Contract & SHA-256 signature hash for a booking</sub> | 🔒 Bearer (GUEST) | `member_4_host_contracts_handover` | `bookingId` (path*) | `200, 400, 401, 404` |
| `GET` | `/api/v1/contracts/{bookingId}/download` | **تنزيل وثيقة العقد الرقمي (PDF ثنائي أو JSON معاينة)**<br><sub>Download official verified Digital Contract as real binary PDF (or JSON with ?format=json)</sub> | 🔒 Bearer (GUEST) | `member_4_host_contracts_handover` | `bookingId` (path*), `format` (query) | `200, 400, 401, 404` |
| `POST` | `/api/v1/contracts/{bookingId}/csr-voucher` | **إصدار إيصال دعم مجتمعي (CSR) موثق ضريبياً لحجز**<br><sub>Issue and persist a tax-certified CSR Medical/Student Meal Voucher linked to a booking</sub> | 🔒 Bearer (ADMIN) | `member_4_host_contracts_handover` | `bookingId` (path*), `JSON Body` | `201, 400, 401, 404` |

---

## 09. Disputes & Evidence

> البلاغات، رفع وعرض الأدلة المحمية بـ SHA-256، وحقائب محاضر الشرطة PDF — Disputes & forensic kits

| Method | Endpoint | الوظيفة (Arabic / Summary) | المصادقة (Auth) | الوحدة المالكة (Backend Module) | المدخلات (Params/Body) | الأكواد (HTTP) |
|---|---|---|---|---|---|---|
| `POST` | `/api/v1/disputes/evidence/upload` | **رفع دليل نزاع محمي وحساب بصمته SHA-256 فورياً**<br><sub>Upload a dispute evidence file, persist to disk, and immediately return its real SHA-256 byte fingerprint</sub> | 🔒 Bearer (GUEST) | `member_5_wallet_disputes_verify` | `multipart/form-data` | `201, 400, 401` |
| `GET` | `/api/v1/disputes/evidence/{filename}` | **تنزيل/بث ملف دليل نزاع محمي (Bearer فقط)**<br><sub>Download protected dispute evidence file (authenticated)</sub> | 🔒 Bearer (GUEST) | `member_5_wallet_disputes_verify` | `filename` (path*) | `200, 400, 401, 404` |
| `PATCH` | `/api/v1/disputes/{id}/police-report` | **ربط رقم محضر الشرطة الرسمي ورد الطرف المشكو في حقه**<br><sub>Attach or update Official Police Report Number, Police Station, Date, or Respondent Defense on a dispute dossier</sub> | 🔒 Bearer (HOST) | `member_5_wallet_disputes_verify` | `id` (path*), `JSON Body` | `200, 400, 401, 403, 404` |
| `POST` | `/api/v1/disputes/report` | **فتح بلاغ نزاع رسمي وتجميد أموال الضمان فوراً**<br><sub>File a live-camera dispute, freeze booking escrow/deposit, and escalate to Super Admin</sub> | 🔒 Bearer (HOST) | `member_5_wallet_disputes_verify` | `JSON Body` | `201, 400, 401` |
| `GET` | `/api/v1/disputes/booking/{bookingId}` | **تفاصيل النزاع القائم لحجز محدد**<br><sub>Get dispute details and Egyptian Police Report forensic kit for a booking</sub> | 🔒 Bearer (GUEST) | `member_5_wallet_disputes_verify` | `bookingId` (path*) | `200, 400, 401, 404` |
| `GET` | `/api/v1/disputes/booking/{bookingId}/police-report-kit` | **توليد حقيبة محضر الشرطة والتقرير الجنائي (JSON)**<br><sub>Generate official Egyptian Police Report Forensic Kit from PostgreSQL Booking, KYC, Contract & Dispute records</sub> | 🔒 Bearer (GUEST) | `member_5_wallet_disputes_verify` | `bookingId` (path*) | `200, 400, 401, 404` |
| `GET` | `/api/v1/disputes/reference/{refNumber}` | **البحث عن التقرير الجنائي بالرقم المرجعي للمحضر**<br><sub>Lookup full forensic police report kit, dispute timeline, parties & evidence photos by Reference Number</sub> | 🔒 Bearer (ADMIN) | `member_5_wallet_disputes_verify` | `refNumber` (path*) | `200, 400, 401, 404` |
| `GET` | `/api/v1/disputes/verify-hash/{hash}` | **التحقق العام من بصمة SHA-256 لمستند أو عقد أو محضر**<br><sub>Verify authenticity of a SHA-256 Document Hash, Contract Signature, Forensic Seal, or Reference Number</sub> | 🌐 Public | `member_5_wallet_disputes_verify` | `hash` (path*) | `200, 400, 404` |
| `GET` | `/api/v1/disputes/booking/{bookingId}/police-report.pdf` | **تنزيل ملف PDF الرسمي لحقيبة محضر الشرطة (بمعرف الحجز)**<br><sub>Download official Forensic Police Report Kit as a binary PDF document</sub> | 🔒 Bearer (GUEST) | `member_5_wallet_disputes_verify` | `bookingId` (path*) | `200, 400, 401, 404` |
| `GET` | `/api/v1/disputes/reference/{refNumber}/police-report.pdf` | **تنزيل ملف PDF لمحضر الشرطة (بالرقم المرجعي)**<br><sub>Download official Forensic Police Report Kit PDF by reference number</sub> | 🔒 Bearer (ADMIN) | `member_5_wallet_disputes_verify` | `refNumber` (path*) | `200, 400, 401, 404` |

---

## 10. Verification

> مركز التحقق التشفيري من البصمات والملفات SHA-256 — Cryptographic document & file verification

| Method | Endpoint | الوظيفة (Arabic / Summary) | المصادقة (Auth) | الوحدة المالكة (Backend Module) | المدخلات (Params/Body) | الأكواد (HTTP) |
|---|---|---|---|---|---|---|
| `GET` | `/api/v1/verification/lookup` | **مركز التحقق التشفيري الشامل (بصمة SHA-256 / رقم محضر)**<br><sub>Lookup and cryptographically verify any Contract Hash, Evidence Seal, Signature Hash, Dispute ID, or Police Report Number</sub> | 🔒 Bearer (ANY) | `member_5_wallet_disputes_verify` | `q` (query), `hash` (query), `ref` (query) | `200, 400, 401` |
| `POST` | `/api/v1/verification/verify-file` | **فحص سلامة ملف (صورة أو PDF) بمقارنة SHA-256 لحظياً**<br><sub>Compute live SHA-256 digest of an uploaded evidence photo or PDF document and verify against stored records (AUTHENTIC_MATCH vs TAMPERED_OR_UNKNOWN)</sub> | 🔒 Bearer (ANY) | `member_5_wallet_disputes_verify` | `multipart/form-data` | `200, 400, 401` |

---

## 11. Notifications

> الإشعارات الفورية وتحديث حالة القراءة وبث التنبيهات — User & system notifications

| Method | Endpoint | الوظيفة (Arabic / Summary) | المصادقة (Auth) | الوحدة المالكة (Backend Module) | المدخلات (Params/Body) | الأكواد (HTTP) |
|---|---|---|---|---|---|---|
| `GET` | `/api/v1/notifications` | **صندوق إشعارات المستخدم الحالي**<br><sub>List real-time & persistent notifications for the authenticated user (including pinned advance bookings)</sub> | 🔒 Bearer (ANY) | `member_1_auth_kyc_notifications` | `userId` (query) | `200, 400, 401` |
| `PATCH` | `/api/v1/notifications/read-all` | **تحديد جميع الإشعارات كمقروءة**<br><sub>Mark all unread notifications as read for the authenticated user</sub> | 🔒 Bearer (ANY) | `member_1_auth_kyc_notifications` | `JSON Body` | `200, 400, 401, 403` |
| `PATCH` | `/api/v1/notifications/{id}/read` | **تحديد إشعار واحد كمقروء**<br><sub>Mark a single notification as read</sub> | 🔒 Bearer (ANY) | `member_1_auth_kyc_notifications` | `id` (path*) | `200, 400, 401, 403, 404` |
| `POST` | `/api/v1/notifications/emit` | **بث إشعار نظام لمستخدم محدد (إداري)**<br><sub>Emit a system/event notification to a user (Admin Dispatcher)</sub> | 🔒 Bearer (ADMIN) | `member_1_auth_kyc_notifications` | `JSON Body` | `201, 400, 401` |

---

## 12. Admin Center

> لوحة التحكم الإدارية، الحوكمة، التحكيم، الخزينة، وإصدارات العقود — Super Admin governance & granular RBAC

| Method | Endpoint | الوظيفة (Arabic / Summary) | المصادقة (Auth) | الوحدة المالكة (Backend Module) | المدخلات (Params/Body) | الأكواد (HTTP) |
|---|---|---|---|---|---|---|
| `GET` | `/api/v1/admin/properties` | **قائمة جميع العقارات للإشراف والرقابة**<br><sub>List all properties across Egyptian governorates for moderation</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | — | `200, 401, 403` |
| `PATCH` | `/api/v1/admin/properties/{id}/moderate` | **اعتماد أو إيقاف أو رفض وحدة سكنية**<br><sub>Approve, pause/unpublish, or flag a property with audit logging</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `id` (path*), `JSON Body` | `200, 400, 401, 403, 404` |
| `GET` | `/api/v1/admin/contracts/versions` | **استعراض إصدارات قوالب العقود القانونية**<br><sub>List all Legal Contract Template Versions (Non-Retroactive Versioning Engine)</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | — | `200, 401, 403` |
| `POST` | `/api/v1/admin/contracts/versions` | **إنشاء إصدار جديد لقالب العقد القانوني (DRAFT)**<br><sub>Create a new Legal Contract Version (DRAFT or immediately published with effectiveFrom)</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `JSON Body` | `201, 400, 401, 403` |
| `PATCH` | `/api/v1/admin/contracts/versions/{id}` | **تعديل مسودة إصدار عقد قانوني (DRAFT/SCHEDULED فقط)**<br><sub>Update a DRAFT/SCHEDULED Legal Contract Version (ACTIVE/ARCHIVED versions are immutable)</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `id` (path*), `JSON Body` | `200, 400, 401, 403, 404` |
| `POST` | `/api/v1/admin/contracts/versions/{id}/publish` | **نشر/تفعيل إصدار عقد قانوني للحجوزات الجديدة**<br><sub>Publish or Schedule a Legal Contract Version (applies strictly to new bookings >= effectiveFrom)</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `id` (path*) | `201, 400, 401, 403, 404` |
| `POST` | `/api/v1/admin/contracts/versions/{id}/archive` | **أرشفة إصدار عقد قانوني**<br><sub>Archive a Legal Contract Version without affecting existing signed contracts</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `id` (path*) | `201, 400, 401, 403, 404` |
| `GET` | `/api/v1/admin/kpis` | **مؤشرات الأداء التنفيذية الحية (KPIs)**<br><sub>Get real-time platform KPIs, active escrow volume, revenue, and open disputes</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | — | `200, 401, 403` |
| `GET` | `/api/v1/admin/users` | **قائمة جميع المستخدمين مع الفلترة والبحث**<br><sub>List all users with KYC status, trust score, and wallet balances</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `search` (query), `q` (query) | `200, 400, 401, 403` |
| `GET` | `/api/v1/admin/users/{id}/dossier` | **الملف الشامل 360° للمستخدم (هوية، وثائق، محفظة، حجوزات، نزاعات)**<br><sub>Get comprehensive 360° admin user dossier (identity, KYC media, wallet, properties, bookings, disputes, audit logs)</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `id` (path*) | `200, 400, 401, 403, 404` |
| `GET` | `/api/v1/admin/lookup` | **البحث الإداري والجنائي الشامل عبر كامل المنصة**<br><sub>Unified admin global lookup across Users, Bookings, Disputes/Police Reports, and SHA-256 Hashes</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `q` (query), `search` (query) | `200, 400, 401, 403` |
| `GET` | `/api/v1/admin/staff` | **قائمة فريق الإدارة والرتب الصلاحيات**<br><sub>List all Super Admin & RBAC Governance staff accounts</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | — | `200, 401, 403` |
| `POST` | `/api/v1/admin/staff` | **تعيين أو ترقية موظف إداري برتبة وصلاحيات محددة**<br><sub>Provision or promote an Admin Staff member with explicit adminRoleTier</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `JSON Body` | `201, 400, 401, 403` |
| `PATCH` | `/api/v1/admin/users/{id}/status` | **تحديث حوكمة مستخدم (تفعيل/إيقاف/اعتماد KYC/نقاط الثقة)**<br><sub>Ban/suspend, activate, verify KYC, or update role for a user</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `id` (path*), `JSON Body` | `200, 400, 401, 403, 404` |
| `PATCH` | `/api/v1/admin/staff/{id}/role` | **تعديل رتبة أو صلاحيات أحد أفراد الطاقم الإداري**<br><sub>Update staff member role, tier, or granular admin permissions</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `id` (path*), `JSON Body` | `200, 400, 401, 403, 404` |
| `DELETE` | `/api/v1/admin/users/{id}` | **تعطيل/أرشفة حساب مستخدم إدارياً (Soft Deactivate)**<br><sub>Soft-deactivate user account from Super Admin Control Center</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `id` (path*) | `200, 400, 401, 403, 404` |
| `GET` | `/api/v1/admin/financial-config` | **استعراض إعدادات السياسة المالية والعمولات (إداري)**<br><sub>Get active Platform Financial Configuration and Commission Rules</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | — | `200, 401, 403` |
| `PUT` | `/api/v1/admin/financial-config` | **تحديث السياسات المالية والعمولات وحدود التأمين**<br><sub>Update Platform Financial Configuration (Commission, Deposit, CSR, Penalties)</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `JSON Body` | `200, 400, 401, 403` |
| `GET` | `/api/v1/admin/coupons` | **قائمة جميع كوبونات الخصم وإحصائيات استخدامها**<br><sub>List all Promo Coupons with usage and validity stats</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | — | `200, 401, 403` |
| `POST` | `/api/v1/admin/coupons` | **إنشاء كوبون خصم جديد (مموّل من عمولة المنصة)**<br><sub>Create a new Promo Coupon funded from platform commission</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `JSON Body` | `201, 400, 401, 403` |
| `PATCH` | `/api/v1/admin/coupons/{id}` | **تعديل كوبون خصم (القيمة، الحد الأقصى، أو التفعيل)**<br><sub>Update Promo Coupon status, limits, or dates</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `id` (path*), `JSON Body` | `200, 400, 401, 403, 404` |
| `DELETE` | `/api/v1/admin/coupons/{id}` | **حذف كوبون خصم**<br><sub>Delete a Promo Coupon</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `id` (path*) | `200, 400, 401, 403, 404` |
| `POST` | `/api/v1/admin/notifications/broadcast` | **بث إشعار جماعي لجميع المستخدمين أو فئة مستهدفة**<br><sub>Broadcast an announcement notification to all platform users, or specific roles (All, Guests, Hosts)</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `JSON Body` | `201, 400, 401, 403` |
| `POST` | `/api/v1/admin/notifications/direct` | **إرسال إشعار إداري مباشر 1-on-1 لمستخدم محدد**<br><sub>Send a targeted 1-on-1 direct message / system notification to a specific user</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `JSON Body` | `201, 400, 401, 403` |
| `GET` | `/api/v1/admin/disputes` | **قائمة النزاعات المفتوحة والمغلقة مع الفلترة**<br><sub>List open and resolved disputes with live camera evidence URLs, filterable by SHA-256 hash or Police Report Number</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `search` (query), `q` (query) | `200, 400, 401, 403` |
| `GET` | `/api/v1/admin/contracts` | **قائمة جميع العقود الرقمية الموقعة وبصماتها SHA-256**<br><sub>List all Digital Contracts with SHA-256 hashes and signature digests, filterable by hash prefix/full hash or party</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `search` (query), `q` (query) | `200, 400, 401, 403` |
| `GET` | `/api/v1/admin/disputes/{id}` | **تفاصيل ملف نزاع واحد لصفحة التحكيم**<br><sub>Get full single dispute or deposit claim case details for dedicated arbitration view</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `id` (path*) | `200, 400, 401, 403, 404` |
| `PATCH` | `/api/v1/admin/disputes/{id}/resolve` | **إصدار حكم تحكيمي ملزم ومقفل مالياً في نزاع**<br><sub>1-Click binding arbitration (FULL_REFUND_TO_GUEST, RELEASE_TO_HOST, SPLIT_50_50) settling frozen funds in LedgerEntry</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `id` (path*), `JSON Body` | `200, 400, 401, 403, 404` |
| `GET` | `/api/v1/admin/finances/ledger` | **مراجعة دفتر الأستاذ المزدوج والخزينة وطلبات السحب**<br><sub>Audit Double-Entry LedgerEntry rows and Host PayoutRequests (InstaPay / Vodafone Cash)</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | — | `200, 401, 403` |
| `GET` | `/api/v1/admin/payouts` | **قائمة جميع طلبات سحب أرباح المضيفين**<br><sub>List all host payout requests with their statuses and details</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | — | `200, 401, 403` |
| `PATCH` | `/api/v1/admin/payouts/{id}/approve` | **اعتماد طلب سحب أرباح مضيف وتوثيق مرجع التحويل**<br><sub>Approve host payout request, record transactionRef/receipt, and increment withdrawnBalance</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `id` (path*), `JSON Body` | `200, 400, 401, 403, 404` |
| `PATCH` | `/api/v1/admin/payouts/{id}/reject` | **رفض طلب سحب أرباح وإعادة المبلغ لمحفظة المضيف**<br><sub>Reject host payout request and auto-refund funds back to host available wallet balance</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `id` (path*), `JSON Body` | `200, 400, 401, 403, 404` |
| `GET` | `/api/v1/admin/deposits/claims` | **قائمة مطالبات التلفيات على مبالغ التأمين**<br><sub>List all security deposit damage claims filed by hosts</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | — | `200, 401, 403` |
| `PATCH` | `/api/v1/admin/deposits/claims/{id}/resolve` | **الفصل في مطالبة تلفيات على مبلغ التأمين**<br><sub>Resolve security deposit damage claim (award host, partial settlement, or refund guest)</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `id` (path*), `JSON Body` | `200, 400, 401, 403, 404` |
| `GET` | `/api/v1/admin/deposits` | **قائمة طلبات شحن/إيداع المحافظ**<br><sub>List all wallet deposit requests awaiting or completed by finance admin</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | — | `200, 401, 403` |
| `PATCH` | `/api/v1/admin/deposits/{id}/approve` | **اعتماد طلب إيداع وإضافة الرصيد لمحفظة المستخدم**<br><sub>Approve wallet deposit request, credit user availableWalletBalance, and log ledger/audit entries</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `id` (path*), `JSON Body` | `200, 400, 401, 403, 404` |
| `PATCH` | `/api/v1/admin/deposits/{id}/reject` | **رفض طلب إيداع محفظة بدون تعديل الرصيد**<br><sub>Reject wallet deposit request without modifying balance and log decision</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `id` (path*), `JSON Body` | `200, 400, 401, 403, 404` |
| `GET` | `/api/v1/admin/inquiries/flagged` | **قائمة رسائل الشات المحجوبة لمحاولة التواصل الخارجي**<br><sub>List pre-booking chat messages blocked by the Egyptian Phone & WhatsApp Regex Firewall</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | — | `200, 401, 403` |
| `GET` | `/api/v1/admin/inquiries/thread` | **سياق المحادثة الكامل للإدارة الرقابية**<br><sub>Get full inquiry conversation thread context for admin moderation</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `propertyId` (query*), `senderId` (query), `guestId` (query), `receiverId` (query) | `200, 400, 401, 403` |
| `PATCH` | `/api/v1/admin/inquiries/flagged/{id}/action` | **اتخاذ إجراء رقابي على تنبيه محادثة محظورة**<br><sub>Take moderation action on a flagged inquiry/comment alert (review, dismiss, warn user, suspend user or listing)</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | `id` (path*), `JSON Body` | `200, 400, 401, 403, 404` |
| `GET` | `/api/v1/admin/audit-logs` | **سجلات التدقيق الرقابي غير القابلة للتعديل (AuditLog)**<br><sub>List immutable AuditLog records across modules</sub> | 🔒 Bearer (ADMIN) | `member_6_admin_governance` | — | `200, 401, 403` |

