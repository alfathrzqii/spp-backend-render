import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Request, Response } from "express";
import { requestContextMiddleware, resolveRequestId } from "./requestContext.js";
import { getRequestId } from "../../services/RequestContext.js";
import { redactSensitiveData } from "../../services/WinstonLogger.js";
import { AlertNotifier } from "../../services/AlertNotifier.js";

describe("Observability utilities & middleware", () => {
  const originalWebhook = process.env["ALERT_WEBHOOK_URL"];

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env["ALERT_WEBHOOK_URL"];
  });

  afterEach(() => {
    if (originalWebhook === undefined) {
      delete process.env["ALERT_WEBHOOK_URL"];
    } else {
      process.env["ALERT_WEBHOOK_URL"] = originalWebhook;
    }
  });

  it("resolveRequestId preserves valid proxy X-Request-Id and rejects unsafe/malformed values", () => {
    expect(resolveRequestId("nginx-req-12345678")).toBe("nginx-req-12345678");

    const sanitized = resolveRequestId("bad\r\nheader-injection");
    expect(sanitized).not.toContain("\r");
    expect(sanitized.length).toBeGreaterThanOrEqual(32);

    const shortReplaced = resolveRequestId("abc");
    expect(shortReplaced).not.toBe("abc");
  });

  it("requestContextMiddleware sets req.requestId, X-Request-Id header, and AsyncLocalStorage context", () => {
    const req = { headers: { "x-request-id": "trace-abc-98765432" } } as unknown as Request;
    const setHeader = vi.fn();
    const res = { setHeader } as unknown as Response;

    let observedInContext: string | undefined;
    requestContextMiddleware(req, res, () => {
      observedInContext = getRequestId();
    });

    expect(req.requestId).toBe("trace-abc-98765432");
    expect(setHeader).toHaveBeenCalledWith("X-Request-Id", "trace-abc-98765432");
    expect(observedInContext).toBe("trace-abc-98765432");
  });

  it("redactSensitiveData recursively redacts passwords, tokens, secrets, cookies, and auth headers", () => {
    const redacted = redactSensitiveData({
      user: "admin",
      password: "plain-password",
      nested: {
        refreshToken: "secret-refresh",
        authorization: "Bearer xyz",
        safeField: "ok",
      },
    }) as Record<string, any>;

    expect(redacted.user).toBe("admin");
    expect(redacted.password).toBe("[REDACTED]");
    expect(redacted.nested.refreshToken).toBe("[REDACTED]");
    expect(redacted.nested.authorization).toBe("[REDACTED]");
    expect(redacted.nested.safeField).toBe("ok");
  });

  it("AlertNotifier is a no-op without ALERT_WEBHOOK_URL and deduplicates repeated alerts within cooldown", async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true });
    const notifier = new AlertNotifier(60_000, mockFetch as unknown as typeof fetch);

    // No webhook configured -> no fetch call
    expect(await notifier.notify({ title: "Error 500", message: "Boom" })).toBe(false);
    expect(mockFetch).not.toHaveBeenCalled();

    // Configure webhook -> first sends, duplicate within cooldown is throttled
    process.env["ALERT_WEBHOOK_URL"] = "https://hooks.example.test/alert";
    expect(
      await notifier.notify({
        title: "Error 500",
        message: "DB timeout",
        method: "GET",
        path: "/api/invoices",
        requestId: "req-1",
      })
    ).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    expect(
      await notifier.notify({
        title: "Error 500",
        message: "DB timeout",
        method: "GET",
        path: "/api/invoices",
        requestId: "req-2",
      })
    ).toBe(false);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
