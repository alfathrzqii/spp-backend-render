import type { Request, Response, NextFunction } from "express";
import type { CreateOnlinePaymentUseCase } from "../../../application/use-cases/CreateOnlinePaymentUseCase.js";
import type { HandleDokuWebhookUseCase } from "../../../application/use-cases/HandleDokuWebhookUseCase.js";
import type { GetOnlinePaymentStatusUseCase } from "../../../application/use-cases/GetOnlinePaymentStatusUseCase.js";
import type { InvoiceType } from "../../../domain/enums/index.js";

export class PaymentGatewayController {
  constructor(
    private createOnlinePaymentUseCase: CreateOnlinePaymentUseCase,
    private handleDokuWebhookUseCase: HandleDokuWebhookUseCase,
    private getOnlinePaymentStatusUseCase: GetOnlinePaymentStatusUseCase
  ) {}

  async createOnlinePayment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { studentNumber, paymentMethod, items, callbackUrl } = req.body as {
        studentNumber: string;
        paymentMethod: string;
        items: Array<{ month: number; year: number; invoiceType: InvoiceType }>;
        callbackUrl?: string;
      };

      const result = await this.createOnlinePaymentUseCase.execute({
        studentNumber,
        paymentMethod,
        items,
        callbackUrl,
      });

      res.status(201).json({
        success: true,
        message: "Order pembayaran online berhasil dibuat",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async getPaymentStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const orderId = String(req.params["orderId"] || "");
      const order = await this.getOnlinePaymentStatusUseCase.execute(orderId);

      res.status(200).json({
        success: true,
        data: {
          orderId: order.orderId,
          provider: order.provider,
          status: order.status,
          expectedAmount: order.expectedAmount,
          paidAmount: order.paidAmount,
          paymentMethod: order.paymentMethod,
          paymentUrl: order.paymentUrl,
          paymentCode: order.paymentCode,
          expiredAt: order.expiredAt,
          paidAt: order.paidAt,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async handleDokuWebhook(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const rawBody = req.rawBody ?? JSON.stringify(req.body ?? {});
      const requestTarget = (req.originalUrl || req.path || "/api/payments/webhook/doku").split("?")[0]!;

      const result = await this.handleDokuWebhookUseCase.execute({
        rawBody,
        headers: req.headers,
        requestTarget,
      });

      res.status(200).json({
        success: true,
        message: "Webhook DOKU berhasil diproses",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
}
