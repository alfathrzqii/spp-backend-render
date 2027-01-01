import { Router } from "express";
import type { AuthMiddlewares } from "../middlewares/authMiddleware.js";
import { roleMiddleware } from "../middlewares/roleMiddleware.js";
import type { ActivityLogController } from "../controllers/ActivityLogController.js";

export function createActivityLogRoutes(
  controller: ActivityLogController,
  { authMiddleware }: AuthMiddlewares
): Router {
  const router = Router();

  router.get(
    "/",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN"]),
    controller.getAll.bind(controller)
  );

  return router;
}
