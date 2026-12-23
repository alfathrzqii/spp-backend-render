import { describe, it, expect } from "vitest";
import { DokuPaymentGateway, normalizeDokuStatus } from "./DokuPaymentGateway.js";
import { PaymentOrderStatus } from "../../domain/enums/index.js";
import { ServiceUnavailableError, UnauthorizedError } from "../../domain/errors/AppError.js";

describe("DokuPaymentGateway", () => {
  const fixedNowMs = Date.parse("2026-12-24T01:00:00Z");
  const clientId = "BRN-ALUSWAH-001";
  const secretKey = "SK-super-secret-doku-key-for-testing";
  const requestTarget = "/api/payments/webhook/doku";

  const createGateway = (enabled = true) =>
    new DokuPaymentGateway({
      clientId,
      secretKey,
      apiBaseUrl: "https://api-sandbox.doku.com",
      replayWindowSeconds: 300,
      isEnabled: () => enabled,
      now: () => fixedNowMs,
    });

  it("verifies a valid DOKU webhook signature, digest, and timestamp", () => {
    const gateway = createGateway();
    const rawBody = JSON.stringify({
      order: { invoice_number: "ALUSWAH-2026-0001", amount: 175000 },
      transaction: { status: "SUCCESS", original_request_id: "DOKU-REQ-99" },
    });
    const requestId = "req-12345";
    const requestTimestamp = "2026-12-24T00:59:30Z";
    const digestBase64 = gateway.computeDigestBase64(rawBody);
    const signature = gateway.computeSignature({
      clientId,
      requestId,
      requestTimestamp,
      requestTarget,
      digestBase64,
      secretKey,
    });

    const verified = gateway.verifyAndParseWebhook({
      rawBody,
      requestTarget,
      headers: {
        "client-id": clientId,
        "request-id": requestId,
        "request-timestamp": requestTimestamp,
        digest: `SHA-256=${digestBase64}`,
        signature,
      },
    });

    expect(verified).toEqual({
      orderId: "ALUSWAH-2026-0001",
      status: PaymentOrderStatus.PAID,
      paidAmount: 175000,
      gatewayRefId: "DOKU-REQ-99",
      rawStatus: "SUCCESS",
    });
  });

  it("rejects tampered webhook body even with original signature", () => {
    const gateway = createGateway();
    const originalBody = JSON.stringify({
      order: { invoice_number: "ALUSWAH-2026-0001", amount: 175000 },
      transaction: { status: "SUCCESS" },
    });
    const tamperedBody = JSON.stringify({
      order: { invoice_number: "ALUSWAH-2026-0001", amount: 1 },
      transaction: { status: "SUCCESS" },
    });
    const requestId = "req-tamper";
    const requestTimestamp = "2026-12-24T01:00:00Z";
    const digestBase64 = gateway.computeDigestBase64(originalBody);
    const signature = gateway.computeSignature({
      clientId,
      requestId,
      requestTimestamp,
      requestTarget,
      digestBase64,
      secretKey,
    });

    expect(() =>
      gateway.verifyAndParseWebhook({
        rawBody: tamperedBody,
        requestTarget,
        headers: {
          "client-id": clientId,
          "request-id": requestId,
          "request-timestamp": requestTimestamp,
          signature,
        },
      })
    ).toThrow(UnauthorizedError);
  });

  it("rejects webhook outside replay timestamp window", () => {
    const gateway = createGateway();
    const rawBody = JSON.stringify({
      order: { invoice_number: "ALUSWAH-2026-0001", amount: 175000 },
      transaction: { status: "SUCCESS" },
    });
    const requestId = "req-old";
    const oldTimestamp = "2026-12-24T00:50:00Z"; // 10 minutes older (> 5 min window)
    const digestBase64 = gateway.computeDigestBase64(rawBody);
    const signature = gateway.computeSignature({
      clientId,
      requestId,
      requestTimestamp: oldTimestamp,
      requestTarget,
      digestBase64,
      secretKey,
    });

    expect(() =>
      gateway.verifyAndParseWebhook({
        rawBody,
        requestTarget,
        headers: {
          "client-id": clientId,
          "request-id": requestId,
          "request-timestamp": oldTimestamp,
          signature,
        },
      })
    ).toThrow(UnauthorizedError);
  });

  it("rejects webhook with mismatched Client-Id", () => {
    const gateway = createGateway();
    const rawBody = JSON.stringify({
      order: { invoice_number: "ALUSWAH-2026-0001", amount: 175000 },
      transaction: { status: "SUCCESS" },
    });
    const requestId = "req-wrong-client";
    const requestTimestamp = "2026-12-24T01:00:00Z";
    const digestBase64 = gateway.computeDigestBase64(rawBody);
    const signature = gateway.computeSignature({
      clientId: "BRN-OTHER",
      requestId,
      requestTimestamp,
      requestTarget,
      digestBase64,
      secretKey,
    });

    expect(() =>
      gateway.verifyAndParseWebhook({
        rawBody,
        requestTarget,
        headers: {
          "client-id": "BRN-OTHER",
          "request-id": requestId,
          "request-timestamp": requestTimestamp,
          signature,
        },
      })
    ).toThrow(UnauthorizedError);
  });

  it("fails closed with 503 when ONLINE_PAYMENT_ENABLED is false", async () => {
    const gateway = createGateway(false);
    await expect(
      gateway.createPayment({
        orderId: "ALUSWAH-1",
        amount: 175000,
        paymentMethod: "QRIS",
        customerName: "Ahmad",
        lineItems: [{ name: "SPP Januari 2026", price: 175000, quantity: 1 }],
      })
    ).rejects.toThrow(ServiceUnavailableError);
  });

  it("normalizes DOKU transaction statuses cleanly", () => {
    expect(normalizeDokuStatus("SUCCESS")).toBe(PaymentOrderStatus.PAID);
    expect(normalizeDokuStatus("EXPIRED")).toBe(PaymentOrderStatus.EXPIRED);
    expect(normalizeDokuStatus("FAILED")).toBe(PaymentOrderStatus.FAILED);
    expect(normalizeDokuStatus("CANCELLED")).toBe(PaymentOrderStatus.CANCELED);
    expect(normalizeDokuStatus("PENDING")).toBe(PaymentOrderStatus.PENDING);
  });
});
