import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Request, Response, NextFunction } from "express";
import { csrfProtection } from "./csrfProtection.js";
import { ForbiddenError } from "../../../domain/errors/AppError.js";

describe("csrfProtection", () => {
  const originalNodeEnv = process.env["NODE_ENV"];
  const originalClientOrigin = process.env["CLIENT_ORIGIN"];

  beforeEach(() => {
    process.env["NODE_ENV"] = "production";
    process.env["CLIENT_ORIGIN"] = "https://spp.aluswah.sch.id";
  });

  afterEach(() => {
    process.env["NODE_ENV"] = originalNodeEnv;
    if (originalClientOrigin === undefined) {
      delete process.env["CLIENT_ORIGIN"];
    } else {
      process.env["CLIENT_ORIGIN"] = originalClientOrigin;
    }
  });

  it("blocks authenticated form-urlencoded POST requests (simple CSRF)", () => {
    const req = {
      method: "POST",
      originalUrl: "/api/transactions",
      cookies: { token: "session-jwt" },
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: "https://spp.aluswah.sch.id",
      },
    } as unknown as Request;
    const next = vi.fn() as NextFunction;

    csrfProtection(req, {} as Response, next);

    expect(next).toHaveBeenCalledWith(expect.any(ForbiddenError));
  });

  it("blocks authenticated JSON POST from disallowed Origin", () => {
    const req = {
      method: "POST",
      originalUrl: "/api/users",
      cookies: { token: "session-jwt" },
      headers: {
        "content-type": "application/json",
        origin: "https://evil.example.com",
      },
    } as unknown as Request;
    const next = vi.fn() as NextFunction;

    csrfProtection(req, {} as Response, next);

    expect(next).toHaveBeenCalledWith(expect.any(ForbiddenError));
  });

  it("allows authenticated JSON POST from allowlisted Origin", () => {
    const req = {
      method: "POST",
      originalUrl: "/api/transactions",
      cookies: { token: "session-jwt" },
      headers: {
        "content-type": "application/json",
        origin: "https://spp.aluswah.sch.id",
      },
    } as unknown as Request;
    const next = vi.fn() as NextFunction;

    csrfProtection(req, {} as Response, next);

    expect(next).toHaveBeenCalledWith();
  });

  it("exempts DOKU webhook paths from CSRF checks", () => {
    const req = {
      method: "POST",
      originalUrl: "/api/payments/webhook/doku",
      cookies: { token: "unexpected-cookie" },
      headers: {
        "content-type": "application/json",
        origin: "https://api.doku.com",
      },
    } as unknown as Request;
    const next = vi.fn() as NextFunction;

    csrfProtection(req, {} as Response, next);

    expect(next).toHaveBeenCalledWith();
  });

  it("blocks cross-site POST /api/auth/refresh carrying only refresh_token cookie from disallowed Origin", () => {
    const req = {
      method: "POST",
      originalUrl: "/api/auth/refresh",
      cookies: { refresh_token: "opaque-refresh" },
      headers: {
        "content-type": "application/json",
        origin: "https://evil.example.com",
      },
    } as unknown as Request;
    const next = vi.fn() as NextFunction;

    csrfProtection(req, {} as Response, next);

    expect(next).toHaveBeenCalledWith(expect.any(ForbiddenError));
  });
});
