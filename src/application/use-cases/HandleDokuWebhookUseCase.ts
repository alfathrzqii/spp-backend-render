import type { IPaymentGateway, VerifyWebhookInput } from "../ports/IPaymentGateway.js";
import type { IPaymentOrderRepository } from "../../domain/repositories/IPaymentOrderRepository.js";
import type { ILogger } from "../../domain/services/ILogger.js";
import { PaymentOrderStatus } from "../../domain/enums/index.js";

export class HandleDokuWebhookUseCase {
  constructor(
    private paymentGateway: IPaymentGateway,
    private paymentOrderRepository: IPaymentOrderRepository,
    private logger: ILogger
  ) {}

  async execute(input: VerifyWebhookInput) {
    const verified = this.paymentGateway.verifyAndParseWebhook(input);

    if (verified.status === PaymentOrderStatus.PAID) {
      const result = await this.paymentOrderRepository.settleOrderPaid({
        orderId: verified.orderId,
        verifiedPaidAmount: verified.paidAmount,
        gatewayRefId: verified.gatewayRefId ?? null,
        source: "Webhook",
      });

      this.logger.info(
        `[DOKU Webhook] Order ${verified.orderId} ${
          result.alreadyPaid ? "sudah lunas sebelumnya (idempotent)" : "berhasil dilunasi"
        }`
      );

      return {
        orderId: verified.orderId,
        status: result.order.status,
        alreadyPaid: result.alreadyPaid,
      };
    }

    if (
      verified.status === PaymentOrderStatus.EXPIRED ||
      verified.status === PaymentOrderStatus.FAILED ||
      verified.status === PaymentOrderStatus.CANCELED
    ) {
      const updated = await this.paymentOrderRepository.markOrderStatus(
        verified.orderId,
        verified.status
      );
      this.logger.info(
        `[DOKU Webhook] Order ${verified.orderId} diperbarui ke status ${verified.status}`
      );
      return {
        orderId: verified.orderId,
        status: updated?.status ?? verified.status,
        alreadyPaid: false,
      };
    }

    return {
      orderId: verified.orderId,
      status: verified.status,
      alreadyPaid: false,
    };
  }
}
