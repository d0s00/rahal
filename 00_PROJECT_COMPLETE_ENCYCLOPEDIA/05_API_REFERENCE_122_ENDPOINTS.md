# 🌐 المرجع الكامل للـ 122 REST Endpoint (`Swagger + Postman + Flutter Map`)

> **التوثيق الحي والتفاعلي:** `http://localhost:3000/api/v1/docs` (Swagger UI) • الملفات الثابتة وحزمة Postman في `docs/api/` (`openapi.json`, `openapi.yaml`, `API_ENDPOINTS_CATALOG.md`, `index.html`, `postman/Rahal_API.postman_collection.json`).  
> **أوامر الصيانة والتأكد:** `npm run docs:generate` (إعادة توليد تلقائي) • `npm run docs:verify` (تطابق `122 === 122`) • `npm run test:api-e2e` (تشغيل الـ 20 اختبار E2E حياً).

---

## 📋 الجدول الكامل لكل الـ 122 Endpoint (موزعة على الـ 12 مجموعة)

### 01. Health & Meta (`4`) — `AppModule` + `M2`
| Method | Endpoint (`/api/v1/...`) | Auth | الوظيفة |
|---|---|---|---|
| `GET` | `/health` | Public | فحص السيرفر واتصال PostgreSQL (`SELECT 1`) |
| `GET` | `/meta/options` • `/meta/landing-content` • `/meta/csr-programs` | Public | المحافظات والمعالم والفلاتر ومحتوى الرئيسية وبرامج CSR |

### 02. Auth & Profile (`13`) — `M1` (`AuthController` ↔ `AuthRepository`)
| Method | Endpoint | Auth | الوظيفة |
|---|---|---|---|
| `POST` | `/auth/register` • `/auth/login` | Public | التسجيل (`scrypt`) والدخول وإصدار `HS256 JWT` |
| `POST` | `/auth/logout` | JWT | تسجيل الخروج وإبطال `jti` في `TokenRevocationService` |
| `GET` / `PATCH` | `/auth/me` • `/auth/profile` | JWT | جلب وتحديث الملف الشخصي وبيانات السحب |
| `POST` | `/auth/change-password` • `/auth/close-account` | JWT | تغيير كلمة المرور / إغلاق قانوني ذاتي للحساب |
| `POST` | `/auth/firebase` • `/auth/firebase/complete-registration` | Public | دخول Google (x509 Certs) + استكمال بيانات مستخدم جديد |
| `POST` | `/auth/link-firebase` | JWT | ربط حساب Google بحساب قائم |
| `GET` / `POST` | `/auth/demo-accounts` • `/auth/switch-profile` | Dev Only | حسابات الديمو والتبديل السريع في التطوير فقط |
| `GET` | `/auth/users/{id}/public-profile` | Public | البروفايل العام الآمن للمضيف/الضيف مع تقييماته |

### 03. Live KYC (`6`) — `M1` (`KycController` ↔ `KycRepository`)
| Method | Endpoint | Auth | الوظيفة |
|---|---|---|---|
| `GET` | `/kyc/stages` • `/kyc/status` | Public / JWT | مراحل التوثيق وحالة الرقم القومي المقنّع للمستخدم |
| `POST` | `/kyc/live-verify` • `/kyc/presigned-stream-urls` • `/kyc/supplementary-document` | JWT | التحقق من الرقم القومي الـ 14 رقماً والصور/السيلفي والمستند المكمل |
| `GET` | `/kyc/documents/{filename}` | JWT | عرض وثيقة KYC محمية للمالك أو السوبر أدمن فقط (BOLA) |

### 04. Properties (`13`) — `M2` (`PropertiesController` ↔ `PropertyRepository` / `HostRepository`)
| Method | Endpoint | Auth | الوظيفة |
|---|---|---|---|
| `GET` | `/properties` • `/properties/{id}` | Optional JWT | بحث الوحدات بخصوصية 500م + تفاصيل الوحدة ومعاينة المالك/الأدمن |
| `POST` / `PATCH` / `DELETE` | `/properties` • `/properties/{id}` | JWT (+KYC للإنشاء) | إنشاء (تشفير AES-256 للعنوان + إزاحة 500م) / تعديل / حذف ناعم |
| `GET` | `/properties/host/my` | JWT | وحدات المضيف الموثق |
| `POST` | `/properties/upload-image` • `/upload-images` • `/upload-video` | JWT | رفع صورة/حتى 8 صور/فيديو (Magic Bytes + منع SVG) |
| `GET` / `POST` | `/properties/{id}/availability` • `/availability/block` | Public / JWT | تقويم التوافر وحظر/فك حظر أيام المضيف |
| `GET` / `POST` | `/properties/{id}/comments` | Public / JWT | تعليقات وتقييمات الوحدة (معقّمة ضد تسريب الهواتف) |

### 05. Inquiries (`3`) — `M4` (`InquiriesController` ↔ `InquiryRepository`)
| Method | Endpoint | Auth | الوظيفة |
|---|---|---|---|
| `GET` / `POST` | `/inquiries/{propertyId}` | JWT | عرض وإرسال استفسار ما قبل الحجز (محمي بـ Regex Firewall) |
| `GET` | `/inquiries/host/my` | JWT | جميع استفسارات الضيوف الواردة للمضيف |

### 06. Bookings & Escrow (`15`) — `M3` (11) + `M4` Handover (4)
| Method | Endpoint | Auth | الوظيفة |
|---|---|---|---|
| `POST` | `/bookings/validate-coupon` • `/bookings/request` | Public / JWT+KYC | حساب الكوبون (صافي المضيف 100%) + طلب حجز ذري (فحص 402 + قفل 30د) |
| `GET` | `/bookings/guest/my` • `/bookings/host/my` • `/bookings/{id}` | JWT | حجوزات الضيف والمضيف وتفاصيل حجز واحد |
| `GET` | `/bookings/{id}/confirmed-details` | JWT | فك تشفير `AES-256-GCM` للعنوان الدقيق بعد التأكيد فقط |
| `POST` | `/bookings/{id}/approve` • `/reject` • `/extend` • `/abort` | JWT | موافقة (توليد العقد + QR/OTP) / رفض / تمديد / إلغاء ذري (6 سيناريوهات) |
| `POST` | `/bookings/maintenance/release-expired-locks` | Admin | تحرير أقفال الـ 30 دقيقة المنتهية يدوياً بجانب المجدول |
| `POST` | `/bookings/{id}/check-in-handshake` • `/check-out-handshake` | JWT | مصافحة #1 (صرف 100% إيجار للمضيف) ومصافحة #2 (رد 100% تأمين للضيف) |
| `POST` | `/bookings/{id}/unilateral-checkout` • `/damage-claim` | JWT | مغادرة أحادية (نافذة فحص 120د) / مطالبة تلفيات وتجميد التأمين |

### 07. Payments & Wallet (`7`) — `M5` (`PaymentsController` ↔ `WalletRepository`)
| Method | Endpoint | Auth | الوظيفة |
|---|---|---|---|
| `GET` | `/payments/financial-config` • `/payments/wallet/my` • `/payments/booking/{bookingId}` | Public / JWT | السياسة المالية العامة، أرصدة المحفظة، وقيود `LedgerEntry` |
| `POST` | `/payments/wallet/deposit` • `/payments/payouts/request` | JWT (+KYC للسحب) | طلب شحن بإيصال / طلب سحب أرباح المضيف (InstaPay/محافظ/بنك) |
| `POST` | `/payments/escrow/release/{bookingId}` • `/payments/escrow/release-eligible` | Admin | تحرير ضمان حجز واحد أو كل المستحق (>= 24س بلا نزاع) |

### 08. Contracts (`4`) — `M4` (`ContractsController`)
| Method | Endpoint | Auth | الوظيفة |
|---|---|---|---|
| `GET` | `/contracts/template` • `/contracts/{bookingId}` • `/contracts/{bookingId}/download` | Public / JWT | قالب قانون 4/1996، العقد وبصمته `SHA-256`، وتنزيل PDF العربي (`PDFKit`) |
| `POST` | `/contracts/{bookingId}/csr-voucher` | JWT | إصدار قسيمة مساهمة CSR موثقة ومربوطة بالحجز |

### 09. Disputes & Evidence (`10`) + 10. Verification (`2`) — `M5`
| Method | Endpoint | Auth | الوظيفة |
|---|---|---|---|
| `POST` | `/disputes/report` • `/disputes/evidence/upload` | JWT | فتح نزاع وتجميد الضمان / رفع دليل إلى `private_storage/evidence` ببصمة `SHA-256` |
| `GET` | `/disputes/evidence/{filename}` • `/disputes/booking/{bookingId}` | JWT | تحميل دليل محمي (الرابط العام محظور `403`) + تفاصيل النزاع |
| `GET` / `PATCH` | `/disputes/booking/{bookingId}/police-report-kit` • `/police-report.pdf` • `/disputes/{id}/police-report` | JWT | حقيبة محضر الشرطة JSON و PDF + إرفاق رقم المحضر الرسمي والقسم |
| `GET` | `/disputes/reference/{refNumber}` • `/reference/{refNumber}/police-report.pdf` • `/verify-hash/{hash}` | JWT / Public | استعلام وتنزيل محضر الشرطة بالمرجع + تحقق سريع من البصمة |
| `GET` / `POST` | `/verification/lookup` • `/verification/verify-file` | JWT | البحث الشامل بالبصمات + فحص ملف مرفوع (`AUTHENTIC_MATCH` vs `TAMPERED_OR_UNKNOWN`) |

### 11. Notifications (`4`) — `M1`
- `GET /notifications` (Polling كل 20ث) • `PATCH /notifications/{id}/read` • `PATCH /notifications/read-all` • `POST /notifications/emit` (Admin).

### 12. Admin Center (`41`) — `M4`, `M5`, `M6` (`Jwt + Roles(SUPER_ADMIN) + AdminRoleGuard`)
- **KPIs & Lookup (2):** `GET /admin/kpis`, `GET /admin/lookup`
- **المستخدمون وطاقم RBAC (7):** `GET/DELETE /admin/users(/{id})`, `GET /admin/users/{id}/dossier` (360°), `PATCH /admin/users/{id}/status`, `GET/POST /admin/staff`, `PATCH /admin/staff/{id}/role`
- **العقارات والشات (5):** `GET /admin/properties`, `PATCH /admin/properties/{id}/moderate`, `GET /admin/inquiries/flagged`, `GET /admin/inquiries/thread`, `PATCH /admin/inquiries/flagged/{id}/action`
- **النزاعات ومطالبات التأمين (5):** `GET /admin/disputes`, `GET /admin/disputes/{id}`, `PATCH /admin/disputes/{id}/resolve`, `GET /admin/deposits/claims`, `PATCH /admin/deposits/claims/{id}/resolve`
- **الخزينة والمالية والكوبونات (13):** `GET/PATCH /admin/deposits(/{id}/{approve,reject})`, `GET/PATCH /admin/payouts(/{id}/{approve,reject})`, `GET /admin/finances/ledger`, `GET/PUT /admin/financial-config`, `GET/POST/PATCH/DELETE /admin/coupons(/{id})`
- **إصدارات العقود والإشعارات والتدقيق (9):** `GET /admin/contracts`, `GET/POST/PATCH /admin/contracts/versions(/{id})`, `POST /admin/contracts/versions/{id}/{publish,archive}`, `POST /admin/notifications/{broadcast,direct}`, `GET /admin/audit-logs`.
