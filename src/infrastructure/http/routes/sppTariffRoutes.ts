import { Router } from "express";
import type { AuthMiddlewares } from "../middlewares/authMiddleware.js";
import { roleMiddleware } from "../middlewares/roleMiddleware.js";
import { validateRequest } from "../middlewares/validateRequest.js";
import { sppTariffSchema, updateSppTariffSchema } from "../schemas/sppTariffSchema.js";
import type { SppTariffController } from "../controllers/SppTariffController.js";

export function createSppTariffRoutes(
  sppTariffController: SppTariffController,
  { authMiddleware }: AuthMiddlewares
): Router {
  const router = Router();

  router.post(
    "/",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN"]),
    validateRequest(sppTariffSchema),
    sppTariffController.create.bind(sppTariffController)
  );

  router.get(
    "/",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN"]),
    sppTariffController.getAll.bind(sppTariffController)
  );

  router.put(
    "/:id",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN"]),
    validateRequest(updateSppTariffSchema),
    sppTariffController.update.bind(sppTariffController)
  );

  router.delete(
    "/:id",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN"]),
    sppTariffController.delete.bind(sppTariffController)
  );

  return router;
}
