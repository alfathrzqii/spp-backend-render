import { describe, it, expect } from "vitest";
import {
  calculateInvoiceFee,
  getBillingStartMonth,
  resolveExtraEquipmentLevel,
  resolveSchoolUnitCode,
} from "./FeeCalculationService.js";
import { InvoiceType } from "../enums/index.js";

describe("FeeCalculationService", () => {
  it("parses RA class levels accurately without false positives on class names starting with B", () => {
    expect(resolveExtraEquipmentLevel("KB", "KB")).toBe("KB");
    expect(resolveExtraEquipmentLevel("RA", "RA B1")).toBe("B");
    expect(resolveExtraEquipmentLevel("RA", "Kelompok B")).toBe("B");
    expect(resolveExtraEquipmentLevel("RA", "B2")).toBe("B");
    expect(resolveExtraEquipmentLevel("RA", "Bintang A1")).toBe("A");
    expect(resolveExtraEquipmentLevel("RA", "A3")).toBe("A");
    expect(resolveExtraEquipmentLevel("RA", "PPDB", true)).toBe("A");
    expect(resolveExtraEquipmentLevel("SD", "1 Marwa")).toBeNull();
  });

  it("resolves school unit codes from names first and falls back to IDs", () => {
    expect(resolveSchoolUnitCode(99, "SD Al-Uswah")).toBe("SD");
    expect(resolveSchoolUnitCode(99, "TK")).toBe("RA");
    expect(resolveSchoolUnitCode(99, "RA Al-Uswah")).toBe("RA");
    expect(resolveSchoolUnitCode(4)).toBe("TPA");
    expect(resolveSchoolUnitCode(1)).toBe("KB");
  });

  it("respects explicit Rp 0 repeat fee on split extra tariffs instead of falling back to legacy column", () => {
    const result = calculateInvoiceFee({
      invoiceType: InvoiceType.UANG_PERALATAN,
      student: {
        schoolUnitId: 2,
        schoolUnitName: "RA",
        className: "B1",
        enrollmentYear: 2026,
        discountAmount: 0,
        registrationStatus: "TINGGAL_KELAS",
      },
      sppTariff: { amount: 150000 },
      extraEquipmentTariff: {
        equipmentFeeNew: 300000,
        extracurricularFeeNew: 100000,
        equipmentFeePromotion: 200000,
        extracurricularFeePromotion: 100000,
        equipmentFeeRepeat: 0,
        extracurricularFeeRepeat: 0,
        equipmentFee: 250000,
        extracurricularFee: 120000,
      },
    });

    expect(result).toEqual({ baseAmount: 0, discountApplied: 0, netAmount: 0 });
  });

  it("uses ReRegistrationTariff by registrationStatus and falls back to SppTariff when absent", () => {
    const withReReg = calculateInvoiceFee({
      invoiceType: InvoiceType.DAFTAR_ULANG,
      student: {
        schoolUnitId: 3,
        schoolUnitName: "SD",
        className: "2 Marwa",
        enrollmentYear: 2025,
        discountAmount: 0,
        registrationStatus: "NAIK_KELAS",
      },
      sppTariff: { amount: 200000, reRegistrationFee: 500000 },
      reRegistrationTariff: { newStudentFee: 600000, promotionFee: 350000, repeatFee: 100000 },
    });
    expect(withReReg.netAmount).toBe(350000);

    const fallback = calculateInvoiceFee({
      invoiceType: InvoiceType.DAFTAR_ULANG,
      student: {
        schoolUnitId: 3,
        schoolUnitName: "SD",
        className: "1 Marwa",
        enrollmentYear: 2026,
        discountAmount: 0,
      },
      sppTariff: { amount: 200000, reRegistrationFee: 500000 },
    });
    expect(fallback.netAmount).toBe(500000);
  });

  it("sums SD extracurriculars, clamps discounts to baseAmount, and zeroes SERAGAM for SD", () => {
    const sdEkskul = calculateInvoiceFee({
      invoiceType: InvoiceType.EKSTRAKURIKULER,
      student: {
        schoolUnitId: 3,
        schoolUnitName: "SD",
        className: "3 Shofa",
        enrollmentYear: 2024,
        discountAmount: 0,
        discountExtracurricular: 999999,
        sdExtracurriculars: [{ fee: 75000 }, { sdExtracurricular: { price: 50000 } }],
      },
      sppTariff: { amount: 200000, uniformFee: 400000 },
    });
    expect(sdEkskul).toEqual({ baseAmount: 125000, discountApplied: 125000, netAmount: 0 });

    const sdUniform = calculateInvoiceFee({
      invoiceType: InvoiceType.SERAGAM,
      student: {
        schoolUnitId: 3,
        schoolUnitName: "SD",
        className: "1 Marwa",
        enrollmentYear: 2026,
        discountAmount: 0,
      },
      sppTariff: { amount: 200000, uniformFee: 400000 },
    });
    expect(sdUniform.netAmount).toBe(0);
  });

  it("calculates FULLDAY only for fullday KB/RA students and handles billing start months in 2026 vs 2027", () => {
    const fulldayRa = calculateInvoiceFee({
      invoiceType: InvoiceType.FULLDAY,
      student: {
        schoolUnitId: 2,
        schoolUnitName: "RA",
        className: "A1",
        enrollmentYear: 2026,
        discountAmount: 0,
        isFullday: true,
      },
      sppTariff: { amount: 150000 },
      fulldayTariff: { monthlyFee: 225000 },
    });
    expect(fulldayRa.netAmount).toBe(225000);

    const fulldaySd = calculateInvoiceFee({
      invoiceType: InvoiceType.FULLDAY,
      student: {
        schoolUnitId: 3,
        schoolUnitName: "SD",
        className: "1 Marwa",
        enrollmentYear: 2026,
        discountAmount: 0,
        isFullday: true,
      },
      sppTariff: { amount: 200000 },
      fulldayTariff: { monthlyFee: 225000 },
    });
    expect(fulldaySd.netAmount).toBe(0);

    expect(getBillingStartMonth(2026, 2025)).toBe(7);
    expect(getBillingStartMonth(2027, 2025)).toBe(1);
    expect(getBillingStartMonth(2027, 2027)).toBe(7);
  });
});
