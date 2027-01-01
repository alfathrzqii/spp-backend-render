import { z } from "zod";

const strongNewPassword = z
  .string({ required_error: "Kata sandi baru wajib diisi" })
  .min(8, { message: "Kata sandi baru minimal 8 karakter" })
  .max(128, { message: "Kata sandi baru maksimal 128 karakter" })
  .refine((val) => /[A-Za-z]/.test(val) && /[0-9]/.test(val), {
    message: "Kata sandi baru wajib mengandung kombinasi huruf dan angka",
  });

export const loginSchema = z.object({
  body: z.object({
    identifier: z.string({ required_error: "Email atau Nomor HP wajib diisi" }),
    password: z
      .string({ required_error: "Password wajib diisi" })
      .min(6, { message: "Password minimal 6 karakter" }),
  }),
});

export const changePasswordSchema = z.object({
  body: z.object({
    currentPassword: z
      .string({ required_error: "Kata sandi saat ini wajib diisi" })
      .min(1, { message: "Kata sandi saat ini wajib diisi" }),
    newPassword: strongNewPassword,
  }),
});
