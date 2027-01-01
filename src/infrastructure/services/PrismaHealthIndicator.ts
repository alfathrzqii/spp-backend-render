import prisma from "../database/prisma.js";
import type {
  DatabaseHealthStatus,
  IDatabaseHealthIndicator,
} from "../../application/ports/IDatabaseHealthIndicator.js";

const HEALTH_QUERY_TIMEOUT_MS = 5000;

export class PrismaHealthIndicator implements IDatabaseHealthIndicator {
  async checkHealth(): Promise<DatabaseHealthStatus> {
    const startNs = process.hrtime.bigint();
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      await Promise.race([
        prisma.$queryRaw`SELECT 1`,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("Database health check timed out")),
            HEALTH_QUERY_TIMEOUT_MS
          );
          if (timer.unref) {
            timer.unref();
          }
        }),
      ]);

      const latencyMs = Math.max(
        0,
        Math.round(Number(process.hrtime.bigint() - startNs) / 1e6)
      );
      return { healthy: true, latencyMs };
    } catch {
      const latencyMs = Math.max(
        0,
        Math.round(Number(process.hrtime.bigint() - startNs) / 1e6)
      );
      return { healthy: false, latencyMs };
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  async isHealthy(): Promise<boolean> {
    const result = await this.checkHealth();
    return result.healthy;
  }
}
