# SPP-Backend (Sistem Informasi Manajemen Keuangan Sekolah — SIKUAT)

Backend RESTful API untuk sistem informasi manajemen keuangan dan administrasi pembayaran sekolah (SPP bulanan, fullday, uang pembangunan, seragam, peralatan, ekstrakurikuler, daftar ulang / PPDB, dan pencatatan kas/transaksi) multi-unit sekolah (**KB, RA, SD, TPA** Yayasan Al-Uswah Delanggu, Klaten) berbasis role.

Arsitektur sistem ini dibangun dengan prinsip **Clean Architecture (Hexagonal / Onion Architecture)** menggunakan TypeScript strict mode, Express.js 5, PostgreSQL, dan Prisma 7 (`@prisma/adapter-pg`).

---

## 🚀 Fitur Utama

- **Otorisasi Berbasis Peran (RBAC) & Auth Hardening:**
  - `SUPER_ADMIN`: Akses penuh lintas unit sekolah, kelola data master/tarif, akun user (termasuk reset password), audit log, dokumentasi API produksi, dan laporan keuangan.
  - `UNIT_ADMIN`: Pengelolaan operasional keuangan dan data siswa pada unit sekolah tertentu (KB, RA, SD, atau TPA).
  - `WALI_KELAS`: Akses read-only daftar siswa, rekapitulasi kelas, dan pemantauan tunggakan siswa di kelas bimbingannya.
  - `PARENT`: Portal orang tua/wali untuk melihat rincian tagihan anak (ditambah halaman publik `/cek-tagihan`).
  - Dilengkapi rotating refresh token (12 jam), `tokenVersion`, forced password change (`mustChangePassword`), self-service change password, dan pembersihan otomatis harian token expired.
- **Manajemen Billing & Tagihan Fleksibel:**
  - Tagihan SPP Bulanan dengan penanganan beasiswa/diskon khusus siswa.
  - Tagihan Program Fullday bulanan dan Ekstrakurikuler SD.
  - Tagihan PPDB (Uang Pengembangan, Seragam, Peralatan, Daftar Ulang, Ekstrakurikuler).
  - Skema pembayaran parsial (*partially paid*) dan pelunasan bertahap.
- **Metode Pembayaran:**
  - **Offline:** Kas tunai (Cash) dan Transfer Bank manual dengan verifikasi admin.
  - **Online (Transisi ke DOKU):** Adapter **DOKU (Jokul Checkout)** via `/api/payments/*` sudah siap dengan verifikasi signature webhook dan status default *fail-closed* (`ONLINE_PAYMENT_ENABLED="false"`). Rute **Pakasir** lama bersifat legacy/nonaktif.
- **Pencatatan Keuangan (Buku Kas) & Audit Trail:**
  - Pencatatan transaksi pendapatan (Income) dan pengeluaran (Expense) berbasis kategori serta audit log otomatis aktivitas pengguna.
- **Observability & Dokumentasi API:**
  - Structured logging via Winston + rotasi file harian, `X-Request-Id` (`AsyncLocalStorage`), peringatan slow request, alert webhook 5xx opsional, dan OpenAPI 3.1 + Swagger UI di `/api/docs`.

---

## 🛠️ Tech Stack

- **Runtime & Language:** Node.js `>=22.12.0` (ESM / NodeNext), TypeScript (Strict Mode).
- **Web Framework:** Express.js 5.
- **Database & ORM:** PostgreSQL (direkomendasikan v17) dengan Prisma 7 + `@prisma/adapter-pg`.
- **Validation & Docs:** Zod, `zod-to-json-schema`, OpenAPI 3.1 (`swagger-ui-express`).
- **Authentication & Security:** JWT + Rotating Refresh Tokens, HttpOnly Cookie, Bcrypt, Helmet, CORS, CSRF Origin/Referer Protection, Rate Limiter.
- **Logging & Monitoring:** Winston + `winston-daily-rotate-file` + structured HTTP request logger.
- **Testing & CI:** Vitest 5, Supertest, `vitest-mock-extended`, GitHub Actions CI (Node 22 & 26 + Postgres 17).
- **Process Manager (Production):** PM2 di lingkungan VPS Linux (`nvm`).

---

## 📂 Struktur Proyek (Clean Architecture)

```text
prisma/
├── migrations/              # Migrasi SQL database
├── schema.prisma            # Schema Prisma (generate ke src/generated/prisma)
└── seed.ts                  # Seed data awal
prisma.config.ts             # Konfigurasi Prisma 7 CLI & datasource
scripts/
├── export-openapi.ts        # Ekspor dokumen OpenAPI 3.1 ke JSON
└── smoke-dist.mjs           # Boot smoke test untuk build dist/
src/
├── domain/                  # Pure Core: Entities, Enums, Errors, Repository Ports, Domain Services
│   ├── entities/            # Entity bisnis murni
│   ├── enums/               # Domain enums (Role, InvoiceStatus, InvoiceType, PaymentMethod, dll)
│   ├── errors/              # Domain errors (DomainError, AppError, NotFoundError, dll)
│   ├── repositories/        # Port interface repository (IStudentRepository, dll)
│   └── services/            # Pure domain helpers/policies (FeeCalculationService, PasswordPolicy, dll)
│
├── application/             # Use Cases & Application Ports
│   ├── ports/               # Port interfaces (IPasswordHasher, ITokenService, IPaymentGateway, dll)
│   └── use-cases/           # Alur proses aplikasi (1 file = 1 Use Case)
│
├── infrastructure/          # Adapters, Drivers, & External World
│   ├── database/            # Prisma 7 client (@prisma/adapter-pg) & implementasi repository
│   ├── http/
│   │   ├── controllers/     # Express Controllers (Thin Controllers, 100% bebas Prisma)
│   │   ├── middlewares/     # Auth, Role, CSRF, CORS, Rate Limit, Request Context, HTTP Logger, Error Handler
│   │   ├── openapi/         # OpenAPI 3.1 registry & builder berbasis Zod
│   │   ├── routes/          # Express Route factories
│   │   ├── schemas/         # Zod schemas untuk validasi input request
│   │   └── utils/           # Utilitas HTTP
│   ├── services/            # Implementasi teknis (Bcrypt, JWT, DOKU, Winston, AlertNotifier, Scheduler)
│   └── utils/               # Utilitas umum
│
└── main/                    # Composition Root
    ├── container.ts         # Centralized Dependency Injection container
    ├── mountRoutes.ts       # Pemasangan seluruh router API
    ├── app.ts               # Inisialisasi Express & global middleware
    └── server.ts            # Entrypoint HTTP listener & graceful shutdown
```

> **Catatan Developer/AI Agent:** Panduan teknis lengkap arsitektur dan aturan penulisan kode wajib merujuk pada [AGENTS.md](./AGENTS.md).

---

## ⚙️ Persyaratan Sistem

- **Node.js:** `>=22.12.0` (disarankan LTS v22 atau v26).
- **PostgreSQL:** v15+ (direkomendasikan **v17**, sesuai pipeline CI).
- **Package Manager:** npm (disertakan bersama Node.js).

---

## 🚀 Panduan Memulai (Instalasi Lokal)

### 1. Clone Repository
```bash
git clone https://github.com/alfathrzqii/spp-backend-render.git
cd spp-backend-render
```

### 2. Pasang Dependensi
```bash
npm install
```
*(Script `postinstall` akan otomatis menjalankan `prisma generate` ke `src/generated/prisma/`.)*

### 3. Konfigurasi Environment Variables
Salin file `.env.example` ke `.env`:
```bash
cp .env.example .env
```
Lihat seluruh daftar variabel di [`.env.example`](./.env.example). Variabel utama yang perlu disesuaikan:
```env
DATABASE_URL="postgresql://postgres:password@localhost:5432/spp_db?schema=public"
# Khusus pooler Supabase bila mengalami error TLS sertifikat:
# DATABASE_SSL_REJECT_UNAUTHORIZED="false"

JWT_SECRET="kunci_rahasia_jwt_anda_yang_sangat_panjang_dan_aman"
NODE_ENV="development"
PORT=3003
CLIENT_ORIGIN="http://localhost:3001,http://localhost:5173"

# Online Payment Gateway (default fail-closed sampai KYB & sandbox selesai)
ONLINE_PAYMENT_ENABLED="false"
ENABLE_PAYMENT_SIMULATION="false"
DOKU_CLIENT_ID="your_doku_client_id"
DOKU_SECRET_KEY="your_doku_secret_key"
DOKU_API_BASE_URL="https://api-sandbox.doku.com"
DOKU_WEBHOOK_REPLAY_WINDOW_SECONDS="300"

# Logging, Monitoring & API Docs (Opsional)
LOG_LEVEL="info"
SLOW_REQUEST_THRESHOLD_MS="1000"
ALERT_WEBHOOK_URL=""
ENABLE_API_DOCS="true"
```

### 4. Setup Database & Migrasi Prisma
Jalankan migrasi yang sudah ada ke database lokal:
```bash
npx prisma migrate dev
npx prisma db seed # (Opsional: mengisi data awal/master)
```
*(Untuk lingkungan staging/produksi, gunakan `npx prisma migrate deploy`.)*

### 5. Menjalankan Server Development
```bash
npm run dev
```
Server akan aktif di `http://localhost:3003`:
- Health check: `http://localhost:3003/health` (atau `/api/health`)
- Swagger UI / OpenAPI 3.1: `http://localhost:3003/api/docs` (di produksi hanya bisa diakses oleh `SUPER_ADMIN` yang sudah login)

---

## 📜 Skrip NPM yang Tersedia

| Command | Deskripsi |
|---|---|
| `npm run dev` | Menjalankan server development menggunakan `tsx src/main/server.ts` |
| `npm run build` | Melakukan kompilasi TypeScript (`tsc`) ke folder `dist/` |
| `npm run start` | Menjalankan artifact hasil build produksi dari `dist/main/server.js` |
| `npm test` | Menjalankan unit & HTTP test suite menggunakan Vitest |
| `npm run test:watch` | Menjalankan Vitest dalam mode watch interaktif |
| `npm run test:coverage` | Menghasilkan laporan coverage pengujian kode |
| `npm run test:integration` | Menjalankan repository integration test terhadap PostgreSQL (`INTEGRATION_DATABASE_URL`) |
| `npm run test:smoke` | Menjalankan boot smoke test terhadap hasil build `dist/` |
| `npm run docs:openapi` | Mengekspor spesifikasi OpenAPI 3.1 ke file JSON |
| `npm run db:wipe` | **[Destruktif — Lokal saja]** Menghapus isi data database melalui `prisma/wipe.ts` |

---

## 🌐 Gambaran Endpoint API Utama

| Prefix Path | Keterangan | Otoritas Akses |
|---|---|---|
| `/health`, `/api/health` | Health check & probe latensi database | Publik |
| `/api/docs`, `/api/docs/openapi.json` | Dokumentasi interaktif Swagger UI & spesifikasi OpenAPI 3.1 | Bebas di dev; `SUPER_ADMIN` di produksi |
| `/api/auth` | Autentikasi (`login`, `refresh`, `logout`, `logout-all`, `change-password`, `me`) | Publik & Terautentikasi |
| `/api/students` | CRUD siswa, import Excel, dan filter status | `SUPER_ADMIN`, `UNIT_ADMIN` (CRUD); `WALI_KELAS` (read-only) |
| `/api/invoices` | Tagihan, pembayaran offline, tunggakan, rekap kelas, dan cek tagihan publik | `SUPER_ADMIN`, `UNIT_ADMIN`, `WALI_KELAS`, `PARENT`, Publik (`/student/:nis`) |
| `/api/payments` | Pembayaran online **DOKU** (`/online/create`, `/online/:orderId/status`, `/webhook/doku`) | Publik/Webhook *(nonaktif default via `ONLINE_PAYMENT_ENABLED`)* |
| `/api/invoices/pakasir` | **[Legacy / Nonaktif default]** Integrasi Pakasir lama | Guarded (`ONLINE_PAYMENT_ENABLED`) |
| `/api/parent` | Daftar anak & ringkasan untuk portal orang tua (`/children`) | `PARENT` |
| `/api/spp-tariffs` | Master tarif SPP per unit & angkatan | `SUPER_ADMIN` (CRUD); `UNIT_ADMIN` (read-only) |
| `/api/fullday-tariffs` | Master tarif program fullday per unit & angkatan | `SUPER_ADMIN` (CRUD); `UNIT_ADMIN` (read-only) |
| `/api/extra-equipment-tariffs` | Master tarif peralatan & ekstrakurikuler (KB/RA) | `SUPER_ADMIN` (CRUD); `UNIT_ADMIN` (read-only) |
| `/api/re-registration-tariffs` | Master tarif daftar ulang / PPDB per unit & angkatan | `SUPER_ADMIN` (CRUD); `UNIT_ADMIN` (read-only) |
| `/api/sd-extracurriculars` | Master ekstrakurikuler SD | `SUPER_ADMIN` (CRUD); `UNIT_ADMIN`, `WALI_KELAS` (read-only) |
| `/api/categories` | Master kategori pos pendapatan/pengeluaran buku kas | `SUPER_ADMIN`, `UNIT_ADMIN` |
| `/api/transactions` | Buku kas pencatatan pendapatan & pengeluaran | `SUPER_ADMIN`, `UNIT_ADMIN` (`GET`/`POST`); `SUPER_ADMIN` (`PUT`/`DELETE`) |
| `/api/activity-logs` | Audit trail aktivitas pengguna | `SUPER_ADMIN` |
| `/api/users` | Pengelolaan akun pengguna, staf sekolah, dan reset password (`/:id/reset-password`) | `SUPER_ADMIN` |

---

## 🚢 Deployment Produksi (VPS & PM2)

Proyek ini berjalan di server VPS Linux menggunakan Node.js `>=22.12.0` (dikelola via `nvm`) dan **PM2**:

### Deploy Awal
```bash
npm ci
npx prisma migrate deploy
npm run build
pm2 start dist/main/server.js --name spp-backend
pm2 save
pm2 startup
```

### Update / Redeploy
```bash
git pull origin main
npm ci                       # jalankan jika ada perubahan package.json / lockfile
npx prisma migrate deploy    # jalankan jika ada migrasi baru di prisma/migrations/
npm run build
pm2 restart spp-backend
```

### Monitoring & Verifikasi
```bash
pm2 status
pm2 logs spp-backend --lines 50
curl -s http://127.0.0.1:3003/health
```
