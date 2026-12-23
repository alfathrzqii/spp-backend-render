import { z } from "zod";

export const createTransactionSchema = z.object({
  body: z.object({
    type: z.enum(["INCOME", "EXPENSE"], {
      required_error: "Tipe transaksi wajib diisi (INCOME/EXPENSE)",
    }),
    categoryId: z.number({ required_error: "ID kategori wajib diisi" }).int(),
    paymentMethod: z.enum(["CASH", "TRANSFER"], {
      required_error: "Metode pembayaran wajib diisi (CASH/TRANSFER)",
    }),
    amount: z
      .number({ required_error: "Nominal transaksi wajib diisi" })
      .int()
      .positive({ message: "Nominal harus bilangan bulat positif" }),
    description: z.string().optional(),
    schoolUnitId: z.number().int().positive().optional(),
  }),
});

export const updateTransactionSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, { message: "ID transaksi harus berupa angka bulat positif" }),
  }),
  body: z.object({
    type: z.enum(["INCOME", "EXPENSE"]).optional(),
    categoryId: z.number().int().positive().optional(),
    paymentMethod: z.enum(["CASH", "TRANSFER", "MIDTRANS"]).optional(),
    amount: z
      .number()
      .int({ message: "Nominal harus bilangan bulat" })
      .positive({ message: "Nominal harus bilangan bulat positif" })
      .optional(),
    description: z.string().optional(),
    schoolUnitId: z.number().int().positive().optional(),
  }),
});
