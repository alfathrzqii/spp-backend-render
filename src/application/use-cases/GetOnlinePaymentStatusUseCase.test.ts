import { describe, it, expect, vi, beforeEach } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import { GetOnlinePaymentStatusUseCase } from "./GetOnlinePaymentStatusUseCase.js";
import type { IPaymentOrderRepository } from "../../domain/repositories/IPaymentOrderRepository.js";
import type { IPaymentGateway } from "../ports/IPaymentGateway.js";
import type { ILogger } from "../../domain/services/ILogger.js";
import { PaymentOrder } from "../../domain/entities/PaymentOrder.js";
import { PaymentOrderStatus } from "../../domain/enums/index.js";
import { BadRequestError, NotFoundError } from "../../domain/errors/AppError.js";

function makeOrder(status: PaymentOrderStatus): PaymentOrder {
  const now = new Date();
  return new PaymentOrder(
    1,
    "DOKU-2026-001",
    "DOKU",
    10,
    "QRIS",
    200000,
    status === PaymentOrderStatus.PAID ? 200000 : null,
    status,
    "https://checkout.doku.com/pay",
    null,
    null,
    null,
    status === PaymentOrderStatus.PAID ? now : null,
    now,
    now,
    []
  );
}

describe("GetOnlinePaymentStatusUseCase", () => {
  const orderRepo = mockDeep<IPaymentOrderRepository>();
  const gateway = mockDeep<IPaymentGateway>();
  const logger = mockDeep<ILogger>();
  let useCase: GetOnlinePaymentStatusUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new GetOnlinePaymentStatusUseCase(orderRepo, gateway, logger);
  });

  it("throws BadRequestError on empty/short orderId and NotFoundError on unknown order", async () => {
    await expect(useCase.execute("ab")).rejects.toThrow(BadRequestError);

    orderRepo.findByOrderId.mockResolvedValue(null);
    await expect(useCase.execute("DOKU-UNKNOWN")).rejects.toThrow(NotFoundError);
  });

  it("returns already-PAID order directly without querying external gateway", async () => {
    const paidOrder = makeOrder(PaymentOrderStatus.PAID);
    orderRepo.findByOrderId.mockResolvedValue(paidOrder);

    const result = await useCase.execute("DOKU-2026-001");

    expect(result.status).toBe(PaymentOrderStatus.PAID);
    expect(gateway.getPaymentStatus).not.toHaveBeenCalled();
  });

  it("settles PENDING order atomically when remote gateway reports PAID", async () => {
    const pendingOrder = makeOrder(PaymentOrderStatus.PENDING);
    const settledOrder = makeOrder(PaymentOrderStatus.PAID);
    orderRepo.findByOrderId.mockResolvedValue(pendingOrder);
    gateway.getPaymentStatus.mockResolvedValue({
      orderId: "DOKU-2026-001",
      status: PaymentOrderStatus.PAID,
      paidAmount: 200000,
      gatewayRefId: "REF-123",
    });
    orderRepo.settleOrderPaid.mockResolvedValue({ order: settledOrder, alreadySettled: false });

    const result = await useCase.execute("DOKU-2026-001");

    expect(orderRepo.settleOrderPaid).toHaveBeenCalledWith({
      orderId: "DOKU-2026-001",
      verifiedPaidAmount: 200000,
      gatewayRefId: "REF-123",
      source: "StatusCheck",
    });
    expect(result.status).toBe(PaymentOrderStatus.PAID);
  });

  it("marks PENDING order as EXPIRED when gateway reports EXPIRED", async () => {
    const pendingOrder = makeOrder(PaymentOrderStatus.PENDING);
    const expiredOrder = makeOrder(PaymentOrderStatus.EXPIRED);
    orderRepo.findByOrderId.mockResolvedValue(pendingOrder);
    gateway.getPaymentStatus.mockResolvedValue({
      orderId: "DOKU-2026-001",
      status: PaymentOrderStatus.EXPIRED,
    });
    orderRepo.markOrderStatus.mockResolvedValue(expiredOrder);

    const result = await useCase.execute("DOKU-2026-001");

    expect(orderRepo.markOrderStatus).toHaveBeenCalledWith(
      "DOKU-2026-001",
      PaymentOrderStatus.EXPIRED
    );
    expect(result.status).toBe(PaymentOrderStatus.EXPIRED);
  });

  it("returns local PENDING order and logs warning when gateway status call fails", async () => {
    const pendingOrder = makeOrder(PaymentOrderStatus.PENDING);
    orderRepo.findByOrderId.mockResolvedValue(pendingOrder);
    gateway.getPaymentStatus.mockRejectedValue(new Error("DOKU timeout"));

    const result = await useCase.execute("DOKU-2026-001");

    expect(result.status).toBe(PaymentOrderStatus.PENDING);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("DOKU timeout"));
  });
});
