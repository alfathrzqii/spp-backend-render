import { z } from "zod";

export const offlinePaymentSchema = z.object({
  body: z.object({
    studentNumber: z.string({ required_error: "Nomor induk siswa wajib diisi" }),
    month: z
      .number({ required_error: "Bulan wajib diisi" })
      .int()
      .min(1, { message: "Bulan harus antara 1-12" })
      .max(12, { message: "Bulan harus antara 1-12" }),
    year: z
      .number({ required_error: "Tahun wajib diisi" })
      .int()
      .min(2000, { message: "Tahun tidak valid" }),
    invoiceType: z.enum(
      [
        "SPP",
        "FULLDAY",
        "UANG_PENGEMBANGAN",
        "DAFTAR_ULANG",
        "UANG_PERALATAN",
        "EKSTRAKURIKULER",
        "SERAGAM",
      ],
      {
        required_error: "Tipe invoice wajib diisi",
      }
    ),
    paymentAmount: z.number().int().min(0).optional(),
    paymentMethod: z.enum(["CASH", "TRANSFER", "cash", "transfer", "tf_manual"]).optional(),
  }),
});

export const invoiceIdParamSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, { message: "ID tagihan harus berupa angka bulat positif" }),
  }),
});

export const updateInvoiceStatusSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, { message: "ID tagihan harus berupa angka bulat positif" }),
  }),
  body: z.object({
    status: z.enum(["PAID", "PENDING"], {
      required_error: "Status tagihan wajib diisi (PAID/PENDING)",
    }),
    paymentMethod: z.enum(["CASH", "TRANSFER", "cash", "transfer", "tf_manual"]).optional(),
  }),
});
