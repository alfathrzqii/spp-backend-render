import { Router } from "express";
import type { HealthCheckController } from "../controllers/HealthCheckController.js";

export function createHealthRoutes(healthCheckController: HealthCheckController): Router {
  const router = Router();
  router.get("/", (req, res, next) => healthCheckController.check(req, res, next));
  return router;
}
