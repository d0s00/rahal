# 🏗️ المعمارية، قرارات التقنية، المكتبات، وتطبيق الويب (`Architecture & Tech Stack`)

> **🖼️ المخططات المرجعية:** `diagrams/01_system_architecture.png` • `diagrams/infographic_01_system_architecture.jpg` • `diagrams/infographic_02_6_member_architecture.jpg`

---

## 🌐 1. المعمارية الشاملة وتطبيق SOLID

يعمل **رحال** بمعمارية **Layered Modular Monolith** متوازنة عبر 6 وحدات متماثلة بين العميل والخادم:
```text
[Flutter: Android / Web :8080 / Windows]  ──(Dio + 3 Interceptors / JSON)──►  [NestJS :3000 /api/v1]
  Presentation ➔ 11 Cubits ➔ 11 Repos                                          Middlewares ➔ ValidationPipe ➔ 5 Guards
                                                                               ➔ 16 Controllers ➔ Services ➔ Prisma Repos
                                                                                           │
                                                                    ┌──────────────────────┴────────────────────┐
                                                                    ▼                                           ▼
                                                       [PostgreSQL 15/16 :5432]                     [DiskStorageService]
                                                       20 Tables • 21 Enums • ACID             uploads/ (Public) vs private_storage/ (403)
```

- **SOLID في كودنا:** **S** (`CacheHelper` للتخزين، `arabic-pdf-renderer.ts` للـ PDF فقط) • **O** (تعديل العمولة وإصدارات العقود عبر البيانات دون كود) • **L** (`OptionalJwtAuthGuard extends JwtAuthGuard` وكل `sealed State`) • **I** (11 Repository و 8 صلاحيات مستقلة) • **D** (حقن Repositories في Cubits و Ports في UseCases).

---

## ⚙️ 2. لماذا اخترنا كل تقنية؟ (ملخص المقارنات)

| التقنية الفعلية | لماذا تفوّقت على المنافسين في "رحال"؟ |
|---|---|
| **Flutter + Dart `^3.13.5`** | كود واحد لـ **Android + Web + Windows**، دعم RTL أصلي 100%، وأداء 60–120 FPS (مقابل React Native أو كودين Native). |
| **`flutter_bloc` (`Cubit ^9.1.1`)** | آلة حالات خماسية صارمة بـ Dart 3 `sealed class` توحّد فريق الـ 6 بدون فوضى `GetX` ولا تعقيد `Bloc Events`. |
| **`Dio ^5.8.0` + `flutter_secure_storage`** | 3 Interceptors مركزية ورفع `MultipartFile` + حفظ التوكن مشفراً بـ Android Keystore/Keychain (مقابل `http` و `SharedPreferences`). |
| **`flutter_map ^8.1.1` (OSM)** | مجاني 100% بلا بطاقة ائتمان، يعمل على الـ 3 منصات، ومثالي لرسم دائرة الخصوصية 500م/120م. |
| **NestJS `^10.3.10` + TypeScript `^5.5.3`** | معمارية Modules + DI + Guards + ValidationPipe + Swagger OpenAPI 3.0 أصلية (مقابل Express غير المنظم). |
| **PostgreSQL + Prisma `^5.17.0`** | معاملات `ACID $transaction` المالية، `Decimal(12,2)`، علاقات 20 جدولاً، مرونة `JSONB`، وحماية 100% من SQLi (مقابل MongoDB/Firestore). |
| **Node `crypto` + `PDFKit ^0.15.0`** | `scrypt` + `AES-256-GCM` + `HMAC-SHA256` + `SHA-256` مدمجة بلا Native Addons + توليد PDF عربي أوفلاين خفيف بدون رام Puppeteer! |

---

## ✂️ 3. لماذا أزلنا التقنيات الثقيلة غير الضرورية؟ (إجابة ذهبية للمناقشة)

| التقنية المُزالة | لماذا أزلناها (Pragmatic Architecture)؟ | البديل النظيف المطبّق فعلياً في الكود |
|---|---|---|
| **Redis / `ioredis` / Redlock** | يضيف نقطة فشل خارجية غير مبررة لحجم النسخة الأكاديمية على Windows. | `TokenRevocationService` (`Map<string, number>` بـ `SHA-256` وتنظيف تلقائي) + قيد `@@unique([propertyId, date])` و `$transaction` في PostgreSQL. |
| **BullMQ** | كان يعتمد على Redis لانتهاء مهلة الـ 30 دقيقة. | `BookingLifecycleSchedulerService` (`setInterval` أصلي في NestJS) + Endpoint يدوي للأدمن. |
| **WebSockets / Socket.io** | تعقيد زائد لتنبيهات لا تحتاج مللي ثانية. | `NotificationCubit.startPolling()` كل 20 ثانية مع `Optimistic UI` و Rollback. |
| **Admin Web منفصل (Next.js)** | يضاعف الكود ولغتين مختلفتين. | لوحة الإدارة (`AdminDashboardScreen`) مدمجة داخل **Flutter Web** (`localhost:8080`, Breakpoint `800px`). |
| **Docker Desktop** | يستهلك راماً ضخماً و WSL2 وقد يتعطل يوم العرض. | مشغّل محلي `start-rahal.bat` (`scripts/start-all.mjs`) مع `.local-infra/postgres/` المحمول. |
| **`firebase-admin` و `aws-sdk`** | مخاطرة تسريب `service-account.json` وحاجة لاشتراك سحابي. | تحقق Google عبر شهادات **x509 العامة** مباشرة + `DiskStorageService` محلي (مع جاهزية متغيرات S3 في `env.validation.ts`). |

---

## 📦 4. جرد كل المكتبات الفعلية والملفات الإعدادية

### أ) الـ Backend (`backend/package.json` — 16 Runtime + 19 Dev)
- **التشغيلية (16):** `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`, `@nestjs/config`, `@nestjs/jwt`, `@nestjs/swagger`, `@prisma/client`, `class-validator`, `class-transformer`, `helmet`, `compression`, `pdfkit`, `qrcode`, `@types/qrcode`, `reflect-metadata`, `rxjs`.
- **التطوير والاختبار (19):** `@nestjs/cli`, `@nestjs/schematics`, `@nestjs/testing`, `typescript`, `ts-node`, `ts-loader`, `tsconfig-paths`, `source-map-support`, `prisma`, `jest`, `ts-jest`, `supertest`, و 7 حزم `@types/*`.

### ب) تطبيق Flutter (`flutter_rahal/rahal/pubspec.yaml` — 22 Runtime + 2 Dev)
- **النواة والحالة والشبكة:** `flutter`, `flutter_localizations`, `flutter_bloc (^9.1.1)`, `dio (^5.8.0)`, `flutter_secure_storage (^11.2.0)`, `shared_preferences (^2.5.2)`, `intl`.
- **الواجهة والخرائط والكاميرا:** `google_fonts` (Cairo), `lucide_icons_flutter`, `shimmer`, `flutter_map`, `latlong2`, `geolocator`, `qr_flutter`, `mobile_scanner`.
- **الوسائط والملفات والمصادقة:** `image_picker`, `video_player`, `path_provider`, `open_filex`, `share_plus`, `url_launcher`, `firebase_core`, `firebase_auth`, `google_sign_in`.
- **التطوير (2):** `flutter_test`, `flutter_lints (^6.0.0)`.

### ج) تطبيق الويب والملفات الإعدادية في المستودع
- **Flutter Web SPA (`:8080`):** يبنيه `start-all.mjs` فقط عند تعديل `lib/` أو `web/` بـ `--no-tree-shake-icons` ويخدمه بلا كاش مع حماية Path Traversal و SPA Fallback، ويستخدم `file_saver_web.dart` لتنزيل الـ PDF عبر `Blob`.
- **أهم الملفات المخفية والإعدادية:** جذر `package.json` (`dev`, `seed`, `build:backend`, `docs:generate`, `docs:verify`, `test:api-e2e`) • `.gitignore` • `.vscode/` • `backend/assets/fonts/arabic-{regular,bold}.ttf` • `android/gradle.properties` (`kotlin.incremental=false` لحل تعارض قرصي C:/D: على Windows) • `android/app/src/main/res/xml/network_security_config.xml` (حظر HTTP غير المشفر عالمياً باستثناء `10.0.2.2`/`127.0.0.1`/`localhost`) • `AndroidManifest.xml` (`allowBackup="false"`, `minSdk >= 23`).
