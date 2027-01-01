import { Router } from "express";
import type { AuthMiddlewares } from "../middlewares/authMiddleware.js";
import { roleMiddleware } from "../middlewares/roleMiddleware.js";
import type { ParentController } from "../controllers/ParentController.js";

export function createParentRoutes(
  parentController: ParentController,
  { authMiddleware }: AuthMiddlewares
): Router {
  const router = Router();

  router.get(
    "/children",
    authMiddleware,
    roleMiddleware(["PARENT"]),
    parentController.getChildren.bind(parentController)
  );

  return router;
}
