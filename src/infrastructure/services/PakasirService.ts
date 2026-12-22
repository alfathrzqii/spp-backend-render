import type { IPakasirService, PakasirCreateResponse, PakasirDetailResponse } from "../../application/ports/IPakasirService.js";
import { BadRequestError, ServiceUnavailableError } from "../../domain/errors/AppError.js";
import { logger } from "./WinstonLogger.js";

const PAYMENT_METHOD_MAP: Record<string, string> = {
  qris: "qris",
  gopay: "qris",
  bni_va: "bni_va",
  bri_va: "bri_va",
  cimb_niaga_va: "cimb_niaga_va",
  permata_va: "permata_va",
  maybank_va: "maybank_va",
  bsi_va: "bsi_va",
  mandiri: "bni_va",
  va_mandiri: "bni_va",
  bca: "bri_va",
  va_bca: "bri_va",
};

const REQUEST_TIMEOUT_MS = 8000;

export class PakasirService implements IPakasirService {
  private projectSlug: string;
  private apiKey: string;

  constructor() {
    this.projectSlug = process.env["PAKASIR_PROJECT_SLUG"]?.trim() || "";
    this.apiKey = process.env["PAKASIR_API_KEY"]?.trim() || "";
  }

  private ensureGatewayConfigured(): void {
    if (process.env["ONLINE_PAYMENT_ENABLED"] !== "true") {
      throw new ServiceUnavailableError(
        "Layanan pembayaran online sedang dalam masa pemeliharaan. Silakan gunakan Transfer Manual BSI atau pembayaran melalui kasir sekolah."
      );
    }

    if (!this.projectSlug || !this.apiKey) {
      throw new ServiceUnavailableError(
        "Konfigurasi payment gateway belum tersedia. Silakan gunakan Transfer Manual BSI."
      );
    }
  }

  async createTransaction(method: string, orderId: string, amount: number): Promise<PakasirCreateResponse> {
    this.ensureGatewayConfigured();

    const normalizedMethod = String(method || "").trim().toLowerCase();
    const mappedMethod = PAYMENT_METHOD_MAP[normalizedMethod];
    if (!mappedMethod) {
      throw new BadRequestError("Metode pembayaran online tidak valid atau tidak didukung");
    }

    const pakasirUrl = `https://app.pakasir.com/api/transactioncreate/${encodeURIComponent(mappedMethod)}`;
    const pakasirPayload = {
      project: this.projectSlug,
      order_id: String(orderId),
      amount: Number(amount),
      api_key: this.apiKey,
    };

    let pakasirData: PakasirCreateResponse | null = null;
    try {
      const response = await fetch(pakasirUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(pakasirPayload),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (response.ok) {
        pakasirData = (await response.json()) as PakasirCreateResponse;
      } else {
        const errText = await response.text();
        logger.warn(`Pakasir API returned error status ${response.status}: ${errText}`);
      }
    } catch (err) {
      logger.error(`Gagal menghubungi API Pakasir: ${err instanceof Error ? err.message : String(err)}`);
    }

    if (!pakasirData || !pakasirData.payment) {
      throw new ServiceUnavailableError(
        "Layanan payment gateway sedang tidak dapat dihubungi. Silakan gunakan Transfer Manual BSI atau coba kembali nanti."
      );
    }

    return pakasirData;
  }

  async getTransactionDetail(orderId: string, amount: number): Promise<PakasirDetailResponse | null> {
    if (process.env["ONLINE_PAYMENT_ENABLED"] !== "true" || !this.projectSlug || !this.apiKey) {
      return null;
    }

    const query = new URLSearchParams({
      project: this.projectSlug,
      amount: String(amount),
      order_id: String(orderId),
      api_key: this.apiKey,
    });
    const detailUrl = `https://app.pakasir.com/api/transactiondetail?${query.toString()}`;

    try {
      const response = await fetch(detailUrl, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.ok) {
        return (await response.json()) as PakasirDetailResponse;
      }
    } catch (err) {
      logger.error(`Gagal memanggil detail transaksi Pakasir: ${err instanceof Error ? err.message : String(err)}`);
    }
    return null;
  }

  async simulatePayment(orderId: string, amount: number): Promise<void> {
    if (
      process.env["NODE_ENV"] !== "development" ||
      process.env["ENABLE_PAYMENT_SIMULATION"] !== "true" ||
      !this.projectSlug ||
      !this.apiKey
    ) {
      return;
    }

    try {
      await fetch("https://app.pakasir.com/api/paymentsimulation", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          project: this.projectSlug,
          order_id: String(orderId),
          amount,
          api_key: this.apiKey,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      logger.warn(`Simulasi Pakasir eksternal dilewati: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
