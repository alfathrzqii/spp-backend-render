import { describe, it, expect } from "vitest";
import { normalizeOfflinePaymentMethod } from "./PaymentMethodHelper.js";
import { PaymentMethod } from "../enums/index.js";

describe("normalizeOfflinePaymentMethod", () => {
  it("normalizes TRANSFER and legacy tf_manual aliases to PaymentMethod.TRANSFER", () => {
    expect(normalizeOfflinePaymentMethod("TRANSFER")).toBe(PaymentMethod.TRANSFER);
    expect(normalizeOfflinePaymentMethod("transfer")).toBe(PaymentMethod.TRANSFER);
    expect(normalizeOfflinePaymentMethod("tf_manual")).toBe(PaymentMethod.TRANSFER);
    expect(normalizeOfflinePaymentMethod(" TF_MANUAL ")).toBe(PaymentMethod.TRANSFER);
    expect(normalizeOfflinePaymentMethod(PaymentMethod.TRANSFER)).toBe(PaymentMethod.TRANSFER);
  });

  it("defaults empty, unknown, or CASH values to PaymentMethod.CASH", () => {
    expect(normalizeOfflinePaymentMethod(undefined)).toBe(PaymentMethod.CASH);
    expect(normalizeOfflinePaymentMethod(null)).toBe(PaymentMethod.CASH);
    expect(normalizeOfflinePaymentMethod("")).toBe(PaymentMethod.CASH);
    expect(normalizeOfflinePaymentMethod("CASH")).toBe(PaymentMethod.CASH);
    expect(normalizeOfflinePaymentMethod("unknown")).toBe(PaymentMethod.CASH);
  });
});
