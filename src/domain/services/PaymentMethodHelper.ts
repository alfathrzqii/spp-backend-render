import { PaymentMethod } from "../enums/index.js";

/**
 * Normalizes offline cashier payment methods (including legacy "tf_manual" alias)
 * into strict domain PaymentMethod values (TRANSFER or CASH).
 */
export function normalizeOfflinePaymentMethod(
  rawMethod?: string | PaymentMethod | null
): PaymentMethod {
  if (!rawMethod) return PaymentMethod.CASH;
  const normalized = String(rawMethod).trim().toUpperCase();
  if (normalized === "TRANSFER" || normalized === "TF_MANUAL") {
    return PaymentMethod.TRANSFER;
  }
  return PaymentMethod.CASH;
}
