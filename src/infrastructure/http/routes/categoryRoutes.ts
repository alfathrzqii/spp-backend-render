import { Router } from "express";
import type { AuthMiddlewares } from "../middlewares/authMiddleware.js";
import { roleMiddleware } from "../middlewares/roleMiddleware.js";
import { validateRequest } from "../middlewares/validateRequest.js";
import { categorySchema } from "../schemas/categorySchema.js";
import type { CategoryController } from "../controllers/CategoryController.js";

export function createCategoryRoutes(
  categoryController: CategoryController,
  { authMiddleware }: AuthMiddlewares
): Router {
  const router = Router();

  router.post(
    "/",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN"]),
    validateRequest(categorySchema),
    categoryController.create.bind(categoryController)
  );

  router.get(
    "/",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN"]),
    categoryController.getAll.bind(categoryController)
  );

  router.put(
    "/:id",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN"]),
    validateRequest(categorySchema),
    categoryController.update.bind(categoryController)
  );

  router.delete(
    "/:id",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN"]),
    categoryController.delete.bind(categoryController)
  );

  return router;
}
