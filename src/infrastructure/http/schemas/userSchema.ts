import { z } from "zod";

const nullableEmail = z
  .union([z.string().trim().email({ message: "Format email tidak valid" }), z.literal(""), z.null()])
  .optional()
  .transform((val) => (val === "" ? null : val));

const roleEnum = z.enum(["SUPER_ADMIN", "UNIT_ADMIN", "WALI_KELAS", "PARENT"], {
  required_error: "Peran pengguna wajib diisi",
});

export const userIdParamSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, { message: "ID pengguna harus berupa angka bulat positif" }),
  }),
});

export const createUserSchema = z.object({
  body: z.object({
    name: z.string({ required_error: "Nama lengkap wajib diisi" }).trim().min(1).max(255),
    email: nullableEmail,
    phoneNumber: z.string({ required_error: "Nomor HP wajib diisi" }).trim().min(6).max(20),
    password: z.string({ required_error: "Password wajib diisi" }).min(6, {
      message: "Password minimal 6 karakter",
    }),
    role: roleEnum,
    schoolUnitId: z.number().int().positive().nullable().optional(),
    className: z.string().trim().max(50).nullable().optional(),
  }),
});

export const updateUserSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, { message: "ID pengguna harus berupa angka bulat positif" }),
  }),
  body: z.object({
    name: z.string().trim().min(1).max(255).optional(),
    email: nullableEmail,
    phoneNumber: z.string().trim().min(6).max(20).optional(),
    password: z
      .union([z.string().min(6, { message: "Password minimal 6 karakter" }), z.literal("")])
      .optional()
      .transform((val) => (val === "" ? undefined : val)),
    role: roleEnum.optional(),
    schoolUnitId: z.number().int().positive().nullable().optional(),
    className: z.string().trim().max(50).nullable().optional(),
  }),
});

export const resetPasswordSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, { message: "ID pengguna harus berupa angka bulat positif" }),
  }),
  body: z
    .object({
      newPassword: z
        .union([
          z
            .string()
            .min(8, { message: "Kata sandi baru minimal 8 karakter" })
            .max(128, { message: "Kata sandi baru maksimal 128 karakter" })
            .refine((val) => /[A-Za-z]/.test(val) && /[0-9]/.test(val), {
              message: "Kata sandi baru wajib mengandung kombinasi huruf dan angka",
            }),
          z.literal(""),
        ])
        .optional()
        .transform((val) => (val === "" ? undefined : val)),
    })
    .optional(),
});
