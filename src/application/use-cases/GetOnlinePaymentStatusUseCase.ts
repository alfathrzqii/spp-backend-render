import type { IPaymentGateway } from "../ports/IPaymentGateway.js";
import type { IPaymentOrderRepository } from "../../domain/repositories/IPaymentOrderRepository.js";
import type { ILogger } from "../../domain/services/ILogger.js";
import { PaymentOrderStatus } from "../../domain/enums/index.js";
import { BadRequestError, NotFoundError } from "../../domain/errors/AppError.js";

export class GetOnlinePaymentStatusUseCase {
  constructor(
    private paymentOrderRepository: IPaymentOrderRepository,
    private paymentGateway: IPaymentGateway,
    private logger: ILogger
  ) {}

  async execute(orderId: string) {
    if (!orderId || orderId.trim().length < 3) {
      throw new BadRequestError("Order ID tidak valid");
    }

    const order = await this.paymentOrderRepository.findByOrderId(orderId.trim());
    if (!order) {
      throw new NotFoundError("Order pembayaran tidak ditemukan");
    }

    if (order.status === PaymentOrderStatus.PENDING) {
      try {
        const remote = await this.paymentGateway.getPaymentStatus(order.orderId);
        if (remote.status === PaymentOrderStatus.PAID) {
          const paidAmount = remote.paidAmount ?? order.expectedAmount;
          const settled = await this.paymentOrderRepository.settleOrderPaid({
            orderId: order.orderId,
            verifiedPaidAmount: paidAmount,
            gatewayRefId: remote.gatewayRefId ?? null,
            source: "StatusCheck",
          });
          return settled.order;
        }
        if (
          remote.status === PaymentOrderStatus.EXPIRED ||
          remote.status === PaymentOrderStatus.FAILED ||
          remote.status === PaymentOrderStatus.CANCELED
        ) {
          const updated = await this.paymentOrderRepository.markOrderStatus(
            order.orderId,
            remote.status
          );
          return updated ?? order;
        }
      } catch (err) {
        this.logger.warn(
          `[DOKU StatusCheck] Gagal sinkronisasi status order ${order.orderId}: ${
            err instanceof Error ? err.message : String(err)
          }`
        );
      }
    }

    return order;
  }
}
