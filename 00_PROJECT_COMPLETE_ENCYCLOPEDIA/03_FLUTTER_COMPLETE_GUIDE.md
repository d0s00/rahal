# 📱 الدليل الشامل لتطبيق Flutter وإدارة الحالة (`60 Dart Files • 11 Cubits`)

> **🖼️ المخطط المرجعي:** `diagrams/09_flutter_clean_architecture.png`

---

## 🚀 1. تسلسل إقلاع التطبيق (`lib/main.dart`)
1. `WidgetsFlutterBinding.ensureInitialized()` لتهيئة Platform Channels قبل الدوال الـ `async`.
2. **ثلاثية الحماية ضد الانهيار:** `FlutterError.onError` + `PlatformDispatcher.instance.onError` + `ErrorWidget.builder` (بطاقة خطأ عربية أنيقة بدل الشاشة الحمراء).
3. `await CacheHelper.init()` (تهيئة `SharedPreferences` + قراءة JWT المشفر من `FlutterSecureStorage` وترحيل أي توكن قديم تلقائياً).
4. `await FirebaseBootstrap.initSafely()` لتهيئة Firebase الاختيارية (`firebase_options.dart`) داخل `try/catch` آمن.
5. حقن `DioClient` واحد + **11 Repository** (`MultiRepositoryProvider`) + **11 Cubit** (`MultiBlocProvider`)، وربط `_dioClient.onUnauthorized = _authCubit.forceLogout`، وتشغيل `MetaCubit.loadMetaOptions()` و `AuthCubit.checkSession()`، وإغلاق كل الـ 11 Cubit في `dispose()`.
6. **`_AuthGate` (`BlocConsumer<AuthCubit, AuthState>` + `WidgetsBindingObserver`):**
   - يحدّث البروفايل والإشعارات صامتاً عند عودة التطبيق من الخلفية (`resumed`).
   - يضع **`ValueKey(state.user.id)`** على `MainLayout` لإعادة بنائها نظيفة عند تبديل الحساب، ويصفّر **7 Cubits** عند `AuthUnauthenticated` لمنع تسرب بيانات مستخدم سابق!

---

## 🧠 2. إدارة الحالة: جميع الـ 11 Cubit والدفاعات الستة (`flutter_bloc`)

نعتمد **آلة حالات خماسية (`Initial / Loading / Success / Empty / Error`)** بـ Dart 3 **`sealed class`**، مع استخدام `BlocBuilder` (12 موضعاً للرسم)، `BlocListener` (1 موضع لرد الفعل)، `BlocConsumer` (9 مواضع للاثنين معاً)، `context.read` داخل الأزرار، و `context.watch` داخل `build()`.

| # | الـ Cubit | الموديول | أبرز ميزة هندسية بداخله |
|---|---|---|---|
| 1–4 | `AuthCubit`, `DemoAccountsCubit`, `KycCubit`, `NotificationCubit` | `member_1_auth_kyc_notifications` | حفظ مشفر في Keystore + إبطال سيرفر عند الخروج + Polling كل 20ث + **Optimistic UI مع Rollback** |
| 5–6 | `PropertyCubit`, `MetaCubit` | `member_2_properties_discovery` | عدّاد `_requestToken` لتجاهل ردود البحث المتأخرة + جلب المعالم والمحافظات عند الإقلاع |
| 7 | `BookingCubit` | `member_3_bookings_engine` | قفل `_isSubmitting` لمنع النقر المزدوج على الحجز والتمديد والإلغاء |
| 8–9 | `HostCubit`, `InquiryCubit` | `member_4_host_contracts_handover` | `_runMutation` تحافظ على الشاشة عند فشل إجراء فرعي + شات صامت بلا وميض |
| 10 | `WalletCubit` | `member_5_wallet_disputes_verify` | تحميل متوازٍ `Future.wait` للمحفظة والإعدادات المالية + فحص نطاق الشحن/السحب |
| 11 | `AdminCubit` | `member_6_admin_governance` | تحميل متوازٍ ذكي لـ **14 استدعاء** يتخطى تلقائياً المسارات غير المصرح بها لرتبة المشرف لمنع `403`! |

> **الدفاعات الـ 6 لحماية الذاكرة والتزامن:** `@override emit` مع `!isClosed` في كل Cubit • إغلاق الـ 11 Cubit والمؤقتات في `dispose()/close()` • `_requestToken` ضد سباق البحث • أقفال `_isSubmitting/_isMutating` • تصفير 7 Cubits + `ValueKey(user.id)` عند الخروج • استعادة الحالة السابقة عند أخطاء الإجراءات (`isActionError`).

---

## 🌳 3. خريطة كل الـ 60 ملف Dart في `flutter_rahal/rahal/lib/`

### أ) الجذر والنواة المشتركة (`18` ملفاً: `main.dart`, `firebase_options.dart`, `lib/core/`)
- **`config/firebase_bootstrap.dart`:** تهيئة آمنة لـ Firebase.
- **`guards/role_guard.dart`:** `RoleGuardWidget` (حماية UX للأدوار والصلاحيات الـ 8) + `UnauthorizedScreen` (عدّاد 4 ثوانٍ).
- **`network/dio_client.dart`:** `ApiConstants` + `DioClient` بـ 3 Interceptors (**USB Auto-Fallback** من `10.0.2.2` إلى `127.0.0.1` + `AuthInterceptor` بحماية سباق 401 + `ErrorInterceptor` العربي).
- **`routing/app_router.dart`:** **21 مساراً مسمّى** (`/`, `/search`, `/auth`, `/register`, `/checkout`, `/bookings`, `/bookings/:id/active`, `/qr`, `/wallet`, `/kyc`, `/notifications`, `/profile`, `/host/dashboard`, `/host/add-property`, `/properties/:id`, `/admin/dashboard`, `/admin/disputes/:id`, `/admin/users/:id`, `/verify`, `/users/:id`, `/unauthorized`) + **4 محملات Deep Link** (`_Remote*Loader`).
- **`storage/cache_helper.dart`:** `FlutterSecureStorage` للتوكن + `SharedPreferences` للوصف.
- **`theme/app_theme.dart`:** نظام Material 3 (`#0284C7` Sky، خط `Cairo`، ظلال وزوايا موحدة).
- **`utils/` (4 ملفات):** `app_helpers.dart` (`ArabicSearchHelper`, `ChatSanitizer` كاشف الهواتف والأرقام بالحروف, `EgyptianNationalIdParser` للـ 14 رقماً والـ 28 محافظة, `ExternalLauncherHelper`, `SafeNetworkImage` بـ `Bearer`, `LocationService`) + ثلاثية حفظ ومشاركة الـ PDF (`file_saver_helper.dart`, `file_saver_io.dart`, `file_saver_web.dart`).
- **`widgets/` (6 ملفات):** `main_layout.dart` (تجاوب `800px` + `IndexedStack` + هيدر زجاجي)، `qr_camera_scanner_screen.dart`، `rahal_qr_code_widget.dart` (عدّاد 60ث + OTP)، `rahal_ui_components.dart` (10 مكونات قياسية + Shimmer)، `rahal_video_player_widget.dart`، و `safe_zone_map_widget.dart` (خريطة OSM بدائرة **500م** زرقاء قبل الحجز و **120م** خضراء بعده).

### ب) الوحدات الستة المتوازنة (`42` ملفاً في `lib/modules/`)
| الموديول | العدد | الملفات (`data` + `logic` + `presentation`) |
|---|---|---|
| **M1: `member_1_auth_kyc_notifications`** | **9** | `auth_kyc_notifications_{data,cubit}.dart` + 7 شاشات: `login`, `register`, `complete_google_profile`, `kyc_wizard`, `profile`, `public_user_profile`, `notifications`. |
| **M2: `member_2_properties_discovery`** | **6** | `properties_discovery_{data,cubit}.dart` + `home_screen`, `landmark_discovery_search_screen`, `property_details_screen`, `property_widgets`. |
| **M3: `member_3_bookings_engine`** | **6** | `bookings_engine_{data,cubit}.dart` + `booking_request_screen`, `bookings_and_rentals_hub_screen`, `my_bookings_screen`, `booking_widgets`. |
| **M4: `member_4_host_contracts_handover`** | **10** | `host_contracts_handover_{data,cubit}.dart` + `active_stay_hub_screen`, `add_property_screen`, `host_properties_screen`, `host_bookings_screen`, `live_qr_handover_screen`, `sanitized_chat_widget`, `admin_host_moderation_widgets`, `admin_legal_contracts_section`. |
| **M5: `member_5_wallet_disputes_verify`** | **7** | `wallet_disputes_verify_{data,cubit}.dart` + `wallet_hub_screen`, `admin_dispute_detail_screen`, `admin_finance_treasury_widgets`, `verification_center_screen`, `verification_widgets`. |
| **M6: `member_6_admin_governance`** | **4** | `admin_governance_{data,cubit}.dart` + `admin_dashboard_screen` (2,479 سطراً), `admin_user_dossier_screen` (360°). |
