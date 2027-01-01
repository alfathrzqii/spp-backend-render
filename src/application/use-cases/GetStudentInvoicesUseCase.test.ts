import { describe, it, expect, vi, beforeEach } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import { GetStudentInvoicesUseCase } from "./GetStudentInvoicesUseCase.js";
import type { IInvoiceRepository } from "../../domain/repositories/IInvoiceRepository.js";
import type { IStudentRepository, StudentWithFullDetailsDTO } from "../../domain/repositories/IStudentRepository.js";
import type { ISppTariffRepository } from "../../domain/repositories/ISppTariffRepository.js";
import type { IExtraEquipmentTariffRepository } from "../../domain/repositories/IExtraEquipmentTariffRepository.js";
import type { IFulldayTariffRepository } from "../../domain/repositories/IFulldayTariffRepository.js";
import type { IReRegistrationTariffRepository } from "../../domain/repositories/IReRegistrationTariffRepository.js";
import type { IUserRepository } from "../../domain/repositories/IUserRepository.js";
import { Student } from "../../domain/entities/Student.js";
import { ForbiddenError, NotFoundError } from "../../domain/errors/AppError.js";
import { InvoiceStatus, InvoiceType } from "../../domain/enums/index.js";

function makeStudent(overrides?: Partial<StudentWithFullDetailsDTO>): StudentWithFullDetailsDTO {
  const base = new Student(
    10,
    "SD-2026-001",
    "Aisyah",
    "1A",
    3,
    99,
    2026,
    25000,
    0,
    0,
    "BARU",
    false,
    "ACTIVE",
    [{ id: 1, name: "Pramuka", fee: 50000 }]
  );
  return Object.assign(base, {
    schoolUnit: { id: 3, name: "SD" },
    parent: {
      id: 99,
      name: "Budi Santoso",
      email: "budi.santoso@example.com",
      phoneNumber: "081234567890",
    },
    ...overrides,
  });
}

describe("GetStudentInvoicesUseCase", () => {
  const invoiceRepo = mockDeep<IInvoiceRepository>();
  const studentRepo = mockDeep<IStudentRepository>();
  const sppTariffRepo = mockDeep<ISppTariffRepository>();
  const extraRepo = mockDeep<IExtraEquipmentTariffRepository>();
  const fulldayRepo = mockDeep<IFulldayTariffRepository>();
  const userRepo = mockDeep<IUserRepository>();
  const reRegRepo = mockDeep<IReRegistrationTariffRepository>();
  let useCase: GetStudentInvoicesUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new GetStudentInvoicesUseCase(
      invoiceRepo,
      studentRepo,
      sppTariffRepo,
      extraRepo,
      fulldayRepo,
      userRepo,
      reRegRepo
    );
    sppTariffRepo.findByUnitAndYear.mockResolvedValue({
      id: 1,
      schoolUnitId: 3,
      enrollmentYear: 2026,
      amount: 200000,
      developmentFee: 500000,
      reRegistrationFee: 150000,
      equipmentFee: 0,
      extracurricularFee: 0,
      uniformFee: 0,
    });
    reRegRepo.findByUnitAndYear.mockResolvedValue({
      id: 1,
      schoolUnitId: 3,
      enrollmentYear: 2026,
      newStudentFee: 300000,
      promotionFee: 200000,
      repeatFee: 100000,
    });
    extraRepo.findByUnitYearAndLevel.mockResolvedValue(null);
    fulldayRepo.findByUnitAndYear.mockResolvedValue(null);
    invoiceRepo.findByStudentAndYearWithTransactions.mockResolvedValue([]);
  });

  it("masks parent phoneNumber and email for anonymous public lookup on normal year", async () => {
    studentRepo.findByStudentNumberWithDetails.mockResolvedValue(makeStudent());

    const result = await useCase.execute({ studentNumber: "SD-2026-001", year: 2026 });

    expect(result.student.parent?.phoneNumber).toBe("0812****90");
    expect(result.student.parent?.email).toBe("bu***@example.com");
  });

  it("masks parent PII for anonymous public lookup even when year < enrollmentYear", async () => {
    studentRepo.findByStudentNumberWithDetails.mockResolvedValue(makeStudent());

    const result = await useCase.execute({ studentNumber: "SD-2026-001", year: 1999 });

    expect(result.invoices).toEqual([]);
    expect(result.student.parent?.phoneNumber).toBe("0812****90");
    expect(result.student.parent?.email).toBe("bu***@example.com");
  });

  it("masks parent PII for anonymous PPDB lookup and includes FULLDAY fee for fullday RA PPDB", async () => {
    studentRepo.findByStudentNumberWithDetails.mockResolvedValue(
      makeStudent({
        className: "PPDB",
        schoolUnitId: 2,
        isFullday: true,
        schoolUnit: { id: 2, name: "RA" },
      })
    );
    fulldayRepo.findByUnitAndYear.mockResolvedValue({
      id: 1,
      schoolUnitId: 2,
      enrollmentYear: 2026,
      monthlyFee: 120000,
    } as any);

    const result = await useCase.execute({ studentNumber: "SD-2026-001", year: 2026 });

    expect(result.isPpdb).toBe(true);
    expect(result.student.parent?.phoneNumber).toBe("0812****90");
    expect(result.invoices.some((i: any) => i.invoiceType === "FULLDAY")).toBe(true);
  });

  it("still generates annual fees (DAFTAR_ULANG & EKSTRAKURIKULER) in year 2027", async () => {
    studentRepo.findByStudentNumberWithDetails.mockResolvedValue(makeStudent());

    const result = await useCase.execute({ studentNumber: "SD-2026-001", year: 2027 });

    const sppCount = result.invoices.filter((i: any) => i.invoiceType === InvoiceType.SPP).length;
    expect(sppCount).toBe(12);
    expect(result.invoices.some((i: any) => i.invoiceType === "DAFTAR_ULANG")).toBe(true);
    expect(result.invoices.some((i: any) => i.invoiceType === "EKSTRAKURIKULER")).toBe(true);
  });

  it("blocks PARENT from viewing another parent's student and UNIT_ADMIN from another unit", async () => {
    studentRepo.findByStudentNumberWithDetails.mockResolvedValue(makeStudent());

    await expect(
      useCase.execute({
        studentNumber: "SD-2026-001",
        year: 2026,
        user: { id: 555, role: "PARENT", schoolUnitId: null },
      })
    ).rejects.toThrow(ForbiddenError);

    await expect(
      useCase.execute({
        studentNumber: "SD-2026-001",
        year: 2026,
        user: { id: 2, role: "UNIT_ADMIN", schoolUnitId: 1 },
      })
    ).rejects.toThrow(ForbiddenError);
  });

  it("throws NotFoundError when student number does not exist", async () => {
    studentRepo.findByStudentNumberWithDetails.mockResolvedValue(null);

    await expect(useCase.execute({ studentNumber: "UNKNOWN", year: 2026 })).rejects.toThrow(
      NotFoundError
    );
  });

  it("preserves partial installment info without resetting alreadyPaid when invoice is PENDING", async () => {
    studentRepo.findByStudentNumberWithDetails.mockResolvedValue(makeStudent());
    invoiceRepo.findByStudentAndYearWithTransactions.mockResolvedValue([
      {
        id: 50,
        studentId: 10,
        invoiceType: InvoiceType.SPP,
        month: 7,
        year: 2026,
        baseAmount: 200000,
        discountApplied: 25000,
        amount: 175000,
        status: InvoiceStatus.PENDING,
        midtransOrderId: null,
        transactions: [{ id: 1, amount: 75000, type: "INCOME" }],
      },
    ]);

    const result = await useCase.execute({ studentNumber: "SD-2026-001", year: 2026 });
    const julySpp = result.invoices.find(
      (i: any) => i.invoiceType === InvoiceType.SPP && i.month === 7
    );
    expect(julySpp).toBeDefined();
    expect(julySpp.transactions).toHaveLength(1);
    expect(julySpp.amount).toBe(175000);
  });
});
