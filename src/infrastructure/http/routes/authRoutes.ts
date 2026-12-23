import { Router } from "express";
import { authMiddleware } from "../middlewares/authMiddleware.js";
import { authRateLimiter } from "../middlewares/rateLimiter.js";
import { validateRequest } from "../middlewares/validateRequest.js";
import { loginSchema } from "../schemas/authSchema.js";
import type { AuthController } from "../controllers/AuthController.js";

export function createAuthRoutes(authController: AuthController): Router {
  const router = Router();

  router.post(
    "/login",
    authRateLimiter,
    validateRequest(loginSchema),
    (req, res, next) => authController.login(req, res, next)
  );
  router.post("/logout", (req, res, next) => authController.logout(req, res, next));
  router.get("/me", authMiddleware, (req, res, next) => authController.getMe(req, res, next));

  return router;
}
