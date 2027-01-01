import { describe, it, expect, vi, beforeEach } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import { DeleteInvoiceUseCase } from "./DeleteInvoiceUseCase.js";
import type { IInvoiceRepository } from "../../domain/repositories/IInvoiceRepository.js";
import type { IStudentRepository } from "../../domain/repositories/IStudentRepository.js";
import { Invoice } from "../../domain/entities/Invoice.js";
import { Student } from "../../domain/entities/Student.js";
import { InvoiceStatus, InvoiceType } from "../../domain/enums/index.js";
import { BadRequestError, ForbiddenError, NotFoundError } from "../../domain/errors/AppError.js";

describe("DeleteInvoiceUseCase", () => {
  const invoiceRepo = mockDeep<IInvoiceRepository>();
  const studentRepo = mockDeep<IStudentRepository>();
  let useCase: DeleteInvoiceUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new DeleteInvoiceUseCase(invoiceRepo, studentRepo);
  });

  it("rejects non-positive or non-integer invoiceId", async () => {
    await expect(
      useCase.execute(0, { id: 1, role: "SUPER_ADMIN", schoolUnitId: null })
    ).rejects.toThrow(BadRequestError);
    await expect(
      useCase.execute(Number.NaN, { id: 1, role: "SUPER_ADMIN", schoolUnitId: null })
    ).rejects.toThrow(BadRequestError);
  });

  it("throws NotFoundError when invoice does not exist", async () => {
    invoiceRepo.findById.mockResolvedValue(null);

    await expect(
      useCase.execute(99, { id: 1, role: "SUPER_ADMIN", schoolUnitId: null })
    ).rejects.toThrow(NotFoundError);
  });

  it("blocks UNIT_ADMIN from deleting invoice belonging to another school unit (IDOR protection)", async () => {
    invoiceRepo.findById.mockResolvedValue(
      new Invoice(10, 5, InvoiceType.SPP, 7, 2026, 200000, 0, 200000, InvoiceStatus.PENDING)
    );
    studentRepo.findById.mockResolvedValue(new Student(5, "SD-1", "Ali", "1A", 3, 2, 2026, 0));

    await expect(
      useCase.execute(10, { id: 2, role: "UNIT_ADMIN", schoolUnitId: 1 })
    ).rejects.toThrow(ForbiddenError);
    expect(invoiceRepo.delete).not.toHaveBeenCalled();
  });

  it("blocks non-admin roles from deleting invoices", async () => {
    invoiceRepo.findById.mockResolvedValue(
      new Invoice(10, 5, InvoiceType.SPP, 7, 2026, 200000, 0, 200000, InvoiceStatus.PENDING)
    );
    studentRepo.findById.mockResolvedValue(new Student(5, "SD-1", "Ali", "1A", 3, 2, 2026, 0));

    await expect(
      useCase.execute(10, { id: 9, role: "PARENT", schoolUnitId: null })
    ).rejects.toThrow(ForbiddenError);
  });

  it("allows same-unit UNIT_ADMIN and SUPER_ADMIN to delete invoice", async () => {
    invoiceRepo.findById.mockResolvedValue(
      new Invoice(10, 5, InvoiceType.SPP, 7, 2026, 200000, 0, 200000, InvoiceStatus.PENDING)
    );
    studentRepo.findById.mockResolvedValue(new Student(5, "SD-1", "Ali", "1A", 3, 2, 2026, 0));

    await useCase.execute(10, { id: 2, role: "UNIT_ADMIN", schoolUnitId: 3 });
    expect(invoiceRepo.delete).toHaveBeenCalledWith(10);
  });
});
