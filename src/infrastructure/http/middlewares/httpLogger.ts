import type { Request, Response, NextFunction } from "express";
import { logger } from "../../services/WinstonLogger.js";
import { extractClientIp } from "../utils/requestIp.js";

function getSlowRequestThresholdMs(): number {
  const parsed = Number(process.env["SLOW_REQUEST_THRESHOLD_MS"]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1000;
}

const SILENT_HEALTH_PATHS = new Set(["/health", "/api/health"]);

export function httpLogger(req: Request, res: Response, next: NextFunction): void {
  const startNs = process.hrtime.bigint();

  res.on("finish", () => {
    const durationMs = Number(((Number(process.hrtime.bigint() - startNs)) / 1e6).toFixed(1));
    const statusCode = res.statusCode;
    const path = req.originalUrl || req.url;
    const slowThresholdMs = getSlowRequestThresholdMs();
    const isSlow = durationMs >= slowThresholdMs;

    // Hindari noise log dari polling Uptime Monitor pada /health selama status 200 & respons cepat
    if (
      req.method === "GET" &&
      SILENT_HEALTH_PATHS.has(path) &&
      statusCode < 400 &&
      !isSlow
    ) {
      return;
    }

    const logMeta = {
      type: "http_request",
      method: req.method,
      path,
      statusCode,
      durationMs,
      requestId: req.requestId,
      userId: req.user?.id ?? null,
      ip: extractClientIp(req),
      contentLength: res.getHeader("content-length") ?? null,
      slow: isSlow,
    };

    const summary = `${req.method} ${path} ${statusCode} ${durationMs}ms`;

    if (statusCode >= 500 || isSlow) {
      logger.warn(isSlow ? `[SLOW REQUEST] ${summary}` : summary, logMeta);
    } else {
      logger.info(summary, logMeta);
    }
  });

  next();
}

export default httpLogger;
