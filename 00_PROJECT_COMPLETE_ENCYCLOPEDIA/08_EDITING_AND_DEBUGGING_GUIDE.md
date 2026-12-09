# 🔧 كتيّب التعديل السريع وإصلاح الأخطاء (`Editing & Debugging Cookbook`)

---

## 🗺️ 1. قاعدة الـ 10 ثواني للوصول لأي ملف

- **تسجيل دخول / بروفايل / Google / KYC / إشعارات** ➔ `member_1_auth_kyc_notifications`
- **رئيسية / بحث / خريطة 500م / تفاصيل شقة / تعليقات / Meta** ➔ `member_2_properties_discovery`
- **طلب حجز / قفل 30د / كوبونات / حجوزاتي** ➔ `member_3_bookings_engine`
- **شاشات المضيف / شات معقم / إقامة نشطة / عقد PDF / QR / مراجعة عقارات** ➔ `member_4_host_contracts_handover`
- **محفظة / شحن / سحب / نزاعات / محضر شرطة / خزينة / تحقق SHA-256** ➔ `member_5_wallet_disputes_verify`
- **لوحة الأدمن / موظفين RBAC / ملف 360° / إعدادات مالية / AuditLog** ➔ `member_6_admin_governance`

```text
الواجهة والأزرار ➔ flutter_rahal/rahal/lib/modules/member_X/presentation/
الحالة والمنطق   ➔ flutter_rahal/rahal/lib/modules/member_X/logic/*_cubit.dart
الـ API والـ JSON ➔ flutter_rahal/rahal/lib/modules/member_X/data/*_data.dart
الـ Endpoint     ➔ backend/src/modules/member_X/*.controller.ts
قواعد العمل      ➔ backend/src/modules/member_X/*.service.ts
استعلامات Prisma ➔ backend/src/modules/member_X/*.repository.ts
هيكل الجداول     ➔ backend/prisma/schema.prisma
```

---

## 🛠️ 2. أشهر 6 وصفات تعديل سريعة

1. **تغيير ألوان أو خط التطبيق بالكامل:** عدّل `lib/core/theme/app_theme.dart` (`primaryColor` أو `GoogleFonts.cairoTextTheme`) ثم اضغط `r` (Hot Reload) فيتغير في كل الـ 60 ملفاً فوراً!
2. **تعديل التبويبات أو الهيدر:** عدّل `_buildDestinationsForRole` أو `_RahalAppHeader` في `lib/core/widgets/main_layout.dart`.
3. **إضافة كلمة محظورة في الشات المعقم:** أضفها في `ChatSanitizer` (`lib/core/utils/app_helpers.dart`) **وكذلك** في `common.utils.ts` + `member_4_host_contracts_handover/host_contracts_handover.service.ts` (الحماية الحقيقية دائماً على السيرفر).
4. **تعديل العمولة / خصم CSR / بنود العقد:** بدون كود من لوحة الأدمن (الإعدادات المالية + إصدارات العقود V2)، أو في القيم الافتراضية بـ `platform.constants.ts` و `prisma/seed.ts`.
5. **إضافة API Endpoint جديد:** أضفه في `service.ts` + `controller.ts` ➔ سجّل مثاله في `backend/src/common/swagger/swagger-endpoints.registry.ts` ➔ نفّذ `npm run docs:generate` (يحدّث Swagger و Postman تلقائياً!) ➔ أضف الثابت في `ApiConstants` بـ `dio_client.dart` ➔ اربطه في `data` / `cubit` / `presentation`.
6. **إضافة عمود جديد في PostgreSQL:** أضفه في `backend/prisma/schema.prisma` ➔ نفّذ داخل `backend/`:
   ```powershell
   npx prisma migrate dev --name describe_your_change
   npx prisma generate
   ```

---

## 🩺 3. تشخيص أي خطأ في 3 دقائق

- **`RenderFlex overflow` في Flutter:** غلف `Row` بـ `Expanded`/`Flexible`/`Wrap` أو `Column` بـ `SingleChildScrollView`.
- **الطلب لا يصل للسيرفر:** افحص `http://localhost:3000/api/v1/health`، ولو على هاتف USB نفّذ `adb reverse tcp:3000 tcp:3000`.
- **`HTTP 400`:** `ValidationPipe` رفض حقل ناقص أو دخيل — اقرأ `messageEn` وراجع الـ DTO.
- **`HTTP 401` / `403`:** `401` توكن منتهي/مبطل (`JwtAuthGuard`) • `403` دور أو صلاحية أو KYC (`RolesGuard`/`AdminRoleGuard`/`VerifiedUserGuard`).
- **`HTTP 402` / `409`:** `402` رصيد محفظة غير كافٍ • `409` تضارب تواريخ محجوزة أو تكرار قيد فريد.
- **`HTTP 500`:** اقرأ أول سطر في Stack Trace بنافذة تيرمينال NestJS (يعطيك اسم الملف والسطر بالضبط).

---

## ✅ 4. أوامر الفحص الذهبية بعد أي تعديل

```powershell
# 1. بناء الـ Backend + الاختبارات الأمنية (3 Suites / 11 Tests) + تطابق الـ 122 API
cd backend; npm run build; npx jest; npm run docs:verify

# 2. تحليل Flutter الساكن (60 ملف Dart)
cd ..\flutter_rahal\rahal; flutter analyze

# 3. (اختياري والسيرفر شغال) تشغيل الـ 20 اختبار E2E حياً
cd ..\..; npm run test:api-e2e
```
