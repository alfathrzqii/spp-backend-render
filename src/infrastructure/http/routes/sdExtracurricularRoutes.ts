import { Router } from "express";
import { authMiddleware } from "../middlewares/authMiddleware.js";
import { roleMiddleware } from "../middlewares/roleMiddleware.js";
import {
  sdExtracurricularSchema,
  updateSdExtracurricularSchema,
} from "../schemas/sdExtracurricularSchema.js";
import { validateRequest } from "../middlewares/validateRequest.js";
import type { SdExtracurricularController } from "../controllers/SdExtracurricularController.js";

export function createSdExtracurricularRoutes(
  controller: SdExtracurricularController
): Router {
  const router = Router();

  router.post(
    "/",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN"]),
    validateRequest(sdExtracurricularSchema),
    controller.create.bind(controller)
  );

  router.get(
    "/",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN", "WALI_KELAS"]),
    controller.getAll.bind(controller)
  );

  router.put(
    "/:id",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN"]),
    validateRequest(updateSdExtracurricularSchema),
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
