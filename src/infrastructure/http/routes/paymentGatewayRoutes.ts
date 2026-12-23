import { Router } from "express";
import type { PaymentGatewayController } from "../controllers/PaymentGatewayController.js";
import { requireOnlinePaymentEnabled } from "../middlewares/paymentGatewayGuard.js";
import { publicLookupRateLimiter } from "../middlewares/rateLimiter.js";
import { validateRequest } from "../middlewares/validateRequest.js";
import {
  createOnlinePaymentSchema,
  getOnlinePaymentStatusSchema,
} from "../schemas/dokuPaymentSchema.js";

export function createPaymentGatewayRoutes(controller: PaymentGatewayController): Router {
  const router = Router();

  router.post(
    "/online/create",
    publicLookupRateLimiter,
    requireOnlinePaymentEnabled,
    validateRequest(createOnlinePaymentSchema),
    controller.createOnlinePayment.bind(controller)
  );

  router.get(
    "/online/:orderId/status",
    publicLookupRateLimiter,
    requireOnlinePaymentEnabled,
    validateRequest(getOnlinePaymentStatusSchema),
    controller.getPaymentStatus.bind(controller)
  );

  router.post(
    "/webhook/doku",
    requireOnlinePaymentEnabled,
    controller.handleDokuWebhook.bind(controller)
  );

  return router;
}
