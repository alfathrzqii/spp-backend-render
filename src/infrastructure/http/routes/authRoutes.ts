import { Router } from "express";
import type { AuthMiddlewares } from "../middlewares/authMiddleware.js";
import { authRateLimiter, refreshRateLimiter } from "../middlewares/rateLimiter.js";
import { validateRequest } from "../middlewares/validateRequest.js";
import { changePasswordSchema, loginSchema } from "../schemas/authSchema.js";
import type { AuthController } from "../controllers/AuthController.js";

export function createAuthRoutes(
  authController: AuthController,
  { authMiddleware }: AuthMiddlewares
): Router {
  const router = Router();

  router.post(
    "/login",
    authRateLimiter,
    validateRequest(loginSchema),
    (req, res, next) => authController.login(req, res, next)
  );
  router.post("/refresh", refreshRateLimiter, (req, res, next) =>
    authController.refresh(req, res, next)
  );
  router.post("/logout", (req, res, next) => authController.logout(req, res, next));
  router.post("/logout-all", authMiddleware, (req, res, next) =>
    authController.logoutAll(req, res, next)
  );
  router.post(
    "/change-password",
    authRateLimiter,
    authMiddleware,
    validateRequest(changePasswordSchema),
    (req, res, next) => authController.changePassword(req, res, next)
  );
  router.get("/me", authMiddleware, (req, res, next) => authController.getMe(req, res, next));

  return router;
}
