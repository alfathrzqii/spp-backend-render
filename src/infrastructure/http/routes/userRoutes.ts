import { Router } from "express";
import type { AuthMiddlewares } from "../middlewares/authMiddleware.js";
import { roleMiddleware } from "../middlewares/roleMiddleware.js";
import { validateRequest } from "../middlewares/validateRequest.js";
import {
  createUserSchema,
  resetPasswordSchema,
  updateUserSchema,
  userIdParamSchema,
} from "../schemas/userSchema.js";
import type { UserController } from "../controllers/UserController.js";

export function createUserRoutes(
  userController: UserController,
  { authMiddleware }: AuthMiddlewares
): Router {
  const router = Router();

  // Rute Pengelolaan Pengguna (Hanya SUPER_ADMIN)
  router.use(authMiddleware, roleMiddleware(["SUPER_ADMIN"]));

  router.get("/", userController.getAll.bind(userController));
  router.post("/", validateRequest(createUserSchema), userController.create.bind(userController));
  router.put("/:id", validateRequest(updateUserSchema), userController.update.bind(userController));
  router.post(
    "/:id/reset-password",
    validateRequest(resetPasswordSchema),
    userController.resetPassword.bind(userController)
  );
  router.delete(
    "/:id",
    validateRequest(userIdParamSchema),
    userController.delete.bind(userController)
  );

  return router;
}
