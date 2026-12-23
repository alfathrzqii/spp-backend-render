import { z } from "zod";

export const createStudentSchema = z.object({
  body: z.object({
    studentNumber: z
      .string({ required_error: "Nomor induk siswa wajib diisi" })
      .min(3, { message: "Nomor induk/pendaftaran minimal 3 karakter" })
      .max(50, { message: "Nomor induk/pendaftaran maksimal 50 karakter" }),
    name: z.string({ required_error: "Nama siswa wajib diisi" }),
    className: z.string({ required_error: "Kelas wajib diisi" }),
    schoolUnitId: z.number({ required_error: "ID unit sekolah wajib diisi" }).int(),
    enrollmentYear: z.number({ required_error: "Tahun angkatan wajib diisi" }).int(),
    discountAmount: z.number().min(0).optional(),
    discountEquipment: z.number().min(0).optional(),
    discountExtracurricular: z.number().min(0).optional(),
    registrationStatus: z.string().optional().default("BARU"),
    isFullday: z.boolean().optional(),
    parentName: z.string({ required_error: "Nama orang tua wajib diisi" }),
    parentEmail: z
      .string()
      .email({ message: "Format email tidak valid" })
      .optional()
      .nullable(),
    parentPhoneNumber: z.string({ required_error: "Nomor HP orang tua wajib diisi" }),
    birthDate: z.string().optional().nullable(),
    sdExtracurricularIds: z.array(z.number().int()).optional(),
  }),
});

export const studentIdParamSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, { message: "ID siswa harus berupa angka bulat positif" }),
  }),
});

export const updateStudentSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, { message: "ID siswa harus berupa angka bulat positif" }),
  }),
  body: z.object({
    name: z.string().trim().min(1).max(255).optional(),
    className: z.string().trim().min(1).max(50).optional(),
    schoolUnitId: z.number().int().positive().optional(),
    enrollmentYear: z.number().int().min(2000).max(2100).optional(),
    discountAmount: z.number().min(0).optional(),
    discountEquipment: z.number().min(0).optional(),
    discountExtracurricular: z.number().min(0).optional(),
    registrationStatus: z.string().trim().max(50).optional(),
    isFullday: z.boolean().optional(),
    birthDate: z.string().optional().nullable(),
    parentName: z.string().trim().min(1).max(255).optional(),
    parentEmail: z
      .union([z.string().trim().email({ message: "Format email tidak valid" }), z.literal(""), z.null()])
      .optional()
      .transform((val) => (val === "" ? null : val)),
    parentPhoneNumber: z.string().trim().min(4).max(20).optional(),
    status: z.string().trim().min(1).max(20).optional(),
    sdExtracurricularIds: z.array(z.number().int().positive()).optional(),
  }),
});

export const importStudentsSchema = z.object({
  body: z.object({
    rows: z
      .array(z.record(z.unknown()))
      .min(1, { message: "Data import tidak boleh kosong" })
      .max(2000, { message: "Maksimal 2000 baris siswa per kali import" }),
  }),
});
