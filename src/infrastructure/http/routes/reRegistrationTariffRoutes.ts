import { Router } from "express";
import type { AuthMiddlewares } from "../middlewares/authMiddleware.js";
import { roleMiddleware } from "../middlewares/roleMiddleware.js";
import {
  reRegistrationTariffSchema,
  updateReRegistrationTariffSchema,
} from "../schemas/reRegistrationTariffSchema.js";
import { validateRequest } from "../middlewares/validateRequest.js";
import type { ReRegistrationTariffController } from "../controllers/ReRegistrationTariffController.js";

export function createReRegistrationTariffRoutes(
  controller: ReRegistrationTariffController,
  { authMiddleware }: AuthMiddlewares
): Router {
  const router = Router();

  router.post(
    "/",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN"]),
    validateRequest(reRegistrationTariffSchema),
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
    validateRequest(updateReRegistrationTariffSchema),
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
