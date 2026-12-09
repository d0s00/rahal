# Rahal (رحال) — University Student & Expat Housing Platform (Academic Edition)

**Rahal** is a full-stack Arabic RTL housing and short-stay booking platform built for Egyptian university students, patients/companions traveling near hospitals, property hosts, and platform administrators.

It combines a **Flutter** cross-platform client (Clean Architecture + Cubit state management + Role-Based Access Control) with a **NestJS + Prisma + PostgreSQL** REST API.

---

## Key Features by Role

### 1. Guest (Student / Expat)
- **Account & KYC Verification:** Email/phone registration, JWT authentication, optional Google Sign-In, and National ID KYC verification workflow.
- **Smart Property Discovery:** Browse verified listings by Egyptian governorate, nearby university/hospital safe zones, unit type, gender/family audience rules, price range, and map distance.
- **Protected Pre-Booking Inquiries:** Chat with hosts before booking with automatic phone/contact-leak sanitization.
- **Bookings, Digital Contracts & QR Handover:** Request bookings with availability locking, preview Egyptian Law No. 4/1996 digital contracts (PDF export), and confirm check-in / check-out via QR/OTP handshakes.
- **Wallet & Escrow:** Track available balance, escrow-held funds, top-up deposit requests, and transaction ledger entries.
- **Disputes & Verification Center:** File booking disputes with photo evidence and verify document/contract SHA-256 hashes.

### 2. Host (Property Owner)
- **Property Management:** Add, edit, pause, or delete units with photos, amenities, house rules, room configurations, and availability calendars.
- **Booking Management:** Approve or reject incoming guest booking requests and monitor active stays.
- **Earnings & Payouts:** Track rent releases after check-in and submit withdrawal requests (InstaPay / mobile wallets / bank transfer).

### 3. Admin (Platform Governance)
- **Executive Dashboard & KPIs:** Monitor users, listings, active bookings, escrow totals, and audit logs.
- **Moderation & Governance:** Approve/reject property listings, manage user statuses/roles, and review flagged chat alerts.
- **Treasury & Arbitration:** Approve/reject wallet deposit and host payout requests, resolve disputes and deposit claims, manage promo coupons, and configure financial rules.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Mobile & Web App** | Flutter (Dart 3), `flutter_bloc` (Cubit), Dio, `flutter_secure_storage`, `shared_preferences`, `flutter_map`, `qr_flutter`, `mobile_scanner` |
| **Backend API** | Node.js, TypeScript, NestJS, Swagger / OpenAPI, `class-validator`, Helmet, PDFKit |
| **Database & ORM** | PostgreSQL, Prisma ORM |
| **Security** | HS256 JWT authentication, `scrypt` password hashing with unique per-user random salts, AES-256-GCM address encryption, RBAC guards |

---

## Architecture & Balanced 6-Member Team Ownership

Both the **Flutter App** (`flutter_rahal/rahal/lib/modules/`) and the **NestJS Backend** (`backend/src/modules/`) follow an identical **1-to-1 Balanced 6-Member Modular Structure**. Work is evenly distributed across all 6 members (**16.0% – 17.9%** each, vs. ideal 16.7%), with a strictly acyclic dependency graph so each student owns one cohesive full-stack domain end-to-end:

| Team Member | Mirror Folder (`Flutter` & `Backend`) | Owned Domain & Viva Scope | Share (BE + FL) |
|---|---|---|---|
| **Member 1** | `member_1_auth_kyc_notifications` | Authentication (JWT + Firebase Google + Demo Mode), User Profiles, Egyptian National ID KYC Wizard & Real-Time Notifications | **16.0%** (`5.2k` BE + `6.1k` FL) |
| **Member 2** | `member_2_properties_discovery` | Property Discovery, Arabic Smart Search, Safe-Zone Privacy Map, Property Details, Comments & Platform Metadata / CSR | **16.3%** (`5.2k` BE + `6.3k` FL) |
| **Member 3** | `member_3_bookings_engine` | Booking Request Engine, 30-Minute Availability Soft-Locks, Pricing/Promo Coupons, Host Approval/Rejection, Cancellations & My Bookings Hub | **16.2%** (`5.7k` BE + `5.7k` FL) |
| **Member 4** | `member_4_host_contracts_handover` | Host Property/Booking Dashboard, Sanitized Pre-Booking Inquiries Chat, Law 4/1996 Digital PDF Contracts & Versions, Active Stay Hub, QR/OTP Handover & Listing Moderation | **16.5%** (`3.7k` BE + `7.9k` FL) |
| **Member 5** | `member_5_wallet_disputes_verify` | Digital Wallet & Escrow Ledger, Deposits & Host Payouts, Disputes & Police Report Kits, Admin Treasury/Dispute Arbitration & SHA-256 Verification Center | **17.9%** (`6.6k` BE + `6.0k` FL) |
| **Member 6** | `member_6_admin_governance` | Admin Control Center Shell, Executive KPIs, Global Lookup, User & Staff RBAC Governance, User Dossier, Financial Config, Coupons, Broadcasts & Audit Logs | **17.0%** (`5.7k` BE + `6.3k` FL) |

### Flutter App (`flutter_rahal/rahal/lib/`)
Organized by **Feature-First Clean Architecture**:
- **`core/`**: Shared `DioClient` (`ApiConstants` + `AuthInterceptor` + `ErrorInterceptor`), `CacheHelper` (`FlutterSecureStorage`), `AppRouter`, `RoleGuardWidget` (RBAC), `MainLayout`, `AppTheme` (Arabic RTL), and shared UI/helper widgets.
- **`modules/member_<1..6>_*/`**:
  - `data/` — Models and API Repositories (`DioClient`).
  - `logic/` — **Cubit** classes with explicit 5-state FSM (`Initial`, `Loading`, `Success`, `Empty`, `Error`).
  - `presentation/` — Arabic RTL screens and feature widgets.

### Backend API (`backend/src/`)
Follows a clean **`Controller -> Service -> Repository (Prisma)`** modular structure:
- **`common/` & `infrastructure/prisma/`**: Shared guards (`JWT`, `RBAC`, `VerifiedUser`), decorators, AES-256-GCM/SHA-256 crypto, disk storage, PDF renderer, Swagger setup, and Prisma ORM.
- **`modules/member_<1..6>_*/`**: Each member folder contains `*.module.ts`, `*.controller.ts`, `*.service.ts`, and `*.repository.ts`.
- Runs cleanly on a single laptop with **PostgreSQL only** (zero external cache/queue brokers required).

---

## Local Setup Instructions

### Prerequisites
- **Node.js** 20+ and **npm**
- **PostgreSQL** 15 or 16 running locally on port `5432`
- **Flutter SDK** 3.x

### 1. Configure Backend Environment
```bash
cd backend
cp .env.example .env
```

Edit `backend/.env` and set:
- `DATABASE_URL` pointing to your local PostgreSQL database.
- Strong random secrets for `ENCRYPTION_MASTER_KEY` (64 hex chars), `HASH_PEPPER_SECRET` (>= 16 chars), `JWT_SECRET` (>= 32 chars), and `CHECKIN_QR_JWT_SECRET` (>= 32 chars).

Generate random hex keys quickly with Node:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

> The server validates required environment variables at startup and **fails fast** if secrets are missing or weak.

### 2. Install Dependencies & Run Migrations
```bash
cd backend
npm install
npx prisma generate
npx prisma migrate deploy
```

### 3. Seed the Database
**Option A — Safe Reference Data Only (recommended default):**
Populates default platform financial settings and the V1 legal contract template (zero users or passwords):
```bash
npm run seed
```

**Option B — Optional Local Demo Dataset (for academic presentation):**
1. In `backend/.env`, set `ALLOW_DEMO_SEED=true`, `DEMO_USER_PASSWORD`, and `DEMO_ADMIN_PASSWORD` (at least 8 characters with letters and numbers).
2. Run the isolated demo seed script:
```bash
npm run seed:demo
```
This creates local demo accounts (`guest.demo@example.com`, `host.cairo@example.com`, `host.alex@example.com`, `admin.demo@example.com`) using unique random salts per user, along with sample Egyptian listings and a confirmed booking.

### 4. Start the Backend API
```bash
cd backend
npm run start:dev
```
- API Base URL: `http://localhost:3000/api/v1`
- Health Check: `http://localhost:3000/api/v1/health`
- Swagger UI: `http://localhost:3000/api/v1/docs`
- OpenAPI JSON / YAML: `http://localhost:3000/api/v1/docs-json` • `http://localhost:3000/api/v1/docs-yaml`

---

## Project Encyclopedia & Study Guide

A complete Arabic architecture encyclopedia, Viva Q&A bank (50 questions), 9 system/ER/sequence diagrams, and an interactive presentation are available in [`00_PROJECT_COMPLETE_ENCYCLOPEDIA/00_START_HERE_ROADMAP.md`](00_PROJECT_COMPLETE_ENCYCLOPEDIA/00_START_HERE_ROADMAP.md).

---

## API Documentation (Swagger / OpenAPI 3.0 & Postman)

Full bilingual (Arabic + English) API documentation covering all **122 endpoints** across 12 modules is maintained in [`docs/api/`](docs/api/README.md):

- **Handover & Onboarding Guide:** [`docs/api/README.md`](docs/api/README.md)
- **Full 122-Endpoint Markdown Catalog:** [`docs/api/API_ENDPOINTS_CATALOG.md`](docs/api/API_ENDPOINTS_CATALOG.md)
- **Standalone Interactive Swagger Portal (Online/Offline):** [`docs/api/index.html`](docs/api/index.html)
- **OpenAPI 3.0 Specs:** [`docs/api/openapi.json`](docs/api/openapi.json) • [`docs/api/openapi.yaml`](docs/api/openapi.yaml)
- **Postman Collection v2.1 (122 endpoints + 20 E2E & Security tests):** [`docs/api/postman/Rahal_API.postman_collection.json`](docs/api/postman/Rahal_API.postman_collection.json)
- **Postman Environments:** [`Rahal_Local.postman_environment.json`](docs/api/postman/Rahal_Local.postman_environment.json) • [`Rahal_Production_Template.postman_environment.json`](docs/api/postman/Rahal_Production_Template.postman_environment.json)

To regenerate, verify parity, and run the live Postman E2E suite after editing any controller or DTO:
```bash
npm run docs:generate
npm run docs:verify
npm run test:api-e2e
```

### 5. Run the Flutter App
```bash
cd flutter_rahal/rahal
flutter pub get
flutter run -d chrome
```
*(Or run on Android emulator with `flutter run` — `ApiConstants` automatically targets `http://10.0.2.2:3000/api/v1` on Android and `http://localhost:3000/api/v1` on Web/Desktop. Override anytime with `--dart-define=API_BASE_URL=...`.)*

*(Optional Firebase Google Sign-In: personal Firebase config files such as `android/app/google-services.json` and `firebase.json` are intentionally gitignored for security. Email/password auth and local demo accounts work out-of-the-box without Firebase. To enable Google Sign-In with your own Firebase project, run `flutterfire configure` inside `flutter_rahal/rahal` and set `FIREBASE_PROJECT_ID` in `backend/.env`.)*

---

## Verification Commands
```bash
# Backend TypeScript build & unit tests
cd backend
npm run build
npx jest

# Flutter static analysis
cd flutter_rahal/rahal
flutter analyze
```

---

## License
Academic / Educational Open-Source Release (MIT).
