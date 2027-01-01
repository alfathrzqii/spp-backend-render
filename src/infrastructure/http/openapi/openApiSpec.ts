import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";

import { loginSchema, changePasswordSchema } from "../schemas/authSchema.js";
import {
  createUserSchema,
  updateUserSchema,
  resetPasswordSchema,
} from "../schemas/userSchema.js";
import {
  createStudentSchema,
  updateStudentSchema,
  importStudentsSchema,
} from "../schemas/studentSchema.js";
import {
  offlinePaymentSchema,
  updateInvoiceStatusSchema,
} from "../schemas/paymentSchema.js";
import { createOnlinePaymentSchema } from "../schemas/dokuPaymentSchema.js";
import {
  createTransactionSchema,
  updateTransactionSchema,
} from "../schemas/transactionSchema.js";
import { categorySchema } from "../schemas/categorySchema.js";
import {
  sppTariffSchema,
  updateSppTariffSchema,
} from "../schemas/sppTariffSchema.js";
import {
  extraEquipmentTariffSchema,
  updateExtraEquipmentTariffSchema,
} from "../schemas/extraEquipmentTariffSchema.js";
import {
  reRegistrationTariffSchema,
  updateReRegistrationTariffSchema,
} from "../schemas/reRegistrationTariffSchema.js";
import {
  sdExtracurricularSchema,
  updateSdExtracurricularSchema,
} from "../schemas/sdExtracurricularSchema.js";
import {
  createFulldayTariffSchema,
  updateFulldayTariffSchema,
} from "../schemas/fulldayTariffSchema.js";

type JsonSchemaObject = Record<string, unknown>;

function toOpenApiSchema(zodSchema: z.ZodTypeAny): JsonSchemaObject {
  const unwrapped =
    zodSchema instanceof z.ZodOptional ? zodSchema.unwrap() : zodSchema;
  const converted = zodToJsonSchema(unwrapped, {
    target: "openApi3",
    $refStrategy: "none",
  }) as JsonSchemaObject;
  const { $schema: _, ...rest } = converted;
  return rest;
}

function extractBodySchema(
  requestSchema: z.ZodObject<{ body: z.ZodTypeAny }>
): JsonSchemaObject {
  return toOpenApiSchema(requestSchema.shape.body);
}

const jsonBody = (schemaRef: string, required = true) => ({
  required,
  content: {
    "application/json": {
      schema: { $ref: `#/components/schemas/${schemaRef}` },
    },
  },
});

const okResponse = (description: string) => ({
  description,
  headers: {
    "X-Request-Id": {
      description: "ID korelasi unik untuk melacak request pada log backend",
      schema: { type: "string" },
    },
  },
  content: {
    "application/json": {
      schema: { $ref: "#/components/schemas/ApiSuccessResponse" },
    },
  },
});

const errorRef = (description: string) => ({
  description,
  content: {
    "application/json": {
      schema: { $ref: "#/components/schemas/ApiErrorResponse" },
    },
  },
});

const cookieAuth = [{ cookieAuth: [] }];

const idPathParam = (description = "ID numerik record") => [
  {
    name: "id",
    in: "path",
    required: true,
    description,
    schema: { type: "integer", minimum: 1 },
  },
];

const crudTariffPaths = (
  tag: string,
  label: string,
  createSchemaRef: string,
  updateSchemaRef: string,
  readRoles = "SUPER_ADMIN, UNIT_ADMIN"
) => ({
  collection: {
    get: {
      tags: [tag],
      summary: `Daftar ${label}`,
      description: `Akses: **${readRoles}**`,
      security: cookieAuth,
      parameters: [
        {
          name: "schoolUnitId",
          in: "query",
          schema: { type: "integer" },
          description: "Filter opsional berdasarkan ID unit sekolah",
        },
      ],
      responses: {
        "200": okResponse(`Daftar ${label} berhasil diambil`),
        "401": errorRef("Sesi tidak valid"),
        "403": errorRef("Akses ditolak"),
      },
    },
    post: {
      tags: [tag],
      summary: `Tambah ${label}`,
      description: "Akses: **SUPER_ADMIN**",
      security: cookieAuth,
      requestBody: jsonBody(createSchemaRef),
      responses: {
        "201": okResponse(`${label} berhasil dibuat`),
        "400": errorRef("Validasi input gagal"),
        "409": errorRef("Data duplikat"),
      },
    },
  },
  item: {
    put: {
      tags: [tag],
      summary: `Perbarui ${label}`,
      description: "Akses: **SUPER_ADMIN**",
      security: cookieAuth,
      parameters: idPathParam(`ID ${label}`),
      requestBody: jsonBody(updateSchemaRef),
      responses: {
        "200": okResponse(`${label} berhasil diperbarui`),
        "400": errorRef("Validasi input gagal"),
        "404": errorRef("Data tidak ditemukan"),
      },
    },
    delete: {
      tags: [tag],
      summary: `Hapus ${label}`,
      description: "Akses: **SUPER_ADMIN** (ditolak 409 jika masih terikat siswa/tagihan)",
      security: cookieAuth,
      parameters: idPathParam(`ID ${label}`),
      responses: {
        "200": okResponse(`${label} berhasil dihapus`),
        "404": errorRef("Data tidak ditemukan"),
        "409": errorRef("Data masih digunakan"),
      },
    },
  },
});

export function buildOpenApiDocument(): Record<string, unknown> {
  const sppTariff = crudTariffPaths("Master Tarif", "Tarif SPP", "CreateSppTariffRequest", "UpdateSppTariffRequest");
  const equipTariff = crudTariffPaths(
    "Master Tarif",
    "Tarif Peralatan Tambahan",
    "CreateExtraEquipmentTariffRequest",
    "UpdateExtraEquipmentTariffRequest"
  );
  const reRegTariff = crudTariffPaths(
    "Master Tarif",
    "Tarif Daftar Ulang",
    "CreateReRegistrationTariffRequest",
    "UpdateReRegistrationTariffRequest"
  );
  const extracur = crudTariffPaths(
    "Master Tarif",
    "Ekstrakurikuler SD",
    "CreateSdExtracurricularRequest",
    "UpdateSdExtracurricularRequest",
    "SUPER_ADMIN, UNIT_ADMIN, WALI_KELAS"
  );
  const fulldayTariff = crudTariffPaths(
    "Master Tarif",
    "Tarif Fullday",
    "CreateFulldayTariffRequest",
    "UpdateFulldayTariffRequest"
  );

  return {
    openapi: "3.1.0",
    info: {
      title: "SIKUAT — API Pembayaran SPP & Manajemen Keuangan Yayasan Al-Uswah",
      version: "1.0.0",
      description:
        "Dokumentasi REST API resmi untuk aplikasi SIKUAT (KB, RA, SD, TPA Yayasan Al-Uswah Delanggu Klaten). Seluruh request body schema dihasilkan langsung dari validasi Zod backend.",
    },
    servers: [
      {
        url: "/",
        description: "Server aktif saat ini",
      },
    ],
    tags: [
      { name: "Health", description: "Health check aplikasi & latensi PostgreSQL" },
      { name: "Auth", description: "Autentikasi cookie JWT, rotating refresh token 12 jam, dan ganti kata sandi" },
      { name: "Users", description: "Manajemen pengguna & reset kata sandi oleh SUPER_ADMIN" },
      { name: "Students", description: "Data siswa, filter unit/kelas, dan import massal" },
      { name: "Parent", description: "Portal wali murid (daftar anak terhubung)" },
      { name: "Invoices", description: "Tagihan SPP/PPDB/Fullday, pembayaran kasir, tunggakan, rekap kelas, dan cek tagihan publik" },
      { name: "Online Payments", description: "Integrasi payment gateway DOKU (fail-closed 503 saat ONLINE_PAYMENT_ENABLED != true)" },
      { name: "Transactions", description: "Buku Kas pemasukan & pengeluaran dengan filter rentang tanggal WIB" },
      { name: "Categories", description: "Master kategori pemasukan & pengeluaran Buku Kas" },
      { name: "Activity Logs", description: "Jejak audit transaksi, login, dan perubahan data" },
      { name: "Master Tarif", description: "Master tarif SPP, peralatan, daftar ulang, ekstrakurikuler SD, dan fullday" },
    ],
    components: {
      securitySchemes: {
        cookieAuth: {
          type: "apiKey",
          in: "cookie",
          name: "token",
          description: "HttpOnly JWT access token (masa aktif 15 menit, diperbarui otomatis via /api/auth/refresh)",
        },
        refreshCookieAuth: {
          type: "apiKey",
          in: "cookie",
          name: "refresh_token",
          description: "HttpOnly rotating refresh token (masa aktif 12 jam, Path=/api/auth)",
        },
      },
      schemas: {
        ApiSuccessResponse: {
          type: "object",
          properties: {
            success: { type: "boolean", example: true },
            message: { type: "string" },
            data: {},
          },
          required: ["success"],
        },
        ApiErrorResponse: {
          type: "object",
          properties: {
            success: { type: "boolean", example: false },
            message: { type: "string" },
            requestId: {
              type: "string",
              description: "Disertakan pada error 5xx untuk penelusuran log backend",
            },
          },
          required: ["success", "message"],
        },
        HealthResponse: {
          type: "object",
          properties: {
            status: { type: "string", enum: ["ok", "error"] },
            timestamp: { type: "string", format: "date-time" },
            uptime: { type: "number" },
            checks: {
              type: "object",
              properties: {
                database: { type: "string", enum: ["up", "down"] },
                databaseLatencyMs: { type: "number" },
              },
              required: ["database", "databaseLatencyMs"],
            },
          },
          required: ["status", "timestamp", "uptime", "checks"],
        },
        LoginRequest: extractBodySchema(loginSchema),
        ChangePasswordRequest: extractBodySchema(changePasswordSchema),
        CreateUserRequest: extractBodySchema(createUserSchema),
        UpdateUserRequest: extractBodySchema(updateUserSchema),
        ResetPasswordRequest: extractBodySchema(resetPasswordSchema),
        CreateStudentRequest: extractBodySchema(createStudentSchema),
        UpdateStudentRequest: extractBodySchema(updateStudentSchema),
        ImportStudentsRequest: extractBodySchema(importStudentsSchema),
        OfflinePaymentRequest: extractBodySchema(offlinePaymentSchema),
        UpdateInvoiceStatusRequest: extractBodySchema(updateInvoiceStatusSchema),
        CreateOnlinePaymentRequest: extractBodySchema(createOnlinePaymentSchema),
        CreateTransactionRequest: extractBodySchema(createTransactionSchema),
        UpdateTransactionRequest: extractBodySchema(updateTransactionSchema),
        CategoryRequest: extractBodySchema(categorySchema),
        CreateSppTariffRequest: extractBodySchema(sppTariffSchema),
        UpdateSppTariffRequest: extractBodySchema(updateSppTariffSchema),
        CreateExtraEquipmentTariffRequest: extractBodySchema(extraEquipmentTariffSchema),
        UpdateExtraEquipmentTariffRequest: extractBodySchema(updateExtraEquipmentTariffSchema),
        CreateReRegistrationTariffRequest: extractBodySchema(reRegistrationTariffSchema),
        UpdateReRegistrationTariffRequest: extractBodySchema(updateReRegistrationTariffSchema),
        CreateSdExtracurricularRequest: extractBodySchema(sdExtracurricularSchema),
        UpdateSdExtracurricularRequest: extractBodySchema(updateSdExtracurricularSchema),
        CreateFulldayTariffRequest: extractBodySchema(createFulldayTariffSchema),
        UpdateFulldayTariffRequest: extractBodySchema(updateFulldayTariffSchema),
      },
    },
    paths: {
      "/health": {
        get: {
          tags: ["Health"],
          summary: "Cek kesehatan server & konektivitas database",
          description: "Akses: **Public** (alias `/api/health`)",
          responses: {
            "200": {
              description: "Server dan PostgreSQL sehat",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/HealthResponse" },
                },
              },
            },
            "503": {
              description: "PostgreSQL tidak terjangkau / timeout",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/HealthResponse" },
                },
              },
            },
          },
        },
      },
      "/api/health": {
        get: {
          tags: ["Health"],
          summary: "Alias endpoint health check",
          description: "Akses: **Public**",
          responses: {
            "200": {
              description: "Server dan PostgreSQL sehat",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/HealthResponse" },
                },
              },
            },
            "503": errorRef("PostgreSQL tidak terjangkau"),
          },
        },
      },

      // Auth
      "/api/auth/login": {
        post: {
          tags: ["Auth"],
          summary: "Login dengan Email atau Nomor HP",
          description:
            "Akses: **Public** (Rate limit 10 req/15 menit). Menerbitkan HttpOnly cookie `token` (15 menit) dan `refresh_token` (12 jam).",
          requestBody: jsonBody("LoginRequest"),
          responses: {
            "200": okResponse("Login berhasil"),
            "400": errorRef("Validasi input gagal"),
            "401": errorRef("Kredensial tidak valid"),
            "429": errorRef("Terlalu banyak percobaan login"),
          },
        },
      },
      "/api/auth/refresh": {
        post: {
          tags: ["Auth"],
          summary: "Rotasi refresh token untuk memperbarui access token",
          description:
            "Menggunakan HttpOnly cookie `refresh_token` (`Path=/api/auth`). Reuse token lama otomatis mencabut seluruh family sesi.",
          security: [{ refreshCookieAuth: [] }],
          responses: {
            "200": okResponse("Sesi berhasil diperbarui"),
            "401": errorRef("Refresh token tidak valid, expired, atau terdeteksi reuse"),
            "429": errorRef("Terlalu banyak permintaan refresh"),
          },
        },
      },
      "/api/auth/me": {
        get: {
          tags: ["Auth"],
          summary: "Profil pengguna yang sedang login",
          security: cookieAuth,
          responses: {
            "200": okResponse("Profil sesi aktif"),
            "401": errorRef("Sesi tidak valid atau telah berakhir"),
          },
        },
      },
      "/api/auth/change-password": {
        post: {
          tags: ["Auth"],
          summary: "Ganti kata sandi mandiri",
          description:
            "Akses: **Semua role terautentikasi**. Memverifikasi sandi saat ini, mencabut sesi perangkat lain, mematikan `mustChangePassword`, dan menerbitkan sesi baru untuk perangkat aktif.",
          security: cookieAuth,
          requestBody: jsonBody("ChangePasswordRequest"),
          responses: {
            "200": okResponse("Kata sandi berhasil diperbarui"),
            "400": errorRef("Kata sandi saat ini salah atau kata sandi baru tidak memenuhi syarat"),
            "401": errorRef("Sesi tidak valid"),
          },
        },
      },
      "/api/auth/logout": {
        post: {
          tags: ["Auth"],
          summary: "Logout sesi aktif",
          description: "Mencabut refresh token terkait, menaikkan `tokenVersion` di DB, dan menghapus cookie sesi.",
          responses: {
            "200": okResponse("Logout berhasil"),
          },
        },
      },
      "/api/auth/logout-all": {
        post: {
          tags: ["Auth"],
          summary: "Keluar dari seluruh perangkat aktif",
          security: cookieAuth,
          responses: {
            "200": okResponse("Berhasil keluar dari seluruh perangkat"),
            "401": errorRef("Sesi tidak valid"),
          },
        },
      },

      // Users
      "/api/users": {
        get: {
          tags: ["Users"],
          summary: "Daftar semua akun pengguna",
          description: "Akses: **SUPER_ADMIN**",
          security: cookieAuth,
          parameters: [
            {
              name: "role",
              in: "query",
              schema: { type: "string", enum: ["SUPER_ADMIN", "UNIT_ADMIN", "WALI_KELAS", "PARENT"] },
            },
          ],
          responses: {
            "200": okResponse("Daftar pengguna berhasil diambil"),
            "403": errorRef("Hanya SUPER_ADMIN"),
          },
        },
        post: {
          tags: ["Users"],
          summary: "Buat akun pengguna baru",
          description: "Akses: **SUPER_ADMIN**",
          security: cookieAuth,
          requestBody: jsonBody("CreateUserRequest"),
          responses: {
            "201": okResponse("Akun pengguna berhasil dibuat"),
            "400": errorRef("Validasi input gagal"),
            "409": errorRef("Email / Nomor HP sudah terdaftar"),
          },
        },
      },
      "/api/users/{id}": {
        put: {
          tags: ["Users"],
          summary: "Perbarui data akun pengguna",
          description: "Akses: **SUPER_ADMIN**. Perubahan password/role/unit otomatis mencabut sesi lama target.",
          security: cookieAuth,
          parameters: idPathParam("ID pengguna"),
          requestBody: jsonBody("UpdateUserRequest"),
          responses: {
            "200": okResponse("Data pengguna berhasil diperbarui"),
            "404": errorRef("User tidak ditemukan"),
          },
        },
        delete: {
          tags: ["Users"],
          summary: "Hapus akun pengguna",
          description: "Akses: **SUPER_ADMIN** (tidak bisa hapus diri sendiri atau PARENT yang masih punya siswa).",
          security: cookieAuth,
          parameters: idPathParam("ID pengguna"),
          responses: {
            "200": okResponse("Akun pengguna berhasil dihapus"),
            "400": errorRef("Tidak diizinkan menghapus akun terkait"),
            "404": errorRef("User tidak ditemukan"),
          },
        },
      },
      "/api/users/{id}/reset-password": {
        post: {
          tags: ["Users"],
          summary: "Reset kata sandi pengguna oleh SUPER_ADMIN",
          description:
            "Akses: **SUPER_ADMIN**. Menghasilkan sandi sementara 10 karakter (atau gunakan `newPassword` opsional), menyetel `mustChangePassword = true`, dan mencabut seluruh sesi target.",
          security: cookieAuth,
          parameters: idPathParam("ID pengguna target"),
          requestBody: jsonBody("ResetPasswordRequest", false),
          responses: {
            "200": okResponse("Kata sandi berhasil direset dan sandi sementara dikembalikan sekali"),
            "400": errorRef("Tidak bisa mereset akun sendiri atau password lemah"),
            "403": errorRef("Hanya SUPER_ADMIN"),
            "404": errorRef("User tidak ditemukan"),
          },
        },
      },

      // Students
      "/api/students": {
        get: {
          tags: ["Students"],
          summary: "Daftar siswa dengan filter & isolasi unit/kelas",
          description: "Akses: **SUPER_ADMIN, UNIT_ADMIN, WALI_KELAS**",
          security: cookieAuth,
          parameters: [
            { name: "schoolUnitId", in: "query", schema: { type: "integer" } },
            { name: "className", in: "query", schema: { type: "string" } },
            { name: "status", in: "query", schema: { type: "string", enum: ["ACTIVE", "GRADUATED", "DROPPED_OUT"] } },
            { name: "search", in: "query", schema: { type: "string" } },
            { name: "excludePpdb", in: "query", schema: { type: "string", enum: ["true", "false"] } },
            { name: "onlyPpdb", in: "query", schema: { type: "string", enum: ["true", "false"] } },
          ],
          responses: {
            "200": okResponse("Daftar siswa berhasil diambil"),
            "401": errorRef("Sesi tidak valid"),
          },
        },
        post: {
          tags: ["Students"],
          summary: "Tambah siswa baru beserta akun wali murid",
          description: "Akses: **SUPER_ADMIN, UNIT_ADMIN**",
          security: cookieAuth,
          requestBody: jsonBody("CreateStudentRequest"),
          responses: {
            "201": okResponse("Siswa berhasil dibuat"),
            "400": errorRef("Validasi input gagal"),
            "409": errorRef("NIS sudah terdaftar"),
          },
        },
      },
      "/api/students/{id}": {
        put: {
          tags: ["Students"],
          summary: "Perbarui data siswa",
          description: "Akses: **SUPER_ADMIN, UNIT_ADMIN**",
          security: cookieAuth,
          parameters: idPathParam("ID siswa"),
          requestBody: jsonBody("UpdateStudentRequest"),
          responses: {
            "200": okResponse("Data siswa berhasil diperbarui"),
            "404": errorRef("Siswa tidak ditemukan"),
          },
        },
        delete: {
          tags: ["Students"],
          summary: "Hapus data siswa",
          description: "Akses: **SUPER_ADMIN, UNIT_ADMIN**",
          security: cookieAuth,
          parameters: idPathParam("ID siswa"),
          responses: {
            "200": okResponse("Siswa berhasil dihapus"),
            "404": errorRef("Siswa tidak ditemukan"),
          },
        },
      },
      "/api/students/import": {
        post: {
          tags: ["Students"],
          summary: "Import massal data siswa dari Excel/JSON",
          description: "Akses: **SUPER_ADMIN, UNIT_ADMIN**",
          security: cookieAuth,
          requestBody: jsonBody("ImportStudentsRequest"),
          responses: {
            "200": okResponse("Import siswa selesai diproses"),
            "400": errorRef("Format payload import tidak valid"),
          },
        },
      },

      // Parent
      "/api/parent/children": {
        get: {
          tags: ["Parent"],
          summary: "Daftar anak yang terhubung dengan akun wali murid",
          description: "Akses: **PARENT**",
          security: cookieAuth,
          responses: {
            "200": okResponse("Daftar siswa anak berhasil diambil"),
            "403": errorRef("Khusus akun PARENT"),
          },
        },
      },

      // Invoices
      "/api/invoices": {
        get: {
          tags: ["Invoices"],
          summary: "Daftar invoice dengan filter unit, tipe, status, & paginasi",
          description: "Akses: **SUPER_ADMIN, UNIT_ADMIN**",
          security: cookieAuth,
          parameters: [
            { name: "schoolUnitId", in: "query", schema: { type: "integer" } },
            { name: "status", in: "query", schema: { type: "string", enum: ["PENDING", "PARTIAL", "PAID"] } },
            { name: "invoiceType", in: "query", schema: { type: "string" } },
            { name: "month", in: "query", schema: { type: "integer" } },
            { name: "year", in: "query", schema: { type: "integer" } },
            { name: "page", in: "query", schema: { type: "integer", default: 1 } },
            { name: "limit", in: "query", schema: { type: "integer", default: 50 } },
          ],
          responses: {
            "200": okResponse("Daftar invoice berhasil diambil"),
          },
        },
      },
      "/api/invoices/pay-offline": {
        post: {
          tags: ["Invoices"],
          summary: "Catat pembayaran offline / transfer manual (atomik)",
          description: "Akses: **SUPER_ADMIN, UNIT_ADMIN**",
          security: cookieAuth,
          requestBody: jsonBody("OfflinePaymentRequest"),
          responses: {
            "200": okResponse("Pembayaran berhasil dicatat"),
            "400": errorRef("Nominal atau parameter pembayaran tidak valid"),
            "404": errorRef("Siswa tidak ditemukan"),
          },
        },
      },
      "/api/invoices/unpaid": {
        get: {
          tags: ["Invoices"],
          summary: "Daftar tunggakan SPP per bulan & tahun",
          description: "Akses: **Terautentikasi** (isolasi otomatis sesuai role/unit/kelas)",
          security: cookieAuth,
          parameters: [
            { name: "month", in: "query", schema: { type: "integer" } },
            { name: "year", in: "query", schema: { type: "integer" } },
            { name: "schoolUnitId", in: "query", schema: { type: "integer" } },
            { name: "className", in: "query", schema: { type: "string" } },
          ],
          responses: {
            "200": okResponse("Daftar tunggakan berhasil diambil"),
          },
        },
      },
      "/api/invoices/class-recap": {
        get: {
          tags: ["Invoices"],
          summary: "Rekap pembayaran SPP per kelas",
          description: "Akses: **SUPER_ADMIN, UNIT_ADMIN, WALI_KELAS**",
          security: cookieAuth,
          parameters: [
            { name: "year", in: "query", schema: { type: "integer" } },
            { name: "schoolUnitId", in: "query", schema: { type: "integer" } },
            { name: "className", in: "query", schema: { type: "string" } },
          ],
          responses: {
            "200": okResponse("Rekap kelas berhasil diambil"),
          },
        },
      },
      "/api/invoices/student/{studentNumber}": {
        get: {
          tags: ["Invoices"],
          summary: "Cek rincian tagihan siswa berdasarkan NIS",
          description:
            "Akses: **Public / Optional Auth** (rate-limited). PII (nama wali/kontak) otomatis dimasking untuk pengunjung publik.",
          parameters: [
            {
              name: "studentNumber",
              in: "path",
              required: true,
              schema: { type: "string" },
              description: "NIS siswa",
            },
            { name: "year", in: "query", schema: { type: "integer" } },
          ],
          responses: {
            "200": okResponse("Rincian tagihan siswa berhasil diambil"),
            "404": errorRef("Siswa tidak ditemukan"),
            "429": errorRef("Terlalu banyak permintaan cek tagihan"),
          },
        },
      },
      "/api/invoices/{id}/status": {
        put: {
          tags: ["Invoices"],
          summary: "Ubah status invoice (PAID / PENDING / PARTIAL)",
          description: "Akses: **SUPER_ADMIN, UNIT_ADMIN**",
          security: cookieAuth,
          parameters: idPathParam("ID invoice"),
          requestBody: jsonBody("UpdateInvoiceStatusRequest"),
          responses: {
            "200": okResponse("Status invoice berhasil diperbarui"),
            "404": errorRef("Invoice tidak ditemukan"),
          },
        },
      },
      "/api/invoices/{id}": {
        delete: {
          tags: ["Invoices"],
          summary: "Hapus invoice PENDING",
          description: "Akses: **SUPER_ADMIN, UNIT_ADMIN** (ditolak jika status PAID / memiliki transaksi).",
          security: cookieAuth,
          parameters: idPathParam("ID invoice"),
          responses: {
            "200": okResponse("Invoice berhasil dihapus"),
            "400": errorRef("Invoice PAID tidak boleh dihapus langsung"),
            "404": errorRef("Invoice tidak ditemukan"),
          },
        },
      },

      // Online Payments (DOKU)
      "/api/payments/online/create": {
        post: {
          tags: ["Online Payments"],
          summary: "Buat order pembayaran online DOKU",
          description: "Fail-closed **503** selama `ONLINE_PAYMENT_ENABLED !== \"true\"`.",
          requestBody: jsonBody("CreateOnlinePaymentRequest"),
          responses: {
            "201": okResponse("Payment order berhasil dibuat"),
            "503": errorRef("Layanan pembayaran online sedang dalam mode pemeliharaan"),
          },
        },
      },
      "/api/payments/online/{orderId}/status": {
        get: {
          tags: ["Online Payments"],
          summary: "Cek status pembayaran online DOKU",
          description: "Fail-closed **503** selama `ONLINE_PAYMENT_ENABLED !== \"true\"`.",
          parameters: [
            { name: "orderId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": okResponse("Status payment order berhasil diambil"),
            "503": errorRef("Layanan pembayaran online sedang dalam mode pemeliharaan"),
          },
        },
      },
      "/api/payments/webhook/doku": {
        post: {
          tags: ["Online Payments"],
          summary: "Webhook notifikasi pembayaran dari DOKU",
          description: "Diverifikasi via HMAC-SHA256 signature & replay window; fail-closed **503** saat nonaktif.",
          responses: {
            "200": okResponse("Webhook berhasil diproses (idempoten)"),
            "401": errorRef("Signature webhook tidak valid"),
            "503": errorRef("Layanan pembayaran online tidak aktif"),
          },
        },
      },

      // Transactions (Buku Kas)
      "/api/transactions": {
        get: {
          tags: ["Transactions"],
          summary: "Buku Kas (riwayat transaksi pemasukan & pengeluaran)",
          description: "Akses: **SUPER_ADMIN, UNIT_ADMIN**. Mendukung filter rentang tanggal WIB (`startDate` & `endDate`).",
          security: cookieAuth,
          parameters: [
            { name: "schoolUnitId", in: "query", schema: { type: "integer" } },
            { name: "type", in: "query", schema: { type: "string", enum: ["INCOME", "EXPENSE"] } },
            { name: "startDate", in: "query", schema: { type: "string", format: "date" }, description: "YYYY-MM-DD (WIB)" },
            { name: "endDate", in: "query", schema: { type: "string", format: "date" }, description: "YYYY-MM-DD (WIB)" },
            { name: "page", in: "query", schema: { type: "integer" } },
            { name: "limit", in: "query", schema: { type: "integer" } },
          ],
          responses: {
            "200": okResponse("Data Buku Kas & ringkasan saldo berhasil diambil"),
          },
        },
        post: {
          tags: ["Transactions"],
          summary: "Catat transaksi kas manual",
          description: "Akses: **SUPER_ADMIN, UNIT_ADMIN**",
          security: cookieAuth,
          requestBody: jsonBody("CreateTransactionRequest"),
          responses: {
            "201": okResponse("Transaksi berhasil dicatat"),
            "400": errorRef("Validasi input gagal"),
          },
        },
      },
      "/api/transactions/{id}": {
        put: {
          tags: ["Transactions"],
          summary: "Edit transaksi kas manual",
          description: "Akses: **SUPER_ADMIN** (transaksi terkait invoice dilindungi).",
          security: cookieAuth,
          parameters: idPathParam("ID transaksi"),
          requestBody: jsonBody("UpdateTransactionRequest"),
          responses: {
            "200": okResponse("Transaksi berhasil diperbarui"),
            "403": errorRef("Hanya SUPER_ADMIN"),
          },
        },
        delete: {
          tags: ["Transactions"],
          summary: "Hapus transaksi kas manual",
          description: "Akses: **SUPER_ADMIN**",
          security: cookieAuth,
          parameters: idPathParam("ID transaksi"),
          responses: {
            "200": okResponse("Transaksi berhasil dihapus"),
            "403": errorRef("Hanya SUPER_ADMIN"),
          },
        },
      },

      // Categories
      "/api/categories": {
        get: {
          tags: ["Categories"],
          summary: "Daftar kategori transaksi keuangan",
          description: "Akses: **SUPER_ADMIN, UNIT_ADMIN**",
          security: cookieAuth,
          responses: {
            "200": okResponse("Daftar kategori berhasil diambil"),
          },
        },
        post: {
          tags: ["Categories"],
          summary: "Tambah kategori transaksi",
          description: "Akses: **SUPER_ADMIN, UNIT_ADMIN**",
          security: cookieAuth,
          requestBody: jsonBody("CategoryRequest"),
          responses: {
            "201": okResponse("Kategori berhasil dibuat"),
          },
        },
      },
      "/api/categories/{id}": {
        put: {
          tags: ["Categories"],
          summary: "Perbarui kategori transaksi",
          description: "Akses: **SUPER_ADMIN, UNIT_ADMIN**",
          security: cookieAuth,
          parameters: idPathParam("ID kategori"),
          requestBody: jsonBody("CategoryRequest"),
          responses: {
            "200": okResponse("Kategori berhasil diperbarui"),
          },
        },
        delete: {
          tags: ["Categories"],
          summary: "Hapus kategori transaksi",
          description: "Akses: **SUPER_ADMIN, UNIT_ADMIN**",
          security: cookieAuth,
          parameters: idPathParam("ID kategori"),
          responses: {
            "200": okResponse("Kategori berhasil dihapus"),
          },
        },
      },

      // Activity Logs
      "/api/activity-logs": {
        get: {
          tags: ["Activity Logs"],
          summary: "Daftar log aktivitas sistem & audit keamanan",
          description: "Akses: **SUPER_ADMIN**",
          security: cookieAuth,
          parameters: [
            { name: "action", in: "query", schema: { type: "string" } },
            { name: "search", in: "query", schema: { type: "string" } },
            { name: "page", in: "query", schema: { type: "integer", default: 1 } },
            { name: "limit", in: "query", schema: { type: "integer", default: 50 } },
          ],
          responses: {
            "200": okResponse("Daftar log aktivitas berhasil diambil"),
            "403": errorRef("Hanya SUPER_ADMIN"),
          },
        },
      },

      // Master Tariffs (5 route groups)
      "/api/spp-tariffs": sppTariff.collection,
      "/api/spp-tariffs/{id}": sppTariff.item,
      "/api/extra-equipment-tariffs": equipTariff.collection,
      "/api/extra-equipment-tariffs/{id}": equipTariff.item,
      "/api/re-registration-tariffs": reRegTariff.collection,
      "/api/re-registration-tariffs/{id}": reRegTariff.item,
      "/api/sd-extracurriculars": extracur.collection,
      "/api/sd-extracurriculars/{id}": extracur.item,
      "/api/fullday-tariffs": fulldayTariff.collection,
      "/api/fullday-tariffs/{id}": fulldayTariff.item,
    },
  };
}
