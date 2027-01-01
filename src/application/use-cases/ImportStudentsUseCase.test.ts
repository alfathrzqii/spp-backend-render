import { describe, it, expect, vi, beforeEach } from "vitest";
import { ImportStudentsUseCase } from "./ImportStudentsUseCase.js";

describe("ImportStudentsUseCase", () => {
  let passwordHasher: any;
  let studentRepo: any;
  let schoolUnitRepo: any;
  let useCase: ImportStudentsUseCase;

  beforeEach(() => {
    passwordHasher = {
      hash: vi.fn().mockImplementation(async (pw: string) => `hashed:${pw}`),
    };
    studentRepo = {
      findByStudentNumber: vi.fn().mockResolvedValue(null),
      importStudentWithParent: vi.fn().mockResolvedValue(undefined),
    };
    schoolUnitRepo = {
      ensureExists: vi.fn().mockResolvedValue(undefined),
    };
    useCase = new ImportStudentsUseCase(passwordHasher, studentRepo, schoolUnitRepo);
  });

  it("blocks UNIT_ADMIN from importing a row belonging to another school unit", async () => {
    const res = await useCase.execute(
      [{ nis: "KB-001", nama: "Ali", kelas: "KB", unit: "KB", angkatan: 2026 }],
      { role: "UNIT_ADMIN", schoolUnitId: 3 }
    );

    expect(res.successCount).toBe(0);
    expect(res.failedCount).toBe(1);
    expect(res.errors[0]).toContain("Akses ditolak");
    expect(studentRepo.importStudentWithParent).not.toHaveBeenCalled();
  });

  it("blocks UNIT_ADMIN from hijacking an existing student NIS owned by another unit", async () => {
    studentRepo.findByStudentNumber.mockResolvedValue({ id: 5, schoolUnitId: 1 });

    const res = await useCase.execute(
      [{ nis: "KB-001", nama: "Hijacked", kelas: "1 Marwa", unit: "SD", angkatan: 2026 }],
      { role: "UNIT_ADMIN", schoolUnitId: 3 }
    );

    expect(res.successCount).toBe(0);
    expect(res.failedCount).toBe(1);
    expect(res.errors[0]).toContain("unit sekolah lain");
    expect(studentRepo.importStudentWithParent).not.toHaveBeenCalled();
  });

  it("formats birthDate to DDMMYYYY password and falls back to parent123 when empty", async () => {
    const res = await useCase.execute(
      [
        {
          nis: "SD-001",
          nama: "Siswa 1",
          kelas: "1 Marwa",
          unit: "SD",
          angkatan: 2026,
          tanggal_lahir: "2018-05-09",
          hp_ortu: "0811111111",
        },
        {
          nis: "SD-002",
          nama: "Siswa 2",
          kelas: "1 Marwa",
          unit: "SD",
          angkatan: 2026,
          hp_ortu: "0822222222",
        },
      ],
      { role: "SUPER_ADMIN", schoolUnitId: null }
    );

    expect(res.successCount).toBe(2);
    expect(res.failedCount).toBe(0);
    expect(passwordHasher.hash).toHaveBeenNthCalledWith(1, "09052018");
    expect(passwordHasher.hash).toHaveBeenNthCalledWith(2, "parent123");
  });
});
