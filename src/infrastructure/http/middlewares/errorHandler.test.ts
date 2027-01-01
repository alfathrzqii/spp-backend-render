import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { errorHandler } from "./errorHandler.js";
import { BadRequestError, ConflictError } from "../../../domain/errors/AppError.js";

function createMockRes() {
  const res: any = {
    statusCode: 200,
    body: undefined,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe("errorHandler middleware", () => {
  const originalNodeEnv = process.env["NODE_ENV"];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env["NODE_ENV"] = originalNodeEnv;
  });

  it("should map domain errors to their HTTP status codes", () => {
    const res1 = createMockRes();
    errorHandler(new BadRequestError("Input salah"), {} as any, res1, vi.fn());
    expect(res1.statusCode).toBe(400);
    expect(res1.body).toEqual({ success: false, message: "Input salah" });

    const res2 = createMockRes();
    errorHandler(new ConflictError("Konflik data"), {} as any, res2, vi.fn());
    expect(res2.statusCode).toBe(409);
    expect(res2.body).toEqual({ success: false, message: "Konflik data" });
  });

  it("should map Prisma P2002, P2003, P2025, and validation errors without leaking SQL details", () => {
    const cases = [
      { err: { name: "PrismaClientKnownRequestError", code: "P2002", message: "Unique constraint on users_email" }, status: 409 },
      { err: { name: "PrismaClientKnownRequestError", code: "P2003", message: "FK violation transactions_invoice_id_fkey" }, status: 409 },
      { err: { name: "PrismaClientKnownRequestError", code: "P2025", message: "Record to update not found" }, status: 404 },
      { err: { name: "PrismaClientValidationError", message: "Invalid prisma.invoice.findMany() invocation" }, status: 400 },
    ];

    for (const c of cases) {
      const res = createMockRes();
      errorHandler(c.err, {} as any, res, vi.fn());
      expect(res.statusCode).toBe(c.status);
      expect(res.body.success).toBe(false);
      expect(res.body.message).not.toContain("prisma");
      expect(res.body.message).not.toContain("fkey");
    }
  });

  it("should redact raw internal 500 error messages in production and include requestId", () => {
    process.env["NODE_ENV"] = "production";
    const res = createMockRes();
    errorHandler(
      new Error("relation \"secret_table\" does not exist"),
      { requestId: "req-trace-12345678", method: "GET", originalUrl: "/api/test" } as any,
      res,
      vi.fn()
    );

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({
      success: false,
      message: "Terjadi kesalahan internal pada server",
      requestId: "req-trace-12345678",
    });
  });
});
