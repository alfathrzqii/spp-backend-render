import { describe, it, expect, vi, beforeEach } from "vitest";
import { UpdateInvoiceStatusUseCase } from "./UpdateInvoiceStatusUseCase.js";
import { InvoiceStatus, InvoiceType, PaymentMethod } from "../../domain/enums/index.js";
import { BadRequestError, ForbiddenError } from "../../domain/errors/AppError.js";

describe("UpdateInvoiceStatusUseCase", () => {
  let invoiceRepo: any;
  let studentRepo: any;
  let sppTariffRepo: any;
  let useCase: UpdateInvoiceStatusUseCase;

  beforeEach(() => {
    invoiceRepo = {
      findById: vi.fn().mockResolvedValue({
        id: 42,
        studentId: 10,
        invoiceType: InvoiceType.SPP,
        month: 7,
        year: 2026,
        baseAmount: 200000,
        discountApplied: 0,
        amount: 200000,
        status: InvoiceStatus.PENDING,
      }),
      updateStatus: vi.fn().mockResolvedValue({ id: 42, status: InvoiceStatus.PAID }),
    };
    studentRepo = {
      findById: vi.fn().mockResolvedValue({
        id: 10,
        name: "Budi",
        schoolUnitId: 3,
        enrollmentYear: 2026,
        discountAmount: 50000,
        discountEquipment: 0,
        discountExtracurricular: 0,
      }),
    };
    sppTariffRepo = {
      findByUnitAndYear: vi.fn().mockResolvedValue({ amount: 200000 }),
    };

    useCase = new UpdateInvoiceStatusUseCase(invoiceRepo, studentRepo, sppTariffRepo);
  });

  it("blocks UNIT_ADMIN from modifying an invoice belonging to another school unit (IDOR)", async () => {
    await expect(
      useCase.execute({
        invoiceId: 42,
        status: InvoiceStatus.PAID,
        paymentMethod: PaymentMethod.CASH,
        user: { id: 2, role: "UNIT_ADMIN", schoolUnitId: 1 },
      })
    ).rejects.toThrow(ForbiddenError);
    expect(invoiceRepo.updateStatus).not.toHaveBeenCalled();
  });

  it("blocks WALI_KELAS and PARENT roles from updating invoice status", async () => {
    await expect(
      useCase.execute({
        invoiceId: 42,
        status: InvoiceStatus.PAID,
        user: { id: 5, role: "WALI_KELAS", schoolUnitId: 3 },
      })
    ).rejects.toThrow(ForbiddenError);

    await expect(
      useCase.execute({
        invoiceId: 42,
        status: InvoiceStatus.PAID,
        user: { id: 6, role: "PARENT", schoolUnitId: null },
      })
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects VOID or unsupported status values", async () => {
    await expect(
      useCase.execute({
        invoiceId: 42,
        status: InvoiceStatus.VOID,
        user: { id: 1, role: "SUPER_ADMIN", schoolUnitId: null },
      })
    ).rejects.toThrow(BadRequestError);
  });

  it("recalculates SPP discount from tariff and updates status for authorized admin", async () => {
    await useCase.execute({
      invoiceId: 42,
      status: InvoiceStatus.PAID,
      paymentMethod: PaymentMethod.TRANSFER,
      user: { id: 2, role: "UNIT_ADMIN", schoolUnitId: 3 },
    });

    expect(invoiceRepo.updateStatus).toHaveBeenCalledWith(
      42,
      InvoiceStatus.PAID,
      expect.objectContaining({
        paymentMethod: PaymentMethod.TRANSFER,
        baseAmount: 200000,
        discountApplied: 50000,
        amount: 150000,
        schoolUnitId: 3,
      })
    );
  });
});
