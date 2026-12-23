import { describe, it, expect, vi, beforeEach } from "vitest";
import { HandleDokuWebhookUseCase } from "./HandleDokuWebhookUseCase.js";
import { PaymentOrder } from "../../domain/entities/PaymentOrder.js";
import { PaymentOrderStatus } from "../../domain/enums/index.js";
import { BadRequestError, UnauthorizedError } from "../../domain/errors/AppError.js";
import type { IPaymentGateway } from "../ports/IPaymentGateway.js";
import type { IPaymentOrderRepository } from "../../domain/repositories/IPaymentOrderRepository.js";
import type { ILogger } from "../../domain/services/ILogger.js";

describe("HandleDokuWebhookUseCase", () => {
  let gateway: IPaymentGateway;
  let repository: IPaymentOrderRepository;
  let logger: ILogger;
  let useCase: HandleDokuWebhookUseCase;

  const samplePaidOrder = new PaymentOrder(
    1,
    "ALUSWAH-1001",
    "DOKU",
    10,
    "QRIS",
    175000,
    175000,
    PaymentOrderStatus.PAID,
    null,
    null,
    "DOKU-REF-1",
    null,
    new Date(),
    new Date(),
    new Date()
  );

  beforeEach(() => {
    gateway = {
      providerName: "DOKU",
      createPayment: vi.fn(),
      getPaymentStatus: vi.fn(),
      verifyAndParseWebhook: vi.fn(),
    };
    repository = {
      createOrderWithPendingInvoices: vi.fn(),
      findByOrderId: vi.fn(),
      settleOrderPaid: vi.fn(),
      markOrderStatus: vi.fn(),
    };
    logger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    };
    useCase = new HandleDokuWebhookUseCase(gateway, repository, logger);
  });

  it("settles a verified PAID webhook atomically", async () => {
    vi.mocked(gateway.verifyAndParseWebhook).mockReturnValue({
      orderId: "ALUSWAH-1001",
      status: PaymentOrderStatus.PAID,
      paidAmount: 175000,
      gatewayRefId: "DOKU-REF-1",
      rawStatus: "SUCCESS",
    });
    vi.mocked(repository.settleOrderPaid).mockResolvedValue({
      alreadyPaid: false,
      order: samplePaidOrder,
    });

    const result = await useCase.execute({
      rawBody: "{}",
      headers: {},
      requestTarget: "/api/payments/webhook/doku",
    });

    expect(repository.settleOrderPaid).toHaveBeenCalledWith({
      orderId: "ALUSWAH-1001",
      verifiedPaidAmount: 175000,
      gatewayRefId: "DOKU-REF-1",
      source: "Webhook",
    });
    expect(result).toEqual({
      orderId: "ALUSWAH-1001",
      status: PaymentOrderStatus.PAID,
      alreadyPaid: false,
    });
  });

  it("handles duplicate PAID webhooks idempotently", async () => {
    vi.mocked(gateway.verifyAndParseWebhook).mockReturnValue({
      orderId: "ALUSWAH-1001",
      status: PaymentOrderStatus.PAID,
      paidAmount: 175000,
      gatewayRefId: "DOKU-REF-1",
      rawStatus: "SUCCESS",
    });
    vi.mocked(repository.settleOrderPaid).mockResolvedValue({
      alreadyPaid: true,
      order: samplePaidOrder,
    });

    const result = await useCase.execute({
      rawBody: "{}",
      headers: {},
      requestTarget: "/api/payments/webhook/doku",
    });

    expect(result.alreadyPaid).toBe(true);
    expect(result.status).toBe(PaymentOrderStatus.PAID);
  });

  it("propagates UnauthorizedError when gateway signature verification fails", async () => {
    vi.mocked(gateway.verifyAndParseWebhook).mockImplementation(() => {
      throw new UnauthorizedError("Invalid signature");
    });

    await expect(
      useCase.execute({
        rawBody: "{}",
        headers: {},
        requestTarget: "/api/payments/webhook/doku",
      })
    ).rejects.toThrow(UnauthorizedError);
    expect(repository.settleOrderPaid).not.toHaveBeenCalled();
  });

  it("propagates BadRequestError when paid amount mismatches expected order amount", async () => {
    vi.mocked(gateway.verifyAndParseWebhook).mockReturnValue({
      orderId: "ALUSWAH-1001",
      status: PaymentOrderStatus.PAID,
      paidAmount: 1000,
      gatewayRefId: "DOKU-REF-BAD",
      rawStatus: "SUCCESS",
    });
    vi.mocked(repository.settleOrderPaid).mockRejectedValue(
      new BadRequestError("Nominal tidak cocok")
    );

    await expect(
      useCase.execute({
        rawBody: "{}",
        headers: {},
        requestTarget: "/api/payments/webhook/doku",
      })
    ).rejects.toThrow(BadRequestError);
  });

  it("marks PENDING order as EXPIRED on EXPIRED webhook without settling", async () => {
    vi.mocked(gateway.verifyAndParseWebhook).mockReturnValue({
      orderId: "ALUSWAH-1002",
      status: PaymentOrderStatus.EXPIRED,
      paidAmount: 175000,
      gatewayRefId: "DOKU-REF-EXP",
      rawStatus: "EXPIRED",
    });
    vi.mocked(repository.markOrderStatus).mockResolvedValue(null);

    const result = await useCase.execute({
      rawBody: "{}",
      headers: {},
      requestTarget: "/api/payments/webhook/doku",
    });

    expect(repository.settleOrderPaid).not.toHaveBeenCalled();
    expect(repository.markOrderStatus).toHaveBeenCalledWith(
      "ALUSWAH-1002",
      PaymentOrderStatus.EXPIRED
    );
    expect(result.status).toBe(PaymentOrderStatus.EXPIRED);
  });
});
