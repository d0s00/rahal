> 🤖 **AI-Tutor Context Block**
> - **File:** `presentation/02_VIDEO_WALKTHROUGH_SCRIPTS.md`
> - **Project:** **Rahal (رحال)** — University Student & Expat Housing Platform (Academic Edition).
> - **Scope:** Complete 5-Episode Video Walkthrough Production Kit (Storyboards, Scene-by-Scene Visual Cues, Exact Arabic Voiceover Scripts) paired with `01_INTERACTIVE_PRESENTATION.html` and `../diagrams/`.
> - **Relation to Project:** Pairs directly with `presentation/01_INTERACTIVE_PRESENTATION.html` and the unified diagrams in `diagrams/`.

# 🎬 سكريبتات فيديوهات الشرح الكاملة ودليل تسجيل البريزنتيشن (Video Walkthrough Kit)

> **💡 كيف تستخدم هذا الملف؟**
> 1. افتح البريزنتيشن التفاعلي الجاهز في المتصفح: `presentation/01_INTERACTIVE_PRESENTATION.html` (يدعم التشغيل التلقائي كفيديو، وكلام المتحدث Notes، وملء الشاشة!).
> 2. شغّل المشروع بـ `start-rahal.bat` لتسجيل الشاشات الحية.
> 3. سجّل شاشتك مجاناً بـ **OBS Studio** أو **Windows Snipping Tool (Win + Shift + R)** أو **Xbox Game Bar (Win + G)** واقرأ السكريبتات الـ 5 التالية بالضبط — ستخرج بسلسلة فيديوهات تعليمية احترافية تشرح المشروع من الصفر للاحتراف!

---

## 🎥 الفيديو 1 (3 دقائق): فكرة "رحال" والعرض الحي للتطبيق (Pitch & Live Demo)

| التوقيت | ماذا يظهر على الشاشة؟ (Visual Cue) | الكلام الصوتي (Voiceover Script باللهجة الواضحة) |
|---|---|---|
| **0:00 – 0:30** | شريحة 1 و 2 من `01_INTERACTIVE_PRESENTATION.html` | *"أهلاً بكم! لو أنت طالب جاي من محافظة تانية تمتحن في جامعة برج العرب التكنولوجية، أو أم مسافرة القاهرة مع ابنها لمستشفى 57357، دايماً بتواجه نفس الكابوس: سماسرة فيسبوك، نصب عربون، مفيش عقد، ومفيش أمان! عشان كده بنينا مشروع تخرجنا **رحال (Rahal)**."* |
| **0:30 – 1:15** | فتح التطبيق على `localhost:8080` كـ `guest.demo@example.com` ← البحث عن وحدة وفتح الخريطة | *"شوف هنا أول ما الطالب بيدخل: بيختار الجامعة أو المستشفى القريبة منه، وبيشوف كل الوحدات الموثّقة. لاحظ الخريطة: مرسوم عليها **دائرة زرقاء 500 متر** بتخفي مكان الشقة الحقيقي، والعنوان الدقيق متشفر بـ AES-256 عشان خصوصية المالك."* |
| **1:15 – 1:50** | فتح الشات وكتابة رقم تليفون `01012345678` ثم `زيرو عشرة` | *"ولو حاول حد يبعت رقم تليفون في الشات عشان يتفق بره المنصة ويضيع الضمان، نظام `ChatSanitizer` بيوقفه فوراً — حتى لو كتبه بالحروف!"* |
| **1:50 – 2:30** | حجز الوحدة بكوبون `RAHAL50` ← التبديل لحساب المضيف `host.cairo@example.com` ← قبول الحجز ← فتح العقد PDF | *"بمجرد ما الضيف يحجز، الأيام بتتقفل 30 دقيقة والفلوس بتتجمد في محفظة الضمان (Escrow). ولما المضيف يوافق، بيتولد **عقد إيجار قانوني رسمي PDF عربي** بقانون 4 لسنة 1996 وبصمة SHA-256، وبيتفتح العنوان الدقيق، ولحظة استلام المفتاح بتتوثق بـ **QR Code حي**!"* |
| **2:30 – 3:00** | فتح `VerificationCenterScreen` + لوحة الأدمن `admin.demo@example.com` | *"وأي جهة تقدر ترفع ملف الـ PDF في مركز التحقق وتتأكد إن مفيش حرف اتزور فيه. وده كله تحت إشراف لوحة إدارة بـ 4 رتب و 8 صلاحيات!"* |

---

## 🎥 الفيديو 2 (5 دقائق): إزاي الكود شغال من أول ضغطة زر لحد قاعدة البيانات؟ (Architecture Walkthrough)

| التوقيت | ماذا يظهر على الشاشة؟ | الكلام الصوتي |
|---|---|---|
| **0:00 – 1:00** | صورة `diagrams/infographic_01_system_architecture.jpg` | *"المشروع متقسم لـ 3 أجزاء رئيسية بس: تطبيق **Flutter** بيشتغل Android و Web و Windows، سيرفر **NestJS** على بورت 3000، وقاعدة بيانات **PostgreSQL** جواها 20 جدول بنديرهم بـ **Prisma ORM**."* |
| **1:00 – 2:30** | صورة `diagrams/infographic_02_6_member_architecture.jpg` + فتح مجلدات `lib/modules/` و `backend/src/modules/` في VS Code | *"أحلى حاجة في تنظيم الكود إنك مش هتتوه أبداً! الـ 6 أعضاء متقسمين نفس الأسماء المتوازنة بالظبط (`16%–17.9%` لكل عضو) في Flutter وفي Backend: من `member_1_auth_kyc_notifications` لحد `member_6_admin_governance`. وجوه كل موديول في Flutter هتلاقي 3 مجلدات بس: `presentation` للشاشات، `logic` للـ Cubit، و `data` للـ API والـ Models."* |
| **2:30 – 4:00** | فتح `lib/main.dart` ثم `lib/core/network/dio_client.dart` ثم `backend/src/main.ts` | *"أي ضغطة زر في التطبيق بتمشي في خط مستقيم: الشاشة تكلم الـ Cubit ← الـ Cubit يكلم الـ Repository ← الـ Repository يبعت بـ `DioClient` اللي بيحط الـ JWT Token أوتوماتيك ← السيرفر يستقبله في `ValidationPipe` ثم `JwtAuthGuard` ← الـ Controller يبعته للـ Service ← والـ Service تحفظه في PostgreSQL بـ Prisma وترد بـ JSON."* |
| **4:00 – 5:00** | فتح `http://localhost:3000/api/v1/docs` (Swagger) | *"ومش لازم تحفظ الـ APIs! افتح `/api/v1/docs` هتلاقي Swagger موثّق كل الـ Endpoints وتقدر تجربها مباشرة من المتصفح."* |

---

## 🎥 الفيديو 3 (6 دقائق): جولة سريعة على الـ 6 موديولات (6-Member Code Tour)

- **الدقيقة 1 (`member_1_auth_kyc_notifications`):** افتح `login_screen.dart` و `kyc_wizard_screen.dart` و `notifications_screen.dart` و `auth_kyc_notifications.service.ts` — اشرح `scrypt`، Google Sign-In، خوارزمية الرقم القومي الـ 14 رقم في `EgyptianNationalIdParser`، والـ Optimistic UI + Polling كل 20ث للإشعارات.
- **الدقيقة 2 (`member_2_properties_discovery`):** افتح `home_screen.dart` و `safe_zone_map_widget.dart` و `properties_discovery_cubit.dart` — اشرح `_requestToken` لمنع تداخل البحث السريع ودائرة الـ 500م.
- **الدقيقة 3 (`member_3_bookings_engine`):** افتح `booking_request_screen.dart` و `bookings_engine.service.ts` — اشرح قفل الـ 30 دقيقة (`Soft-Lock`) ومجدول التحرير الذاتي (`BookingLifecycleSchedulerService` بـ `setInterval` بدون Redis/BullMQ) وحساب العمولة وكوبون `RAHAL50`.
- **الدقيقة 4 (`member_4_host_contracts_handover`):** افتح `add_property_screen.dart`, `sanitized_chat_widget.dart`, `live_qr_handover_screen.dart`, و `arabic-pdf-renderer.ts` — اشرح تعقيم الشات ضد تسريب الأرقام، توليد عقد PDF العربي (قانون 4/1996)، ومصافحة الـ QR/OTP.
- **الدقيقة 5 (`member_5_wallet_disputes_verify`):** افتح `wallet_hub_screen.dart`, `verification_center_screen.dart`, و `wallet_disputes_verify.service.ts` — اشرح الـ Escrow، طلبات الشحن بالإيصال، السحب بـ InstaPay، ملف محضر الشرطة PDF، وفحص بصمة الـ SHA-256.
- **الدقيقة 6 (`member_6_admin_governance`):** افتح `admin_dashboard_screen.dart`, `admin_user_dossier_screen.dart`, و `AdminRoleGuard` — اشرح الـ 4 رتب والـ 8 صلاحيات، ملف المراقبة 360°، وبث الإشعارات وسجل التدقيق `AuditLog`.

---

## 🎥 الفيديو 4 (4 دقائق): الأمان والتشفير في رحال (Security Deep Dive)

- اعرض صورة `diagrams/infographic_04_security_layers_shield.jpg` واشرح الـ 7 طبقات واحدة بواحدة، وافتح `backend/src/common/config/env.validation.ts` و `android/app/src/main/res/xml/network_security_config.xml` وشغّل أمام الكاميرا `cd backend; npx jest` لتظهر الاختبارات الأمنية الـ 3 (11 اختباراً) ناجحة باللون الأخضر!

---

## 🎥 الفيديو 5 (5 دقائق): إزاي أي مبتدئ يعدّل ويصلّح في المشروع بنفسه؟ (Hands-On Editing Tutorial)

- افتح ملف `08_EDITING_AND_DEBUGGING_GUIDE.md` ونفّذ 3 تعديلات حية قصيرة على الشاشة:
  1. تغيير لون أو نص في `app_theme.dart` أو شاشة في `presentation/` وعمل Hot Reload (`r`).
  2. تتبع خطأ في Network من رسالة `ErrorInterceptor` إلى الـ Backend Controller.
  3. تشغيل `flutter analyze` و `npm run build` و `npx jest` للتأكد أن تعديلك سليم 100%!
