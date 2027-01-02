# SPP-Backend - Project Guidelines

Dokumen ini adalah panduan resmi arsitektur, standar penulisan kode, pengujian, dan deployment untuk developer serta AI coding assistants (Antigravity, Codex, Copilot, dsb.) di repository **SPP Backend**.

Setiap kontributor atau AI agent yang memodifikasi, merefaktor, atau menambahkan fitur baru di repository ini **WAJIB** membaca dan mematuhi seluruh aturan di dokumen ini tanpa terkecuali.

---

## 1. Project Overview, Tech Stack & Deployment

### A. Tentang Proyek

**SPP-Backend (SIKUAT)** adalah backend sistem informasi manajemen keuangan sekolah (SPP, Fullday, Uang Pembangunan, Seragam, Ekstrakurikuler, Peralatan, Daftar Ulang / PPDB, dan Buku Kas) multi-unit sekolah (**KB, RA, SD, TPA** Yayasan Al-Uswah Delanggu, Klaten) berbasis role (`SUPER_ADMIN`, `UNIT_ADMIN`, `WALI_KELAS`, `PARENT`). Integrasi pembayaran online sedang dalam transisi dari Pakasir (legacy/nonaktif) ke **DOKU (Jokul Checkout)** dan dijalankan dalam mode *fail-closed* selama `ONLINE_PAYMENT_ENABLED !== "true"`.

### B. Tech Stack Utama

- **Runtime & Bahasa:** Node.js `>=22.12.0` (ESM / NodeNext, CI matrix Node 22 & 26) & TypeScript (Strict Mode).
- **Web Framework:** Express.js 5.
- **Database & ORM:** PostgreSQL (direkomendasikan v17) dengan **Prisma 7** (`@prisma/adapter-pg`, `prisma.config.ts`, generated client di `src/generated/prisma/`).
- **Validasi & API Docs:** Zod, `zod-to-json-schema`, OpenAPI 3.1 + Swagger UI (`/api/docs`).
- **Autentikasi & Keamanan:** JWT (short-lived access token + 12h rotating `refresh_tokens` + `tokenVersion` + `jti`), HttpOnly Cookies, Bcrypt, Helmet, CORS whitelist, CSRF Origin/Referer protection, dan Rate Limiter.
- **Observability & Logging:** Winston + `winston-daily-rotate-file`, structured HTTP request logger (`X-Request-Id` via `AsyncLocalStorage`), deteksi slow request, dan optional `ALERT_WEBHOOK_URL` pada 5xx/fatal crash.
- **Testing & CI:** Vitest 5, Supertest, `vitest-mock-extended`, PostgreSQL 17 integration test, `dist/` boot smoke test, dan GitHub Actions CI.

### C. Lingkungan Eksekusi & Target Deployment

- Proyek ini dirancang untuk dijalankan di **Virtual Private Server (VPS)** menggunakan Node.js (`nvm`, `>=22.12.0`) dan Process Manager **PM2**.
- Build artifact dihasilkan melalui `tsc` ke folder `dist/`.
- Entrypoint produksi: `node dist/main/server.js` (atau via PM2: `pm2 start dist/main/server.js --name spp-backend`).
- Seluruh kode harus stateless, production-ready, menangani graceful shutdown (`SIGTERM`/`SIGINT`, termasuk menghentikan scheduler & memutus koneksi Prisma), dan tidak bergantung pada runner dev (`tsx`) saat di server VPS.

---

## 2. Arsitektur Inti: Clean Architecture

Proyek ini dibangun dengan prinsip **Clean Architecture (Onion/Hexagonal Architecture)**. Ketergantungan kode (dependency graph) **hanya boleh mengarah ke dalam (Inward Dependency Rule)**:

```
[ Infrastructure Layer ]  -->  [ Application Layer ]  -->  [ Domain Layer ]
      (Outer World)               (Business Logic)             (Pure Core)
```

### Struktur Folder Proyek:

```text
prisma/
├── migrations/              # Riwayat migrasi SQL Prisma
├── schema.prisma            # Definisi schema database (output ke src/generated/prisma)
├── seed.ts                  # Seed data awal
└── wipe.ts                  # Utilitas reset DB lokal (destruktif)
prisma.config.ts             # Konfigurasi Prisma 7 CLI & datasource URL
scripts/
├── export-openapi.ts        # Ekspor spesifikasi OpenAPI 3.1 ke JSON
└── smoke-dist.mjs           # Boot smoke test terhadap artifact dist/
src/
├── generated/prisma/        # Prisma 7 generated client (gitignored, dibuat via prisma generate)
├── domain/                  # Lapis 1: Inti Bisnis Murni (Paling Dalam)
│   ├── entities/            # Entity bisnis murni (bebas framework/ORM)
│   ├── enums/               # Domain enums murni (Role, InvoiceStatus, PaymentMethod, dll)
│   ├── errors/              # Domain errors (DomainError, AppError, BadRequestError, UnauthorizedError, dll)
│   ├── repositories/        # Port interfaces (IStudentRepository, IInvoiceRepository, dll)
│   └── services/            # Pure domain services/helpers (FeeCalculationService, PasswordPolicy, UnitScopeHelper, WibDateHelper, ILogger)
│
├── application/             # Lapis 2: Use Cases & Application Ports
│   ├── ports/               # Port interfaces (IPasswordHasher, ITokenService, IAuditLogger, IPaymentGateway, dll)
│   └── use-cases/           # Alur proses aplikasi spesifik (1 file = 1 Use Case)
│
├── infrastructure/          # Lapis 3: Frameworks, Driver, & Eksternal (Paling Luar)
│   ├── database/            # Prisma 7 client + @prisma/adapter-pg & implementasi repository Prisma
│   ├── http/
│   │   ├── controllers/     # Express Controllers (Thin Controllers, 100% Bebas Prisma)
│   │   ├── middlewares/     # auth, role, csrfProtection, corsConfig, rateLimiter, requestContext, rawBodyCapture, paymentGatewayGuard, validateRequest, httpLogger, errorHandler
│   │   ├── openapi/         # Generator & registry OpenAPI 3.1 berbasis Zod
│   │   ├── routes/          # Express Route factories (hanya definisi route + middleware, tanpa DI manual)
│   │   ├── schemas/         # Zod schemas untuk validasi HTTP request input
│   │   └── utils/           # Utilitas HTTP (requestIp, dll)
│   ├── services/            # Implementasi teknis (Bcrypt, JWT, DOKU, Pakasir legacy, Winston, RequestContext, AlertNotifier, RefreshTokenCleanupScheduler)
│   └── utils/               # Utility umum infrastruktur
│
└── main/                    # Composition Root
    ├── container.ts         # Satu-satunya Composition Root (wiring repositories, services, use-cases, controllers)
    ├── mountRoutes.ts       # Pemasangan seluruh API router ke Express app
    ├── app.ts               # Inisialisasi Express, middleware global, health, docs, dan error handler
    └── server.ts            # Entrypoint HTTP listener, background scheduler, dan graceful shutdown
```

---

## 3. Aturan Ketat Setiap Layer (Golden Rules)

### A. Domain Layer (`src/domain/`)

- **Aturan Kemurnian 100%:** DILARANG mengimpor library luar, framework, database, ORM (`@prisma/client`, `generated/prisma`), atau `express`.
- Hanya berisi pure TypeScript types, interfaces, entities, enums, domain helpers/policies, dan error classes.
- Entity dan Error di domain tidak boleh membawa HTTP status code (misal `statusCode = 404`). Pemetaan status HTTP adalah tanggung jawab lapisan HTTP infrastruktur.

### B. Application Layer (`src/application/`)

- Hanya boleh mengimpor dari `src/domain/` atau port internal di `src/application/ports/`.
- **DILARANG mengimpor dari `src/infrastructure/`** (seperti `express`, `prisma`, dsb).
- Setiap use case harus fokus pada satu tugas (Single Responsibility Principle) dan memiliki method `execute(...)`.
- Use case hanya berinteraksi dengan dunia luar melalui port interface (Dependency Inversion Principle).

### C. Infrastructure Layer & Composition Root (`src/infrastructure/` & `src/main/`)

- **Composition Root (`src/main/container.ts`):**
  - Semua instansiasi repository, service, use case, dan controller **wajib** dilakukan terpusat di `src/main/container.ts`.
  - **DILARANG** melakukan `new Prisma...Repository()` atau `new ...UseCase()` di dalam file route (`src/infrastructure/http/routes/`).
- **Controllers:**
  - Wajib bertindak sebagai **Thin Controller**.
  - **DILARANG MENGIMPOR `prisma` LANGSUNG DI CONTROLLER!** Semua query database dan logika bisnis wajib melalui Use Cases.
  - Tugas controller HANYA mengekstrak request (body, query, params, user context), memanggil Use Case, dan mengembalikan HTTP response.
- **Prisma 7 & Repositories (`src/infrastructure/database/`):**
  - Prisma Client diimpor dari `../../generated/prisma/client.js` (bukan `@prisma/client`) dan koneksi database wajib melalui `src/infrastructure/database/prisma.ts` (`@prisma/adapter-pg`).
  - Semua pemanggilan database (`prisma.student`, `prisma.invoice`, dll.) hanya boleh berada di implementasi repository di `src/infrastructure/database/`.
- **Middlewares & Error Handling (`src/infrastructure/http/middlewares/`):**
  - Semua error dilempar via `throw` atau `next(error)` agar ditangkap oleh `errorHandler.ts`.
  - `errorHandler.ts` memetakan Domain Error (`BadRequestError` -> 400, `UnauthorizedError` -> 401, `ForbiddenError` -> 403, `NotFoundError` -> 404, `ConflictError` -> 409, `ServiceUnavailableError` -> 503), menyertakan `requestId`, dan mengirim alert pada 5xx jika `ALERT_WEBHOOK_URL` aktif.
- **Keamanan & Autentikasi:**
  - `authMiddleware` memvalidasi `tokenVersion` dan status `mustChangePassword` — pastikan endpoint auth baru mempertimbangkan akses sebelum ganti password.
  - Endpoint mutasi dari browser dilindungi `csrfProtection` (Origin/Referer check).
  - Webhook payment gateway wajib memverifikasi signature menggunakan `req.rawBody` (`captureRawBody`) dan dilindungi guard `requireOnlinePaymentEnabled`.
- **Sinkronisasi OpenAPI (`src/infrastructure/http/openapi/`):**
  - Setiap penambahan/perubahan endpoint atau Zod schema di `src/infrastructure/http/schemas/` wajib disinkronkan ke spesifikasi OpenAPI agar `/api/docs` tetap akurat.

---

## 4. TypeScript, Testing & Git Standards

Proyek ini menggunakan konfigurasi TypeScript yang sangat ketat (`tsconfig.json`). Setiap AI agent dan developer wajib memperhatikan:

1. **`verbatimModuleSyntax: true`**
   - Import tipe data wajib menggunakan `import type { ... }`:
     ```typescript
     // BENAR
     import type { Request, Response, NextFunction } from "express";
     import type { IStudentRepository } from "../../../domain/repositories/IStudentRepository.js";

     // SALAH (akan menyebabkan error build tsc)
     import { Request, Response } from "express";
     ```

2. **`exactOptionalPropertyTypes: true`**
   - Jika suatu properti di interface/type bersifat opsional, definisikan dengan `| undefined`:
     ```typescript
     // BENAR
     export interface GetInvoicesDTO {
       year?: number | undefined;
       className?: string | undefined;
     }

     // SALAH (akan error saat passing variabel bertipe `number | undefined`)
     export interface GetInvoicesDTO {
       year?: number;
     }
     ```

3. **`noUncheckedIndexedAccess: true`**
   - Akses elemen array/record (`arr[0]`, `record[key]`) menghasilkan tipe `T | undefined`; wajib melakukan pengecekan null/undefined sebelum digunakan.

4. **ESM Import Extension (`.js`)**
   - Karena modul NodeNext ESM aktif, setiap local import **wajib menyertakan ekstensi `.js`**:
     ```typescript
     import prisma from "../database/prisma.js"; // BENAR
     import prisma from "../database/prisma";    // SALAH
     ```

5. **Verifikasi Wajib (Sebelum Commit / Open PR)**
   - Jalankan dan pastikan **Exit Code 0**:
     ```bash
     npm run build && npm test
     ```
   - Jika mengubah `prisma/schema.prisma`, jalankan juga `npx prisma validate` dan `npx prisma generate`.
   - Jika mengubah bootstrap/DB/migration, verifikasi juga dengan `npm run test:smoke` dan (jika Postgres lokal/CI tersedia) `npm run test:integration`.

6. **Alur Kerja Git**
   - Dilarang bekerja/push langsung ke `main`. Gunakan branch baru per topik, pecah perubahan ke commit kecil dengan **conventional commit message**, dan kirim lewat Pull Request.

---

## 5. Pengelolaan Berkas Sementara & Backup Lokal (`temp/`)

- Jika user meminta membuat berkas dokumentasi, laporan, dump, atau eksperimen sementara di dalam repo, simpan ke dalam folder `temp/` (mis. `temp/report.md`, `temp/backups/`).
- Folder `temp/` telah diabaikan oleh Git (`.gitignore`). **Jangan pernah menjalankan `git add -f` pada folder `temp/`** karena dapat berisi backup database atau data sensitif.
- File backup database lokal wajib diberi izin akses ketat (`chmod 600`) dan tidak boleh pernah dicetak atau dikirim ke remote.

---

## 6. Cheat Sheet Cek Kepatuhan (Self-Check Checklist)

Sebelum menyelesaikan task, wajib memeriksa daftar periksa berikut:

- [ ] Apakah `npm run build` dan `npm test` sukses (exit code 0)?
- [ ] Jika menyentuh schema Prisma, apakah `npx prisma validate` sukses?
- [ ] Apakah ada `import prisma` di `src/infrastructure/http/controllers/`? (Harus **0 hasil**).
- [ ] Apakah ada impor `express`, `prisma`, atau framework di `src/domain/` atau `src/application/`? (Harus **0 hasil**).
- [ ] Apakah seluruh DI wiring ditempatkan di `src/main/container.ts` (bukan di file routes)?
- [ ] Apakah seluruh import tipe menggunakan `import type` dan seluruh import lokal berakhiran `.js`?
- [ ] Jika menambah/mengubah endpoint atau Zod schema, apakah spesifikasi OpenAPI (`src/infrastructure/http/openapi/`) sudah diperbarui?
- [ ] Apakah perubahan dikerjakan di branch baru (bukan `main`) dengan commit atomik dan zero breaking changes terhadap kontrak frontend?
