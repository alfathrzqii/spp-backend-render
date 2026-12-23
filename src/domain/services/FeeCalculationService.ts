import { InvoiceType } from "../enums/index.js";

export type SchoolUnitCode = "KB" | "RA" | "SD" | "TPA" | "UNKNOWN";

export interface FeeStudentSnapshot {
  schoolUnitId: number;
  schoolUnitName?: string | null | undefined;
  className: string;
  enrollmentYear: number;
  discountAmount: number;
  discountEquipment?: number | undefined;
  discountExtracurricular?: number | undefined;
  registrationStatus?: string | undefined;
  isFullday?: boolean | undefined;
  sdExtracurriculars?: Array<{ fee?: number | undefined; sdExtracurricular?: { price?: number | undefined } | undefined }> | undefined;
}

export interface SppTariffSnapshot {
  amount: number;
  developmentFee?: number | undefined;
  reRegistrationFee?: number | undefined;
  uniformFee?: number | undefined;
}

export interface ReRegistrationTariffSnapshot {
  newStudentFee: number;
  promotionFee: number;
  repeatFee: number;
}

export interface ExtraEquipmentTariffSnapshot {
  equipmentFeeNew: number;
  extracurricularFeeNew: number;
  equipmentFeePromotion: number;
  extracurricularFeePromotion: number;
  equipmentFeeRepeat: number;
  extracurricularFeeRepeat: number;
  equipmentFee: number;
  extracurricularFee: number;
}

export interface FulldayTariffSnapshot {
  monthlyFee: number;
}

export interface CalculatedFeeResult {
  baseAmount: number;
  discountApplied: number;
  netAmount: number;
}

export const DEFAULT_SYSTEM_START_YEAR = 2026;
export const DEFAULT_SYSTEM_START_MONTH = 7;

export function resolveSchoolUnitCode(
  schoolUnitId: number,
  schoolUnitName?: string | null
): SchoolUnitCode {
  if (schoolUnitName) {
    const cleanName = schoolUnitName.trim().toUpperCase();
    if (cleanName === "KB" || cleanName.includes("KB")) return "KB";
    if (cleanName === "RA" || cleanName === "TK" || cleanName.includes("RA")) return "RA";
    if (cleanName === "SD" || cleanName.includes("SD")) return "SD";
    if (cleanName === "TPA" || cleanName.includes("TPA")) return "TPA";
  }

  if (schoolUnitId === 1) return "KB";
  if (schoolUnitId === 2) return "RA";
  if (schoolUnitId === 3) return "SD";
  if (schoolUnitId === 4) return "TPA";
  return "UNKNOWN";
}

export function resolveExtraEquipmentLevel(
  unitCode: SchoolUnitCode,
  className: string,
  isPpdb: boolean = false
): "KB" | "A" | "B" | null {
  if (unitCode === "KB") {
    return "KB";
  }
  if (unitCode !== "RA") {
    return null;
  }
  if (isPpdb) {
    return "A";
  }

  // Parsing token kelas RA: tangani "B", "B1", "RA B1", "TK B2", "Kelompok B",
  // tanpa salah klasifikasi nama seperti "Bintang A1"
  const tokens = (className || "")
    .trim()
    .toUpperCase()
    .split(/[\s\-_/().,]+/)
    .filter(Boolean);

  for (const token of tokens) {
    if (token === "B" || /^B\d+$/.test(token)) {
      return "B";
    }
  }

  return "A";
}

export function resolveSplitExtraTariff(
  extraTariff: ExtraEquipmentTariffSnapshot | null | undefined,
  registrationStatus?: string
): { equipmentFee: number; extracurricularFee: number } {
  if (!extraTariff) {
    return { equipmentFee: 0, extracurricularFee: 0 };
  }

  const status = (registrationStatus || "BARU").trim().toUpperCase();

  // Jika ada tarif split yang terkonfigurasi (> 0), hormati angka 0 secara eksplisit (bebas biaya)
  // dan jangan jatuh ke kolom legacy fallback akibat falsy `||`.
  const hasSplitEquip =
    extraTariff.equipmentFeeNew > 0 ||
    extraTariff.equipmentFeePromotion > 0 ||
    extraTariff.equipmentFeeRepeat > 0;

  let equipmentFee: number;
  if (hasSplitEquip) {
    if (status === "NAIK_KELAS") {
      equipmentFee = extraTariff.equipmentFeePromotion;
    } else if (status === "TINGGAL_KELAS") {
      equipmentFee = extraTariff.equipmentFeeRepeat;
    } else {
      equipmentFee = extraTariff.equipmentFeeNew;
    }
  } else {
    equipmentFee = extraTariff.equipmentFee;
  }

  const hasSplitExtra =
    extraTariff.extracurricularFeeNew > 0 ||
    extraTariff.extracurricularFeePromotion > 0 ||
    extraTariff.extracurricularFeeRepeat > 0;

  let extracurricularFee: number;
  if (hasSplitExtra) {
    if (status === "NAIK_KELAS") {
      extracurricularFee = extraTariff.extracurricularFeePromotion;
    } else if (status === "TINGGAL_KELAS") {
      extracurricularFee = extraTariff.extracurricularFeeRepeat;
    } else {
      extracurricularFee = extraTariff.extracurricularFeeNew;
    }
  } else {
    extracurricularFee = extraTariff.extracurricularFee;
  }

  return {
    equipmentFee: Math.max(0, Math.round(equipmentFee || 0)),
    extracurricularFee: Math.max(0, Math.round(extracurricularFee || 0)),
  };
}

export function resolveReRegistrationFee(
  sppTariff: SppTariffSnapshot,
  reRegistrationTariff: ReRegistrationTariffSnapshot | null | undefined,
  registrationStatus?: string
): number {
  if (reRegistrationTariff) {
    const status = (registrationStatus || "BARU").trim().toUpperCase();
    if (status === "NAIK_KELAS") {
      return Math.max(0, Math.round(reRegistrationTariff.promotionFee || 0));
    }
    if (status === "TINGGAL_KELAS") {
      return Math.max(0, Math.round(reRegistrationTariff.repeatFee || 0));
    }
    return Math.max(0, Math.round(reRegistrationTariff.newStudentFee || 0));
  }

  return Math.max(0, Math.round(sppTariff.reRegistrationFee || 0));
}

export function calculateSdExtracurricularFee(
  sdExtracurriculars: FeeStudentSnapshot["sdExtracurriculars"]
): number {
  if (!sdExtracurriculars || sdExtracurriculars.length === 0) {
    return 0;
  }

  return sdExtracurriculars.reduce((sum, item) => {
    const rawFee = item.fee ?? item.sdExtracurricular?.price ?? 0;
    return sum + Math.max(0, Math.round(rawFee));
  }, 0);
}

export function calculateInvoiceFee(params: {
  invoiceType: InvoiceType | string;
  student: FeeStudentSnapshot;
  sppTariff: SppTariffSnapshot;
  reRegistrationTariff?: ReRegistrationTariffSnapshot | null | undefined;
  extraEquipmentTariff?: ExtraEquipmentTariffSnapshot | null | undefined;
  fulldayTariff?: FulldayTariffSnapshot | null | undefined;
}): CalculatedFeeResult {
  const {
    invoiceType,
    student,
    sppTariff,
    reRegistrationTariff,
    extraEquipmentTariff,
    fulldayTariff,
  } = params;

  const unitCode = resolveSchoolUnitCode(student.schoolUnitId, student.schoolUnitName);
  const typeStr = String(invoiceType).toUpperCase();

  let baseAmount = 0;
  let rawDiscount = 0;

  if (typeStr === InvoiceType.SPP) {
    baseAmount = Math.max(0, Math.round(sppTariff.amount || 0));
    rawDiscount = Math.max(0, Math.round(student.discountAmount || 0));
  } else if (typeStr === InvoiceType.UANG_PENGEMBANGAN) {
    baseAmount = Math.max(0, Math.round(sppTariff.developmentFee || 0));
  } else if (typeStr === InvoiceType.DAFTAR_ULANG) {
    baseAmount = resolveReRegistrationFee(sppTariff, reRegistrationTariff, student.registrationStatus);
  } else if (typeStr === InvoiceType.SERAGAM) {
    baseAmount = unitCode === "SD" ? 0 : Math.max(0, Math.round(sppTariff.uniformFee || 0));
  } else if (typeStr === InvoiceType.UANG_PERALATAN) {
    if (unitCode === "KB" || unitCode === "RA") {
      baseAmount = resolveSplitExtraTariff(extraEquipmentTariff, student.registrationStatus).equipmentFee;
    }
    rawDiscount = Math.max(0, Math.round(student.discountEquipment || 0));
  } else if (typeStr === InvoiceType.EKSTRAKURIKULER) {
    if (unitCode === "SD") {
      baseAmount = calculateSdExtracurricularFee(student.sdExtracurriculars);
    } else if (unitCode === "KB" || unitCode === "RA") {
      baseAmount = resolveSplitExtraTariff(extraEquipmentTariff, student.registrationStatus).extracurricularFee;
    }
    rawDiscount = Math.max(0, Math.round(student.discountExtracurricular || 0));
  } else if (typeStr === InvoiceType.FULLDAY) {
    if (student.isFullday && (unitCode === "KB" || unitCode === "RA") && fulldayTariff) {
      baseAmount = Math.max(0, Math.round(fulldayTariff.monthlyFee || 0));
    }
  }

  const discountApplied = Math.min(baseAmount, rawDiscount);
  const netAmount = Math.max(0, baseAmount - discountApplied);

  return { baseAmount, discountApplied, netAmount };
}

export function getBillingStartMonth(
  year: number,
  enrollmentYear: number,
  systemStartYear: number = DEFAULT_SYSTEM_START_YEAR,
  systemStartMonth: number = DEFAULT_SYSTEM_START_MONTH
): number {
  if (year === enrollmentYear) {
    return 7;
  }
  if (year === systemStartYear) {
    return systemStartMonth;
  }
  return 1;
}

export function isBeforeBillingStart(
  year: number,
  month: number,
  enrollmentYear: number,
  systemStartYear: number = DEFAULT_SYSTEM_START_YEAR,
  systemStartMonth: number = DEFAULT_SYSTEM_START_MONTH
): boolean {
  return (
    year < enrollmentYear ||
    (year === enrollmentYear && month < 7) ||
    (year === systemStartYear && month < systemStartMonth)
  );
}

export function getCategoryNameForInvoiceType(invoiceType: string): string {
  switch (String(invoiceType).toUpperCase()) {
    case InvoiceType.UANG_PENGEMBANGAN:
      return "Uang Pengembangan";
    case InvoiceType.DAFTAR_ULANG:
      return "Daftar Ulang";
    case InvoiceType.UANG_PERALATAN:
      return "Uang Peralatan";
    case InvoiceType.EKSTRAKURIKULER:
      return "Uang Ekstrakurikuler";
    case InvoiceType.SERAGAM:
      return "Uang Seragam";
    case InvoiceType.FULLDAY:
      return "Uang Fullday";
    case InvoiceType.KEGIATAN:
      return "Uang Kegiatan";
    case InvoiceType.LAINNYA:
      return "Lain-lain";
    default:
      return "SPP";
  }
}
