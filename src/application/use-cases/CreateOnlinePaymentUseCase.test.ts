import { describe, it, expect, vi, beforeEach } from "vitest";
import { CreateOnlinePaymentUseCase } from "./CreateOnlinePaymentUseCase.js";
import { InvoiceStatus, InvoiceType, PaymentOrderStatus } from "../../domain/enums/index.js";
import { PaymentOrder } from "../../domain/entities/PaymentOrder.js";
import { BadRequestError, ConflictError } from "../../domain/errors/AppError.js";

describe("CreateOnlinePaymentUseCase", () => {
  let invoiceRepo: any;
  let studentRepo: any;
  let sppTariffRepo: any;
  let reRegTariffRepo: any;
  let extraTariffRepo: any;
  let fulldayTariffRepo: any;
  let paymentOrderRepo: any;
  let paymentGateway: any;
  let useCase: CreateOnlinePaymentUseCase;

  const baseStudent = {
    id: 10,
    studentNumber: "SD-2026-001",
    name: "Ahmad",
    className: "1 Marwa",
    schoolUnitId: 3,
    enrollmentYear: 2026,
    discountAmount: 25000,
    discountEquipment: 0,
    discountExtracurricular: 0,
    registrationStatus: "BARU",
    isFullday: false,
    schoolUnit: { id: 3, name: "SD" },
    parent: { id: 20, name: "Bapak Ahmad", email: "ayah@test.com", phoneNumber: "08123456789" },
    sdExtracurriculars: [],
  };

  beforeEach(() => {
    invoiceRepo = {
      findByUniqueComposite: vi.fn().mockResolvedValue(null),
      getPaidAmount: vi.fn().mockResolvedValue(0),
    };
    studentRepo = {
      findByStudentNumberWithDetails: vi.fn().mockResolvedValue(baseStudent),
    };
    sppTariffRepo = {
      findByUnitAndYear: vi.fn().mockResolvedValue({
        amount: 200000,
        developmentFee: 1000000,
        reRegistrationFee: 300000,
        uniformFee: 0,
      }),
    };
    reRegTariffRepo = {
      findByUnitAndYear: vi.fn().mockResolvedValue(null),
    };
    extraTariffRepo = {
      findByUnitYearAndLevel: vi.fn().mockResolvedValue(null),
    };
    fulldayTariffRepo = {
      findByUnitAndYear: vi.fn().mockResolvedValue(null),
    };
    paymentGateway = {
      providerName: "DOKU",
      createPayment: vi.fn().mockResolvedValue({
        provider: "DOKU",
        orderId: "ALUSWAH-FIXED-1",
        totalAmount: 175000,
        paymentUrl: "https://sandbox.doku.com/checkout/abc",
        paymentCode: null,
        gatewayRefId: "TOKEN-123",
        expiredAt: new Date("2026-12-24T02:00:00Z"),
      }),
      getPaymentStatus: vi.fn(),
      verifyAndParseWebhook: vi.fn(),
    };
    paymentOrderRepo = {
      createOrderWithPendingInvoices: vi.fn().mockImplementation(async (dto: any) =>
        new PaymentOrder(
          1,
          dto.orderId,
          dto.provider,
          dto.studentId,
          dto.paymentMethod,
          dto.expectedAmount,
          null,
          PaymentOrderStatus.PENDING,
          dto.paymentUrl,
          dto.paymentCode,
          dto.gatewayRefId,
          dto.expiredAt,
          null,
          new Date(),
          new Date(),
          []
        )
      ),
    };

    useCase = new CreateOnlinePaymentUseCase(
      invoiceRepo,
      studentRepo,
      sppTariffRepo,
      reRegTariffRepo,
      extraTariffRepo,
      fulldayTariffRepo,
      paymentOrderRepo,
      paymentGateway,
      () => "ALUSWAH-FIXED-1"
    );
  });

  it("deduplicates items, deducts partial payments, and creates a DOKU PaymentOrder", async () => {
    invoiceRepo.findByUniqueComposite.mockResolvedValue({
      id: 99,
      status: InvoiceStatus.PENDING,
    });
    invoiceRepo.getPaidAmount.mockResolvedValue(50000); // Rp 200k - Rp 25k discount - Rp 50k paid = Rp 125k

    const res = await useCase.execute({
      studentNumber: "SD-2026-001",
      paymentMethod: "QRIS",
      items: [
        { month: 7, year: 2026, invoiceType: InvoiceType.SPP },
        { month: 7, year: 2026, invoiceType: InvoiceType.SPP }, // duplicate
      ],
    });

    expect(paymentGateway.createPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: "ALUSWAH-FIXED-1",
        amount: 125000,
      })
    );
    expect(paymentOrderRepo.createOrderWithPendingInvoices).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedAmount: 125000,
        items: [
          expect.objectContaining({
            existingInvoiceId: 99,
            netInvoiceAmount: 175000,
            amountToPay: 125000,
          }),
        ],
      })
    );
    expect(res.expectedAmount).toBe(125000);
  });

  it("rejects VOID invoices instead of reviving them", async () => {
    invoiceRepo.findByUniqueComposite.mockResolvedValue({
      id: 55,
      status: InvoiceStatus.VOID,
    });

    await expect(
      useCase.execute({
        studentNumber: "SD-2026-001",
        paymentMethod: "QRIS",
        items: [{ month: 7, year: 2026, invoiceType: InvoiceType.SPP }],
      })
    ).rejects.toThrow(ConflictError);
    expect(paymentGateway.createPayment).not.toHaveBeenCalled();
  });

  it("rejects 100% scholarship (Rp 0 net fee) instead of forcing Rp 1,000", async () => {
    studentRepo.findByStudentNumberWithDetails.mockResolvedValue({
      ...baseStudent,
      discountAmount: 200000,
    });

    await expect(
      useCase.execute({
        studentNumber: "SD-2026-001",
        paymentMethod: "QRIS",
        items: [{ month: 7, year: 2026, invoiceType: InvoiceType.SPP }],
      })
    ).rejects.toThrow(BadRequestError);
    expect(paymentGateway.createPayment).not.toHaveBeenCalled();
  });
});
