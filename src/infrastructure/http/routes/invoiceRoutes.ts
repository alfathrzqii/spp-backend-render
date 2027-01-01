import { Router } from "express";
import type { AuthMiddlewares } from "../middlewares/authMiddleware.js";
import { publicLookupRateLimiter } from "../middlewares/rateLimiter.js";
import { roleMiddleware } from "../middlewares/roleMiddleware.js";
import { validateRequest } from "../middlewares/validateRequest.js";
import { requireOnlinePaymentEnabled } from "../middlewares/paymentGatewayGuard.js";
import {
  invoiceIdParamSchema,
  offlinePaymentSchema,
  updateInvoiceStatusSchema,
} from "../schemas/paymentSchema.js";
import type { InvoiceController } from "../controllers/InvoiceController.js";
import type { PakasirController } from "../controllers/PakasirController.js";

export function createInvoiceRoutes(
  invoiceController: InvoiceController,
  pakasirController: PakasirController,
  { authMiddleware, optionalAuthMiddleware }: AuthMiddlewares
): Router {
  const router = Router();

  router.get(
    "/",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN"]),
    invoiceController.getAllInvoices.bind(invoiceController)
  );

  router.post(
    "/pay-offline",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN"]),
    validateRequest(offlinePaymentSchema),
    invoiceController.payOffline.bind(invoiceController)
  );

  router.get(
    "/unpaid",
    authMiddleware,
    invoiceController.getUnpaid.bind(invoiceController)
  );

  router.get(
    "/class-recap",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN", "WALI_KELAS"]),
    invoiceController.getClassRecap.bind(invoiceController)
  );

  router.get(
    "/student/:studentNumber",
    publicLookupRateLimiter,
    optionalAuthMiddleware,
    invoiceController.getStudentInvoices.bind(invoiceController)
  );

  router.post(
    "/pay-online-simulated",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN"]),
    pakasirController.payOnlineSimulated.bind(pakasirController)
  );

  // Pakasir Payment Gateway Routes (dinonaktifkan selama ONLINE_PAYMENT_ENABLED !== "true")
  router.post(
    "/pakasir/create",
    requireOnlinePaymentEnabled,
    pakasirController.createPakasirTransaction.bind(pakasirController)
  );

  router.get(
    "/pakasir/status",
    requireOnlinePaymentEnabled,
    pakasirController.checkPakasirStatus.bind(pakasirController)
  );

  router.post(
    "/pakasir/webhook",
    requireOnlinePaymentEnabled,
    pakasirController.handlePakasirWebhook.bind(pakasirController)
  );

  router.post(
    "/pakasir/simulate",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN"]),
    pakasirController.simulatePakasirPayment.bind(pakasirController)
  );

  router.post(
    "/pakasir/sync",
    requireOnlinePaymentEnabled,
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN", "PARENT"]),
    pakasirController.syncPakasirTransactions.bind(pakasirController)
  );

  router.put(
    "/:id/status",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN"]),
    validateRequest(updateInvoiceStatusSchema),
    invoiceController.updateStatus.bind(invoiceController)
  );

  router.delete(
    "/:id",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN"]),
    validateRequest(invoiceIdParamSchema),
    invoiceController.deleteInvoice.bind(invoiceController)
  );

  return router;
}
