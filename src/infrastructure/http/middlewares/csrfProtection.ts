import type { Request, Response, NextFunction } from "express";
import { ForbiddenError } from "../../../domain/errors/AppError.js";
import { logger } from "../../services/WinstonLogger.js";
import { getAllowedOrigins } from "./corsConfig.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const WEBHOOK_EXEMPT_PREFIXES = [
  "/api/invoices/pakasir/webhook",
  "/api/payments/webhook",
];

const BLOCKED_SIMPLE_FORM_CONTENT_TYPES = [
  "application/x-www-form-urlencoded",
  "text/plain",
];

function isOriginAllowed(origin: string, req: Request): boolean {
  const allowedOrigins = getAllowedOrigins();
  if (allowedOrigins.includes(origin)) {
    return true;
  }

  const host = req.headers.host;
  if (host && (origin === `https://${host}` || origin === `http://${host}`)) {
    return true;
  }

  return false;
}

export function csrfProtection(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (process.env["NODE_ENV"] === "test") {
    return next();
  }

  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    return next();
  }

  // Hanya proteksi request yang membawa cookie sesi autentikasi (access atau refresh token)
  if (!req.cookies?.token && !req.cookies?.refresh_token) {
    return next();
  }

  // Kecualikan endpoint webhook server-to-server
  const path = req.originalUrl || req.path || "";
  if (WEBHOOK_EXEMPT_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    return next();
  }

  // Blokir HTML simple form POST/PUT lintas situs (application/x-www-form-urlencoded & text/plain)
  const contentType = String(req.headers["content-type"] || "").toLowerCase();
  if (BLOCKED_SIMPLE_FORM_CONTENT_TYPES.some((blocked) => contentType.startsWith(blocked))) {
    logger.warn(`[CSRF] Menolak content-type form sederhana (${contentType}) pada ${req.method} ${path}`);
    return next(
      new ForbiddenError("Permintaan ditolak: Content-Type tidak diizinkan untuk endpoint terautentikasi")
    );
  }

  const originHeader = req.headers.origin;
  const refererHeader = req.headers.referer;

  if (typeof originHeader === "string" && originHeader.trim() !== "") {
    if (!isOriginAllowed(originHeader.trim(), req)) {
      logger.warn(`[CSRF] Origin tidak diizinkan: ${originHeader} pada ${req.method} ${path}`);
      return next(new ForbiddenError("Permintaan ditolak: Origin tidak valid"));
    }
    return next();
  }

  if (typeof refererHeader === "string" && refererHeader.trim() !== "") {
    try {
      const refererOrigin = new URL(refererHeader).origin;
      if (!isOriginAllowed(refererOrigin, req)) {
        logger.warn(`[CSRF] Referer origin tidak diizinkan: ${refererOrigin} pada ${req.method} ${path}`);
        return next(new ForbiddenError("Permintaan ditolak: Referer tidak valid"));
      }
      return next();
    } catch {
      logger.warn(`[CSRF] Header Referer tidak valid pada ${req.method} ${path}`);
      return next(new ForbiddenError("Permintaan ditolak: Referer tidak valid"));
    }
  }

  return next();
}
