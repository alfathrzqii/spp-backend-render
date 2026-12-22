import type { Request, Response, NextFunction } from "express";
import { ServiceUnavailableError } from "../../../domain/errors/AppError.js";

export function isOnlinePaymentEnabled(): boolean {
  return process.env["ONLINE_PAYMENT_ENABLED"] === "true";
}

export function requireOnlinePaymentEnabled(
  _req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!isOnlinePaymentEnabled()) {
    next(
      new ServiceUnavailableError(
        "Layanan pembayaran online sedang dalam masa pemeliharaan. Silakan gunakan Transfer Manual BSI atau pembayaran melalui kasir sekolah."
      )
    );
    return;
  }
  next();
}
