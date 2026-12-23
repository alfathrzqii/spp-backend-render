import crypto from "crypto";
import type {
  CreatePaymentGatewayRequest,
  CreatePaymentGatewayResult,
  GatewayPaymentStatusResult,
  IPaymentGateway,
  VerifiedWebhookPayload,
  VerifyWebhookInput,
} from "../../application/ports/IPaymentGateway.js";
import { PaymentOrderStatus } from "../../domain/enums/index.js";
import {
  BadRequestError,
  ServiceUnavailableError,
  UnauthorizedError,
} from "../../domain/errors/AppError.js";

export interface DokuGatewayConfig {
  clientId?: string | undefined;
  secretKey?: string | undefined;
  apiBaseUrl?: string | undefined;
  replayWindowSeconds?: number | undefined;
  timeoutMs?: number | undefined;
  isEnabled?: (() => boolean) | undefined;
  now?: (() => number) | undefined;
}

const DEFAULT_REPLAY_WINDOW_SECONDS = 300;
const DEFAULT_TIMEOUT_MS = 15_000;
const DOKU_CHECKOUT_TARGET = "/checkout/v1/payment";
const DOKU_STATUS_TARGET_PREFIX = "/orders/v1/status";

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function getHeaderValue(
  headers: Record<string, string | string[] | undefined>,
  targetName: string
): string | undefined {
  const lowerTarget = targetName.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lowerTarget) {
      if (Array.isArray(value)) {
        return value[0];
      }
      return value;
    }
  }
  return undefined;
}

export function normalizeDokuStatus(rawStatus: string | undefined): PaymentOrderStatus {
  const normalized = (rawStatus || "").trim().toUpperCase();
  if (normalized === "SUCCESS" || normalized === "PAID" || normalized === "SETTLED") {
    return PaymentOrderStatus.PAID;
  }
  if (normalized === "EXPIRED") {
    return PaymentOrderStatus.EXPIRED;
  }
  if (normalized === "FAILED" || normalized === "REJECTED") {
    return PaymentOrderStatus.FAILED;
  }
  if (normalized === "CANCELED" || normalized === "CANCELLED") {
    return PaymentOrderStatus.CANCELED;
  }
  return PaymentOrderStatus.PENDING;
}

export class DokuPaymentGateway implements IPaymentGateway {
  public readonly providerName = "DOKU";

  private readonly config: DokuGatewayConfig;

  constructor(config: DokuGatewayConfig = {}) {
    this.config = config;
  }

  private isGatewayEnabled(): boolean {
    if (this.config.isEnabled) {
      return this.config.isEnabled();
    }
    return process.env["ONLINE_PAYMENT_ENABLED"] === "true";
  }

  private getCredentials(): { clientId: string; secretKey: string; apiBaseUrl: string } {
    const clientId = (this.config.clientId ?? process.env["DOKU_CLIENT_ID"] ?? "").trim();
    const secretKey = (this.config.secretKey ?? process.env["DOKU_SECRET_KEY"] ?? "").trim();
    const defaultBaseUrl =
      process.env["NODE_ENV"] === "production"
        ? "https://api.doku.com"
        : "https://api-sandbox.doku.com";
    const apiBaseUrl = (
      this.config.apiBaseUrl ??
      process.env["DOKU_API_BASE_URL"] ??
      defaultBaseUrl
    ).replace(/\/+$/, "");

    return { clientId, secretKey, apiBaseUrl };
  }

  private getReplayWindowSeconds(): number {
    if (this.config.replayWindowSeconds !== undefined) {
      return this.config.replayWindowSeconds;
    }
    const parsed = Number(process.env["DOKU_WEBHOOK_REPLAY_WINDOW_SECONDS"]);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_REPLAY_WINDOW_SECONDS;
  }

  private getNowMs(): number {
    return this.config.now ? this.config.now() : Date.now();
  }

  public computeDigestBase64(rawBody: string): string {
    return crypto.createHash("sha256").update(rawBody, "utf8").digest("base64");
  }

  public computeSignature(params: {
    clientId: string;
    requestId: string;
    requestTimestamp: string;
    requestTarget: string;
    secretKey: string;
    digestBase64?: string | undefined;
  }): string {
    const lines = [
      `Client-Id:${params.clientId}`,
      `Request-Id:${params.requestId}`,
      `Request-Timestamp:${params.requestTimestamp}`,
      `Request-Target:${params.requestTarget}`,
    ];

    if (params.digestBase64 !== undefined) {
      lines.push(`Digest:${params.digestBase64}`);
    }

    const componentSignature = lines.join("\n");
    const hmac = crypto
      .createHmac("sha256", params.secretKey)
      .update(componentSignature, "utf8")
      .digest("base64");

    return `HMACSHA256=${hmac}`;
  }

  async createPayment(request: CreatePaymentGatewayRequest): Promise<CreatePaymentGatewayResult> {
    if (!this.isGatewayEnabled()) {
      throw new ServiceUnavailableError(
        "Layanan pembayaran online DOKU sedang nonaktif. Silakan gunakan Transfer Manual BSI atau kasir sekolah."
      );
    }

    const { clientId, secretKey, apiBaseUrl } = this.getCredentials();
    if (!clientId || !secretKey) {
      throw new ServiceUnavailableError(
        "Konfigurasi DOKU Payment Gateway belum lengkap (DOKU_CLIENT_ID / DOKU_SECRET_KEY)."
      );
    }

    const requestId = crypto.randomUUID();
    const requestTimestamp = new Date(this.getNowMs()).toISOString().replace(/\.\d{3}Z$/, "Z");
    const expiryMinutes = request.expiryMinutes ?? 60;

    const payload: Record<string, unknown> = {
      order: {
        amount: request.amount,
        invoice_number: request.orderId,
        currency: "IDR",
        ...(request.callbackUrl ? { callback_url: request.callbackUrl } : {}),
        line_items: request.lineItems.map((item) => ({
          name: item.name,
          price: item.price,
          quantity: item.quantity,
        })),
      },
      payment: {
        payment_due_date: expiryMinutes,
      },
      customer: {
        name: request.customerName,
        ...(request.customerEmail ? { email: request.customerEmail } : {}),
        ...(request.customerPhone ? { phone: request.customerPhone } : {}),
      },
    };

    const rawBody = JSON.stringify(payload);
    const digestBase64 = this.computeDigestBase64(rawBody);
    const signature = this.computeSignature({
      clientId,
      requestId,
      requestTimestamp,
      requestTarget: DOKU_CHECKOUT_TARGET,
      digestBase64,
      secretKey,
    });

    const response = await fetch(`${apiBaseUrl}${DOKU_CHECKOUT_TARGET}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Client-Id": clientId,
        "Request-Id": requestId,
        "Request-Timestamp": requestTimestamp,
        Digest: `SHA-256=${digestBase64}`,
        Signature: signature,
      },
      body: rawBody,
      signal: AbortSignal.timeout(this.config.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });

    const data = (await response.json().catch(() => ({}))) as {
      response?: {
        order?: { invoice_number?: string; amount?: number | string };
        payment?: {
          url?: string;
          token_id?: string;
          expired_date?: string;
          payment_code?: string;
        };
      };
      error?: { message?: string };
      message?: string[];
    };

    if (!response.ok) {
      const errorDetail =
        data?.error?.message ||
        (Array.isArray(data?.message) ? data.message.join(", ") : undefined) ||
        `HTTP ${response.status}`;
      throw new ServiceUnavailableError(`Gagal membuat transaksi DOKU: ${errorDetail}`);
    }

    const paymentNode = data?.response?.payment;
    const expiredAt = paymentNode?.expired_date ? new Date(paymentNode.expired_date) : null;

    return {
      provider: this.providerName,
      orderId: data?.response?.order?.invoice_number || request.orderId,
      totalAmount: Number(data?.response?.order?.amount ?? request.amount),
      paymentUrl: paymentNode?.url ?? null,
      paymentCode: paymentNode?.payment_code ?? null,
      gatewayRefId: paymentNode?.token_id ?? requestId,
      expiredAt: expiredAt && !Number.isNaN(expiredAt.getTime()) ? expiredAt : null,
    };
  }

  async getPaymentStatus(orderId: string): Promise<GatewayPaymentStatusResult> {
    if (!this.isGatewayEnabled()) {
      throw new ServiceUnavailableError(
        "Layanan pembayaran online DOKU sedang nonaktif."
      );
    }

    const { clientId, secretKey, apiBaseUrl } = this.getCredentials();
    if (!clientId || !secretKey) {
      throw new ServiceUnavailableError(
        "Konfigurasi DOKU Payment Gateway belum lengkap."
      );
    }

    const encodedOrderId = encodeURIComponent(orderId);
    const requestTarget = `${DOKU_STATUS_TARGET_PREFIX}/${encodedOrderId}`;
    const requestId = crypto.randomUUID();
    const requestTimestamp = new Date(this.getNowMs()).toISOString().replace(/\.\d{3}Z$/, "Z");
    const signature = this.computeSignature({
      clientId,
      requestId,
      requestTimestamp,
      requestTarget,
      secretKey,
    });

    const response = await fetch(`${apiBaseUrl}${requestTarget}`, {
      method: "GET",
      headers: {
        "Client-Id": clientId,
        "Request-Id": requestId,
        "Request-Timestamp": requestTimestamp,
        Signature: signature,
      },
      signal: AbortSignal.timeout(this.config.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new ServiceUnavailableError(
        `Gagal memeriksa status transaksi DOKU (HTTP ${response.status})`
      );
    }

    const data = (await response.json().catch(() => ({}))) as {
      order?: { invoice_number?: string; amount?: number | string };
      transaction?: { status?: string; original_request_id?: string };
    };

    const parsedAmount = Number(data?.order?.amount);
    return {
      orderId: data?.order?.invoice_number || orderId,
      status: normalizeDokuStatus(data?.transaction?.status),
      paidAmount: Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : undefined,
      gatewayRefId: data?.transaction?.original_request_id ?? null,
    };
  }

  verifyAndParseWebhook(input: VerifyWebhookInput): VerifiedWebhookPayload {
    const { clientId, secretKey } = this.getCredentials();
    if (!clientId || !secretKey) {
      throw new UnauthorizedError("Verifikasi webhook DOKU gagal: kredensial belum dikonfigurasi");
    }

    const headerClientId = getHeaderValue(input.headers, "client-id")?.trim();
    const headerRequestId = getHeaderValue(input.headers, "request-id")?.trim();
    const headerTimestamp = getHeaderValue(input.headers, "request-timestamp")?.trim();
    const headerSignature = getHeaderValue(input.headers, "signature")?.trim();
    const headerDigest = getHeaderValue(input.headers, "digest")?.trim();

    if (!headerClientId || !headerRequestId || !headerTimestamp || !headerSignature) {
      throw new UnauthorizedError("Header autentikasi webhook DOKU tidak lengkap");
    }

    if (!timingSafeEqualString(headerClientId, clientId)) {
      throw new UnauthorizedError("Client-Id webhook DOKU tidak valid");
    }

    const timestampMs = Date.parse(headerTimestamp);
    if (Number.isNaN(timestampMs)) {
      throw new UnauthorizedError("Format Request-Timestamp webhook DOKU tidak valid");
    }

    const replayWindowMs = this.getReplayWindowSeconds() * 1000;
    const skewMs = Math.abs(this.getNowMs() - timestampMs);
    if (skewMs > replayWindowMs) {
      throw new UnauthorizedError("Request-Timestamp webhook DOKU kedaluwarsa (di luar jendela replay)");
    }

    const computedDigestBase64 = this.computeDigestBase64(input.rawBody);

    if (headerDigest) {
      const normalizedDigest = headerDigest.startsWith("SHA-256=")
        ? headerDigest.slice("SHA-256=".length)
        : headerDigest;
      if (!timingSafeEqualString(normalizedDigest, computedDigestBase64)) {
        throw new UnauthorizedError("Digest payload webhook DOKU tidak cocok");
      }
    }

    const expectedSignature = this.computeSignature({
      clientId: headerClientId,
      requestId: headerRequestId,
      requestTimestamp: headerTimestamp,
      requestTarget: input.requestTarget,
      digestBase64: computedDigestBase64,
      secretKey,
    });

    if (!timingSafeEqualString(headerSignature, expectedSignature)) {
      throw new UnauthorizedError("Signature HMAC-SHA256 webhook DOKU tidak valid");
    }

    let parsed: {
      order?: { invoice_number?: string; amount?: number | string };
      transaction?: { status?: string; original_request_id?: string };
    };

    try {
      parsed = JSON.parse(input.rawBody);
    } catch {
      throw new BadRequestError("Payload JSON webhook DOKU tidak valid");
    }

    const orderId = parsed?.order?.invoice_number?.trim();
    const paidAmount = Number(parsed?.order?.amount);

    if (!orderId || !Number.isFinite(paidAmount) || paidAmount < 0) {
      throw new BadRequestError("Field order.invoice_number atau order.amount pada webhook DOKU tidak valid");
    }

    return {
      orderId,
      status: normalizeDokuStatus(parsed?.transaction?.status),
      paidAmount,
      gatewayRefId: parsed?.transaction?.original_request_id ?? headerRequestId,
      rawStatus: parsed?.transaction?.status,
    };
  }
}
