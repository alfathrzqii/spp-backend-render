import { describe, it, expect, vi, beforeEach } from "vitest";
import { GetUnpaidInvoicesUseCase } from "./GetUnpaidInvoicesUseCase.js";
import { InvoiceStatus, InvoiceType } from "../../domain/enums/index.js";
import { BadRequestError, ForbiddenError } from "../../domain/errors/AppError.js";

describe("GetUnpaidInvoicesUseCase", () => {
  let studentRepo: any;
  let invoiceRepo: any;
  let sppTariffRepo: any;
  let extraTariffRepo: any;
  let fulldayTariffRepo: any;
  let userRepo: any;
  let reRegTariffRepo: any;
  let useCase: GetUnpaidInvoicesUseCase;

  beforeEach(() => {
    studentRepo = {
      findStudentsWithDetails: vi.fn().mockResolvedValue([]),
    };
    invoiceRepo = {
      findInvoicesForUnpaidCalculation: vi.fn().mockResolvedValue([]),
    };
    sppTariffRepo = {
      findBySchoolUnitIds: vi.fn().mockResolvedValue([
        { schoolUnitId: 3, enrollmentYear: 2026, amount: 200000, reRegistrationFee: 300000 },
      ]),
    };
    extraTariffRepo = { findAll: vi.fn().mockResolvedValue([]) };
    fulldayTariffRepo = { findAll: vi.fn().mockResolvedValue([]) };
    userRepo = { findById: vi.fn().mockResolvedValue(null) };
    reRegTariffRepo = { findAll: vi.fn().mockResolvedValue([]) };

    useCase = new GetUnpaidInvoicesUseCase(
      studentRepo,
      invoiceRepo,
      sppTariffRepo,
      extraTariffRepo,
      fulldayTariffRepo,
      userRepo,
      reRegTariffRepo
    );
  });

  it("fails closed (403) when UNIT_ADMIN has no schoolUnitId configured", async () => {
    await expect(
      useCase.execute({
        user: { id: 2, role: "UNIT_ADMIN", schoolUnitId: null },
        year: 2026,
        upToMonth: 8,
      })
    ).rejects.toThrow(ForbiddenError);
  });

  it("fails closed (403) when WALI_KELAS has no className configured", async () => {
    userRepo.findById.mockResolvedValue({ id: 5, className: null, schoolUnitId: 3 });

    await expect(
      useCase.execute({
        user: { id: 5, role: "WALI_KELAS", schoolUnitId: 3 },
        year: 2026,
        upToMonth: 8,
      })
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects out-of-range upToMonth parameter", async () => {
    await expect(
      useCase.execute({
        user: { id: 1, role: "SUPER_ADMIN", schoolUnitId: null },
        year: 2026,
        upToMonth: 15,
      })
    ).rejects.toThrow(BadRequestError);
  });

  it("deducts partial payments on PENDING SPP invoices and excludes VOID months", async () => {
    studentRepo.findStudentsWithDetails.mockResolvedValue([
      {
        id: 10,
        studentNumber: "SD-2026-001",
        name: "Aisyah",
        className: "1 Marwa",
        schoolUnitId: 3,
        enrollmentYear: 2026,
        discountAmount: 0,
        discountEquipment: 0,
        discountExtracurricular: 0,
        registrationStatus: "BARU",
        isFullday: false,
        schoolUnit: { id: 3, name: "SD" },
        parent: { name: "Ibu Aisyah", phoneNumber: "0812345" },
        sdExtracurriculars: [],
      },
    ]);

    // July 2026: partially paid 75,000 of 200,000 (remaining 125,000)
    // August 2026: VOID (excluded from arrears)
    invoiceRepo.findInvoicesForUnpaidCalculation.mockResolvedValue([
      {
        id: 1,
        studentId: 10,
        invoiceType: InvoiceType.SPP,
        month: 7,
        year: 2026,
        amount: 200000,
        status: InvoiceStatus.PENDING,
        transactions: [{ amount: 75000 }],
      },
      {
        id: 2,
        studentId: 10,
        invoiceType: InvoiceType.SPP,
        month: 8,
        year: 2026,
        amount: 200000,
        status: InvoiceStatus.VOID,
        transactions: [],
      },
    ]);

    const res = await useCase.execute({
      user: { id: 1, role: "SUPER_ADMIN", schoolUnitId: null },
      year: 2026,
      upToMonth: 8,
      invoiceType: "SPP",
    });

    expect(res.unpaidList).toHaveLength(1);
    expect(res.unpaidList[0]!.unpaidMonths.map((m: any) => m.month)).toEqual([7]);
    expect(res.unpaidList[0]!.totalUnpaidAmount).toBe(125000);
    expect(res.summary.grandTotalUnpaidAmount).toBe(125000);
  });

  it("does not flag annual DAFTAR_ULANG as unpaid before July cutoff (upToMonth < 7)", async () => {
    studentRepo.findStudentsWithDetails.mockResolvedValue([
      {
        id: 10,
        studentNumber: "SD-2026-001",
        name: "Aisyah",
        className: "2 Marwa",
        schoolUnitId: 3,
        enrollmentYear: 2026,
        discountAmount: 0,
        discountEquipment: 0,
        discountExtracurricular: 0,
        registrationStatus: "NAIK_KELAS",
        isFullday: false,
        schoolUnit: { id: 3, name: "SD" },
        parent: { name: "Ibu Aisyah", phoneNumber: "0812345" },
        sdExtracurriculars: [],
      },
    ]);

    const res = await useCase.execute({
      user: { id: 1, role: "SUPER_ADMIN", schoolUnitId: null },
      year: 2027,
      upToMonth: 3,
      invoiceType: "DAFTAR_ULANG",
    });

    expect(res.unpaidList).toHaveLength(0);
    expect(res.summary.grandTotalUnpaidAmount).toBe(0);
  });
});
