import type { Request, Response, NextFunction } from "express";
import {
  DomainError,
  BadRequestError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
  ServiceUnavailableError,
} from "../../../domain/errors/AppError.js";
import { logger } from "../../services/WinstonLogger.js";
import { getRequestId } from "../../services/RequestContext.js";
import { notifyCriticalError } from "../../services/AlertNotifier.js";

function mapPrismaError(err: any): { statusCode: number; message: string } | null {
  if (!err || typeof err !== "object") {
    return null;
  }

  if (err.name === "PrismaClientValidationError") {
    return {
      statusCode: 400,
      message: "Format data permintaan tidak valid",
    };
  }

  const code = typeof err.code === "string" ? err.code : "";
  if (err.name === "PrismaClientKnownRequestError" || /^P20\d{2}$/.test(code)) {
    switch (code) {
      case "P2002":
        return {
          statusCode: 409,
          message: "Data sudah terdaftar (duplikat nilai unik)",
        };
      case "P2003":
        return {
          statusCode: 409,
          message: "Operasi ditolak karena data masih terhubung dengan relasi lain atau referensi tidak valid",
        };
      case "P2014":
        return {
          statusCode: 409,
          message: "Operasi ditolak karena melanggar relasi data wajib",
        };
      case "P2025":
        return {
          statusCode: 404,
          message: "Data yang diminta tidak ditemukan",
        };
      case "P2000":
      case "P2006":
      case "P2007":
        return {
          statusCode: 400,
          message: "Format atau panjang nilai input tidak valid",
        };
      default:
        return null;
    }
  }

  return null;
}

export function errorHandler(
  err: any,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  let statusCode = 500;
  let message = err?.message || "Terjadi kesalahan internal pada server";
  const requestId = req?.requestId || getRequestId();

  if (err instanceof BadRequestError) {
    statusCode = 400;
  } else if (err instanceof UnauthorizedError) {
    statusCode = 401;
  } else if (err instanceof ForbiddenError) {
    statusCode = 403;
  } else if (err instanceof NotFoundError) {
    statusCode = 404;
  } else if (err instanceof ConflictError) {
    statusCode = 409;
  } else if (err instanceof ServiceUnavailableError) {
    statusCode = 503;
  } else if (err instanceof DomainError) {
    statusCode = 400;
  } else {
    const mappedPrisma = mapPrismaError(err);
    if (mappedPrisma) {
      statusCode = mappedPrisma.statusCode;
      message = mappedPrisma.message;
    } else if (err?.statusCode && typeof err.statusCode === "number") {
      // Backward compatibility for external/framework errors
      statusCode = err.statusCode;
    }
  }

  if (statusCode >= 500) {
    logger.error(err?.message || "Unhandled internal error", err?.stack, {
      requestId,
      method: req?.method,
      path: req?.originalUrl || req?.url,
      userId: req?.user?.id ?? null,
      statusCode,
    });
    notifyCriticalError({
      title: "Unhandled Server Error (500)",
      message: err?.message || "Unhandled internal error",
      requestId,
      method: req?.method,
      path: req?.originalUrl || req?.url,
      statusCode,
    });
    if (process.env["NODE_ENV"] === "production") {
      message = "Terjadi kesalahan internal pada server";
    }
  }

  const body: { success: false; message: string; requestId?: string } = {
    success: false,
    message,
  };
  if (statusCode >= 500 && requestId) {
    body.requestId = requestId;
  }

  res.status(statusCode).json(body);
}

