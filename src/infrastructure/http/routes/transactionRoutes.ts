import { Router } from "express";
import type { AuthMiddlewares } from "../middlewares/authMiddleware.js";
import { roleMiddleware } from "../middlewares/roleMiddleware.js";
import { validateRequest } from "../middlewares/validateRequest.js";
import {
  createTransactionSchema,
  updateTransactionSchema,
} from "../schemas/transactionSchema.js";
import type { TransactionController } from "../controllers/TransactionController.js";

export function createTransactionRoutes(
  transactionController: TransactionController,
  { authMiddleware }: AuthMiddlewares
): Router {
  const router = Router();

  router.post(
    "/",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN"]),
    validateRequest(createTransactionSchema),
    transactionController.create.bind(transactionController)
  );

  router.get(
    "/",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN"]),
    transactionController.getAll.bind(transactionController)
  );

  router.put(
    "/:id",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN"]),
    validateRequest(updateTransactionSchema),
    transactionController.update.bind(transactionController)
  );

  router.delete(
    "/:id",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN"]),
    transactionController.delete.bind(transactionController)
  );

  return router;
}
