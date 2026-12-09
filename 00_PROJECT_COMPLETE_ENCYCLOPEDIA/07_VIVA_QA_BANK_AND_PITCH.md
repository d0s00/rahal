# 🏆 سكريبت العرض الافتتاحي وبنك أهم 50 سؤال مناقشة (`Viva Q&A Bank`)

---

## 🎤 أولاً: سكريبت العرض الافتتاحي في 3 دقائق (Elevator Pitch)

> *"السلام عليكم يا دكاترة. نقدم لكم اليوم مشروع تخرجنا **رحال (Rahal)** — المنصة المصرية الموثّقة لسكن طلاب الجامعات المغتربين (مثل جامعة برج العرب التكنولوجية BATU) والمرضى ومرافقي المستشفيات (مثل 57357 وقصر العيني والأورام ومجدي يعقوب).*
>
> *بدل سماسرة فيسبوك ونصب العربون أو أسعار Airbnb الدولارية، بنينا **منظومة ثقة قانونية ومالية متكاملة** من 5 ركائز: (1) توثيق هوية بالرقم القومي الـ 14 رقماً وتبصيمه بـ `HMAC-SHA256`، (2) دائرة خصوصية 500م مموهة قبل الحجز وتشفير العنوان الدقيق بـ `AES-256-GCM`، (3) ضمان مالي `Escrow` ودفتر أستاذ مزدوج `LedgerEntry` مع حصول المضيف على 100% من الإيجار وخصم CSR 35% للمرضى، (4) عقد إلكتروني عربي PDF بقانون 4/1996 وبصمة `SHA-256` قابلة للتحقق المباشر بالملف، و(5) مصافحة استلام ومغادرة حية بـ QR/OTP وشات معقم يمنع تهريب الهواتف.*
>
> *هندسياً، بنينا النظام بـ **Flutter (60 ملف Dart، 11 Cubit)** لـ Android و Web و Windows، وخادم **NestJS + TypeScript (46 ملفاً، 16 Controller، 122 API موثقة بـ Swagger و Postman)** و **PostgreSQL + Prisma (20 جدولاً و 21 Enum و 6 Migrations)**، بتوزيع متوازن 1-إلى-1 بين الأعضاء الستة (`16.0%–17.9%` لكل عضو)، ويعمل محلياً بضغطة زر واحدة بدون Redis أو Docker."*

---

## 🔥 الفئة 1: المشكلة والقيمة المضافة (1 – 7)
1. **الفرق عن Airbnb ودوبيزل؟** — دوبيزل بلا هوية ولا ضمان ولا عقود؛ Airbnb بالدولار ولا يدعم نظام الغرفة/السرير وضوابط النوع (`FEMALES_ONLY`/`FAMILIES_ONLY`) ولا قانون 4/1996 ولا InstaPay ولا خصم CSR 35% ولا ملف محضر الشرطة `SHA-256`.
2. **نموذج الربح؟** — المضيف يأخذ **100%** من سعر الليلة؛ وتُضاف عمولة شفافة (`8%` افتراضياً) وأي كوبون (`RAHAL50`) أو خصم CSR (`35%`) يُخصم من العمولة فقط.
3. **برنامج الـ CSR؟** — الوحدات المعلّمة بـ `isCsrSupported` تأخذ خصم 35% من العمولة وتصدر قسيمة موثقة في `CsrContribution`.
4. **منع التهريب خارج المنصة في الشات؟** — جدار مزدوج (`ChatSanitizer` في Flutter + `inspectInquiryChatMessage` في NestJS) يرصد الأرقام (حتى بالحروف مثل *«زيرو عشرة»*) وواتساب وانستاباي ويسجل تنبيهاً في `admin/inquiries/flagged`.
5. **منع الكاميرات الخفية؟** — تعهد قانوني إلزامي `antiSurveillancePledge` وإفصاح `hasHallCamera` مُدرجان داخل عقد قانون 4/1996.
6. **ما هو `Trust Score`؟** — يبدأ بـ `5.00`؛ المضيف `>= 4.0` ينشر فوريّاً دون انتظار، وينخفض عند الإلغاء المتعسف أو ثبوت النزاع.
7. **التشغيل أوفلاين يوم المناقشة؟** — يعمل 100% محلياً بـ `start-rahal.bat` (الدخول بالبريد/كلمة السر والحسابات التجريبية بلا إنترنت؛ الإنترنت فقط لـ Google Sign-In وبلاطات OSM).

## 🛠️ الفئة 2: التقنيات ولماذا أزلنا Redis و BullMQ و Docker (8 – 18)
8. **لماذا لا يوجد Redis أو BullMQ؟** — قرار هندسي براغماتي (Zero Over-Engineering) لإلغاء نقاط الفشل على Windows: استُبدلا بـ `TokenRevocationService` بالذاكرة (`Map SHA-256` مع `pruneExpired`) و `BookingLifecycleSchedulerService` (`setInterval` + PostgreSQL) مع قابلية ربط Redis مستقبلاً بتغيير كلاس واحد.
9. **لماذا لا يوجد مشروع Next.js منفصل للأدمن؟** — لوحة الأدمن مدمجة في نفس كود **Flutter Web** (`localhost:8080`, Breakpoint `800px`) لتوحيد الموديلات ومنع التكرار.
10. **لماذا لم نستخدم Docker؟** — يستهلك راماً ضخماً و WSL2 وقد يتعطل بالقاعة؛ البديل `.local-infra/postgres/` المحمول + `scripts/start-all.mjs` (مع تنظيف `postmaster.pid` التالف تلقائياً).
11. **لماذا NestJS + TypeScript بدل Express؟** — معمارية Modules + DI + Guards + ValidationPipe + Swagger أصلية تتطابق 1-إلى-1 مع فريق الـ 6.
12. **لماذا PostgreSQL + Prisma بدل MongoDB؟** — معاملات `ACID $transaction` المالية، `Decimal(12,2)`، 20 جدولاً مترابطاً، حماية SQLi 100%، مع `JSONB` للقطات العقود.
13. **لماذا Flutter + Cubit بدل GetX أو Provider؟** — 3 منصات بكود واحد ودعم RTL تام، و `Cubit` بآلة حالات خماسية موحدة بدون فوضى `GetX` أو تناقض `ChangeNotifier`.
14. **لماذا `flutter_map` بدل Google Maps؟** — مجاني 100% بلا بطاقة ائتمان، يعمل على الـ 3 منصات، ويرسم دوائر 500م/120م بدقة.
15. **لماذا `PDFKit` بدل Puppeteer؟** — خفيف جداً، يعمل أوفلاين بالخطوط المدمجة بدون 400MB رام أو Chromium.
16. **لماذا لا يوجد `firebase-admin` في الباك إند؟** — تحقق مباشر من Firebase ID Token عبر **شهادات Google x509 العامة** في `FirebaseAuthVerifierService` دون خطر تسريب مفتاح خاص!
17. **لماذا `scrypt` بدل `SHA-256` أو `bcrypt`؟** — Memory-Hard ومدمجة في Node.js بلا Native Addons مع ملح عشوائي 16 بايت و `timingSafeEqual`.
18. **هل تستخدمون WebSockets؟ (فخ!)** — لا! نستخدم HTTP Polling كل 20 ثانية في `NotificationCubit` مع `Optimistic UI` وإلغاء المؤقت عند الخروج.

## 🏗️ الفئة 3: المعمارية، Flutter، والـ 122 API (19 – 32)
19. **لماذا Modular Monolith مش Microservices؟** — معاملات ذرية محلية بلا تعقيد Distributed Transactions مع 6 وحدات معزولة خالية من الدورات (`Acyclic`) قابلة للفصل مستقبلاً.
20. **توزيع الفريق الـ 6؟** — متوازن `16.0%–17.9%` لكل عضو بمجلد متطابق الاسم في Flutter و Backend (60 Dart + 46 TS).
21. **حفظ الـ PDF على Android و Web معاً؟** — Conditional Export في `file_saver_helper.dart` يختار تلقائياً `file_saver_io.dart` (`path_provider` + `open_filex`) أو `file_saver_web.dart` (`Blob`).
22. **لماذا `WidgetsFlutterBinding.ensureInitialized()`؟** — لتهيئة Platform Channels قبل `await CacheHelper.init()` و `FirebaseBootstrap.initSafely()`.
23. **منع الشاشة الحمراء في Flutter؟** — ثلاثية `FlutterError.onError` + `PlatformDispatcher.instance.onError` + `ErrorWidget.builder` العربي في `main.dart`.
24. **الفرق بين `BlocBuilder` و `BlocListener` و `BlocConsumer`؟** — Builder للرسم فقط، Listener لرد فعل لمرة واحدة (SnackBar/Navigation)، Consumer للاثنين معاً (مثل `_AuthGate`).
25. **الفرق بين `context.read` و `context.watch`؟** — `read` مرة واحدة داخل الأزرار، `watch` يستمع للتغييرات داخل `build()`.
26. **منع `Memory Leaks` وسباق البحث وتبديل الحساب؟** — فحص `!isClosed` قبل كل `emit`، إغلاق الـ 11 Cubit في `dispose()`، عدّاد `_requestToken` في `PropertyCubit`، تصفير 7 Cubits + `ValueKey(user.id)` على `MainLayout` عند الخروج!
27. **اتصال هاتف USB مقابل Emulator؟** — USB Auto-Fallback في `DioClient`: يبدّل تلقائياً من `10.0.2.2:3000` إلى `127.0.0.1:3000` (`adb reverse`).
28. **تحميل لوحة الأدمن حسب صلاحية الموظف؟** — `AdminCubit.loadDashboard()` يفحص `hasAdminPermission` قبل كل واحد من الـ 14 استدعاء داخل `Future.wait` لمنع `403`.
29. **تطابق توثيق الـ 122 API مع الكود؟** — `npm run docs:generate` يولّد OpenAPI و Postman مباشرة من الـ Controllers، و `npm run docs:verify` يتحقق من تطابق `122/122` (`0 Undocumented`).
30. **منع Mass Assignment؟** — `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })` يرفض أي حقل دخيل بـ `400`.
31. **توحيد الأخطاء؟** — `GlobalExceptionFilter` يحوّل أخطاء النطاق و `class-validator` و Prisma (`P2002/P2025/P2034`) لغلاف موحد `{statusCode, errorCode, messageAr, messageEn}`.
32. **لو غادر الضيف ولم يتجاوب المضيف؟** — `POST /bookings/:id/unilateral-checkout` يبدأ نافذة فحص تلقائية **120 دقيقة** قبل رد التأمين تلقائياً.

## 🗄️ الفئة 4: قاعدة البيانات والأمان والاختبارات (33 – 43)
33. **منع Double Booking بدون Redis؟** — قيد فريد `@@unique([propertyId, date])` في PostgreSQL + `prisma.$transaction` ➔ الطلب الثاني يأخذ `409 Conflict`.
34. **لماذا `Decimal(12,2)` مش `Float`؟** — لتفادي أخطاء IEEE 754 (`0.1 + 0.2 !== 0.3`) في الأرصدة المالية.
35. **فائدة `LedgerEntry` مع وجود أرصدة في `User`؟** — `User` للعرض السريع، و `LedgerEntry` دفتر أستاذ غير قابل للحذف (`DEBIT/CREDIT` + `balanceAfterEgp`) للمراجعة القانونية.
36. **لو تغير السعر أو العقد بعد الحجز؟** — العقود القديمة محمية بلقطات ثابتة (`nightlyPriceSnapshot`, `legalTermsSnapshot`) ومحرك `ContractTemplate` غير رجعي.
37. **لو لم يرد المضيف على طلب الحجز؟** — ينتهي قفل الـ 30 دقيقة فيحرره `BookingLifecycleSchedulerService` تلقائياً ويرد 100% من المال.
38. **الفرق بين `AES-256-GCM` و `HMAC-SHA256` و `SHA-256`؟** — `AES-256-GCM` تشفير قابل للفك مع AuthTag (للعنوان)، `HMAC-SHA256 + Pepper` تبصيم أحادي للرقم القومي، `SHA-256` بصمة كشف التزوير للعقود والأدلة.
39. **كشف تزوير العقد PDF أو صور الأدلة؟** — رفع الملف على `/verification/verify-file` يحسب `SHA-256` للبايتات الحية؛ تغيير بايت واحد يُظهر `TAMPERED_OR_UNKNOWN`.
40. **حماية ملفات KYC وأدلة النزاعات؟** — معزولة في `private_storage/`، و `/uploads/evidence` محجوب بـ `403`، مع فحص **Magic Bytes** وحظر `SVG` وفحص ملكية BOLA.
41. **الفرق بين `seed.ts` و `seed.demo.ts`؟** — `seed.ts` آمن للإنتاج (صفر مستخدمين)، و `seed.demo.ts` ينتحر تلقائياً بـ `process.exit(1)` في الإنتاج.
42. **الاختبارات الآلية المنفذة؟** — **3 Jest Suites (11 اختباراً ناجحاً 100%)** + **`npm run docs:verify` (122/122)** + **`npm run test:api-e2e` (20 E2E)** + `npm run build` + `flutter analyze`.
43. **التطوير المستقبلي؟** — تفعيل Paymob الإنتاجي (`X-Paymob-Hmac` و `rawBody` جاهزان)، تخزين S3/R2، AI OCR/Liveness حقيقي، FCM Push، ومشاركة إبطال التوكن عبر Redis عند التوسع Multi-Instance.

## 🎯 الفئة 5: فخاخ سطور الكود الحقيقية — "افتح لي الملف وورّيني!" (44 – 50)
44. **التحقق من الرقم القومي الـ 14 رقماً:** `lib/core/utils/app_helpers.dart` (`EgyptianNationalIdParser`) و `member_1_auth_kyc_notifications/auth_kyc_notifications.service.ts` (`VerifyLiveKycUseCase`).
45. **حظر الوصول العام لأدلة النزاعات (`403`):** `backend/src/main.ts` سطور `62–69` + `DiskStorageService` في `common/storage/storage.module.ts`.
46. **حساب صافي المضيف 100% وخصم CSR 35%:** `backend/src/common/constants/platform.constants.ts` و `member_3_bookings_engine/bookings_engine.service.ts`.
47. **تحول دائرة 500م إلى 120م:** `lib/core/widgets/safe_zone_map_widget.dart` (`radius: unlocked ? 120 : 500`).
48. **إبطال الـ JWT بدون Redis:** `backend/src/common/security/token-revocation.service.ts` + `auth.guards.ts` + `token-revocation.service.spec.ts`.
49. **تحرير قفل الـ 30 دقيقة بدون BullMQ:** `BookingLifecycleSchedulerService` في `member_3_bookings_engine/bookings_engine.service.ts`.
50. **ربط الحروف العربية في PDFKit:** `backend/src/common/pdf/arabic-pdf-renderer.ts` (`tokenizeBidiRuns`) + الخطوط في `backend/assets/fonts/`.
