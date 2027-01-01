import { logger } from "./WinstonLogger.js";

export interface CriticalAlertPayload {
  title: string;
  message: string;
  requestId?: string | undefined;
  method?: string | undefined;
  path?: string | undefined;
  statusCode?: number | undefined;
}

const DEFAULT_COOLDOWN_MS = 5 * 60 * 1000; // 5 menit per fingerprint agar tidak spam
const MAX_TRACKED_ALERTS = 500;

export class AlertNotifier {
  private readonly lastSentByKey = new Map<string, number>();

  constructor(
    private readonly cooldownMs: number = DEFAULT_COOLDOWN_MS,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  async notify(payload: CriticalAlertPayload): Promise<boolean> {
    const webhookUrl = process.env["ALERT_WEBHOOK_URL"]?.trim();
    if (!webhookUrl) {
      return false;
    }

    const fingerprint = `${payload.title}:${payload.method ?? ""}:${payload.path ?? ""}:${payload.message.slice(0, 80)}`;
    const now = Date.now();
    const lastSent = this.lastSentByKey.get(fingerprint);
    if (lastSent !== undefined && now - lastSent < this.cooldownMs) {
      return false;
    }

    if (this.lastSentByKey.size >= MAX_TRACKED_ALERTS) {
      const oldest = this.lastSentByKey.keys().next().value;
      if (oldest !== undefined) {
        this.lastSentByKey.delete(oldest);
      }
    }
    this.lastSentByKey.set(fingerprint, now);

    const summary = [
      `🚨 **[SIKUAT Backend] ${payload.title}**`,
      payload.method && payload.path ? `Route: \`${payload.method} ${payload.path}\`` : null,
      payload.statusCode ? `Status: \`${payload.statusCode}\`` : null,
      payload.requestId ? `Request ID: \`${payload.requestId}\`` : null,
      `Error: ${payload.message.slice(0, 300)}`,
    ]
      .filter(Boolean)
      .join("\n");

    try {
      const res = await this.fetchImpl(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: summary, // Discord compatible
          text: summary, // Slack / generic webhook compatible
        }),
        signal: AbortSignal.timeout(3000),
      });
      return res.ok;
    } catch (err) {
      logger.warn(
        `[AlertNotifier] Gagal mengirim notifikasi webhook: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
      return false;
    }
  }
}

export const alertNotifier = new AlertNotifier();

export function notifyCriticalError(payload: CriticalAlertPayload): void {
  if (process.env["NODE_ENV"] === "test" || process.env["VITEST"] === "true") {
    return;
  }
  void alertNotifier.notify(payload);
}
