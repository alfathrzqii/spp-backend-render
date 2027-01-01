import type { Request, Response, NextFunction } from "express";
import type { IDatabaseHealthIndicator } from "../../../application/ports/IDatabaseHealthIndicator.js";

export class HealthCheckController {
  constructor(private dbHealthIndicator: IDatabaseHealthIndicator) {}

  async check(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dbResult = this.dbHealthIndicator.checkHealth
        ? await this.dbHealthIndicator.checkHealth()
        : { healthy: await this.dbHealthIndicator.isHealthy(), latencyMs: 0 };

      const status = dbResult.healthy ? "ok" : "error";
      const statusCode = dbResult.healthy ? 200 : 503;

      res.status(statusCode).json({
        status,
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        checks: {
          database: dbResult.healthy ? "up" : "down",
          databaseLatencyMs: dbResult.latencyMs,
        },
      });
    } catch (error) {
      next(error);
    }
  }
}
