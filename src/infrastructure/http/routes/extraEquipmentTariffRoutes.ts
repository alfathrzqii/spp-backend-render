import { Router } from "express";
import type { AuthMiddlewares } from "../middlewares/authMiddleware.js";
import { roleMiddleware } from "../middlewares/roleMiddleware.js";
import {
  extraEquipmentTariffSchema,
  updateExtraEquipmentTariffSchema,
} from "../schemas/extraEquipmentTariffSchema.js";
import { validateRequest } from "../middlewares/validateRequest.js";
import type { ExtraEquipmentTariffController } from "../controllers/ExtraEquipmentTariffController.js";

export function createExtraEquipmentTariffRoutes(
  controller: ExtraEquipmentTariffController,
  { authMiddleware }: AuthMiddlewares
): Router {
  const router = Router();

  router.post(
    "/",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN"]),
    validateRequest(extraEquipmentTariffSchema),
    controller.create.bind(controller)
  );

  router.get(
    "/",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN"]),
    controller.getAll.bind(controller)
  );

  router.put(
    "/:id",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN"]),
    validateRequest(updateExtraEquipmentTariffSchema),
    controller.update.bind(controller)
  );

  router.delete(
    "/:id",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN"]),
    controller.delete.bind(controller)
  );

  return router;
}
