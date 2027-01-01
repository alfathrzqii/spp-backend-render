import { z } from "zod";

export const createOnlinePaymentSchema = z.object({
  body: z.object({
    studentNumber: z
      .string({ required_error: "NIS siswa wajib diisi" })
      .trim()
      .min(3, { message: "NIS siswa tidak valid" })
      .max(50, { message: "NIS siswa terlalu panjang" }),
    paymentMethod: z
      .string({ required_error: "Metode pembayaran wajib diisi" })
      .trim()
      .min(2)
      .max(50)
      .default("CHECKOUT"),
    callbackUrl: z.string().url({ message: "URL callback tidak valid" }).optional(),
    items: z
      .array(
        z.object({
          month: z.number().int().min(1).max(12),
          year: z.number().int().min(2000).max(2100),
          invoiceType: z.enum([
            "SPP",
            "FULLDAY",
            "UANG_PENGEMBANGAN",
            "DAFTAR_ULANG",
            "UANG_PERALATAN",
            "EKSTRAKURIKULER",
            "SERAGAM",
          ]),
        })
      )
      .min(1, { message: "Minimal pilih 1 item tagihan" })
      .max(24, { message: "Maksimal 24 item per transaksi" }),
  }),
});

export const getOnlinePaymentStatusSchema = z.object({
  params: z.object({
    orderId: z
      .string()
      .trim()
      .min(3, { message: "Order ID tidak valid" })
      .max(100, { message: "Order ID terlalu panjang" })
      .regex(/^[A-Za-z0-9_-]+$/, { message: "Format Order ID tidak valid" }),
  }),
});
