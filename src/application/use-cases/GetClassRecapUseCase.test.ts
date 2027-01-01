import { describe, it, expect, vi, beforeEach } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import { GetClassRecapUseCase } from "./GetClassRecapUseCase.js";
import type { IStudentRepository, StudentWithFullDetailsDTO } from "../../domain/repositories/IStudentRepository.js";
import type { ISchoolUnitRepository } from "../../domain/repositories/ISchoolUnitRepository.js";
import type { ISppTariffRepository } from "../../domain/repositories/ISppTariffRepository.js";
import type { IInvoiceRepository } from "../../domain/repositories/IInvoiceRepository.js";
import type { IUserRepository } from "../../domain/repositories/IUserRepository.js";
import { Student } from "../../domain/entities/Student.js";
import { User } from "../../domain/entities/User.js";
import { Role } from "../../domain/enums/Role.js";
import { InvoiceStatus } from "../../domain/enums/index.js";
import { BadRequestError, ForbiddenError } from "../../domain/errors/AppError.js";

function makeActiveStudent(id: number, className: string, unitId = 3): StudentWithFullDetailsDTO {
  const s = new Student(id, `NIS-${id}`, `Siswa ${id}`, className, unitId, 1, 2026, 0);
  return Object.assign(s, {
    schoolUnit: { id: unitId, name: unitId === 3 ? "SD" : "RA" },
    parent: null,
  });
}

describe("GetClassRecapUseCase", () => {
  const studentRepo = mockDeep<IStudentRepository>();
  const unitRepo = mockDeep<ISchoolUnitRepository>();
  const sppTariffRepo = mockDeep<ISppTariffRepository>();
  const invoiceRepo = mockDeep<IInvoiceRepository>();
  const userRepo = mockDeep<IUserRepository>();
  let useCase: GetClassRecapUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new GetClassRecapUseCase(
      studentRepo,
      unitRepo,
      sppTariffRepo,
      invoiceRepo,
      userRepo
    );
    unitRepo.findAll.mockResolvedValue([
      { id: 2, name: "RA" },
      { id: 3, name: "SD" },
    ] as any);
    sppTariffRepo.findBySchoolUnitIds.mockResolvedValue([
      { id: 1, schoolUnitId: 3, enrollmentYear: 2026, amount: 200000 },
    ] as any);
  });

  it("queries ACTIVE non-PPDB students and deducts partial payments while skipping PAID and VOID", async () => {
    studentRepo.findStudentsWithDetails.mockResolvedValue([
      makeActiveStudent(1, "1A", 3),
      makeActiveStudent(2, "1A", 3),
    ]);
    invoiceRepo.findInvoicesForRecap.mockResolvedValue([
      // Student 1: July PAID, Aug VOID, Sep PENDING with Rp 50k partial payment
      { id: 1, studentId: 1, month: 7, amount: 200000, status: InvoiceStatus.PAID, transactions: [{ amount: 200000 }] },
      { id: 2, studentId: 1, month: 8, amount: 200000, status: InvoiceStatus.VOID, transactions: [] },
      { id: 3, studentId: 1, month: 9, amount: 200000, status: InvoiceStatus.PENDING, transactions: [{ amount: 50000 }] },
      // Student 2: all 3 months (Jul, Aug, Sep) unpaid (no invoices)
    ]);

    const result = await useCase.execute({
      user: { id: 1, role: "SUPER_ADMIN", schoolUnitId: null },
      year: 2026,
      upToMonth: 9,
    });

    expect(studentRepo.findStudentsWithDetails).toHaveBeenCalledWith(
      expect.objectContaining({ notClassName: "PPDB", status: "ACTIVE" })
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      className: "1A",
      totalStudents: 2,
      unpaidStudentsCount: 2,
      totalUnpaidMonths: 4, // 1 month (Sep) for student 1 + 3 months (Jul-Sep) for student 2
      totalUnpaidNominal: 750000, // 150k + 600k
    });
  });

  it("rejects invalid year or upToMonth", async () => {
    await expect(
      useCase.execute({
        user: { id: 1, role: "SUPER_ADMIN", schoolUnitId: null },
        year: 1990,
        upToMonth: 9,
      })
    ).rejects.toThrow(BadRequestError);

    await expect(
      useCase.execute({
        user: { id: 1, role: "SUPER_ADMIN", schoolUnitId: null },
        year: 2026,
        upToMonth: 13,
      })
    ).rejects.toThrow(BadRequestError);
  });

  it("fails closed when UNIT_ADMIN or WALI_KELAS lacks configured unit/class scope", async () => {
    await expect(
      useCase.execute({
        user: { id: 2, role: "UNIT_ADMIN", schoolUnitId: null },
        year: 2026,
        upToMonth: 9,
      })
    ).rejects.toThrow(ForbiddenError);

    userRepo.findById.mockResolvedValue(
      new User(3, "Wali", "w@test.id", "081", "h", Role.WALI_KELAS, 3, null)
    );
    await expect(
      useCase.execute({
        user: { id: 3, role: "WALI_KELAS", schoolUnitId: 3 },
        year: 2026,
        upToMonth: 9,
      })
    ).rejects.toThrow(ForbiddenError);
  });

  it("restricts WALI_KELAS recap strictly to their assigned class and unit", async () => {
    userRepo.findById.mockResolvedValue(
      new User(3, "Wali 1A", "w@test.id", "081", "h", Role.WALI_KELAS, 3, "1A")
    );
    studentRepo.findStudentsWithDetails.mockResolvedValue([]);

    const result = await useCase.execute({
      user: { id: 3, role: "WALI_KELAS", schoolUnitId: 3 },
      year: 2026,
      upToMonth: 9,
      schoolUnitId: 1, // should be ignored
      className: "6B", // should be overridden
    });

    expect(result).toEqual([]);
    expect(studentRepo.findStudentsWithDetails).toHaveBeenCalledWith(
      expect.objectContaining({
        schoolUnitId: 3,
        className: "1A",
        status: "ACTIVE",
      })
    );
  });
});
