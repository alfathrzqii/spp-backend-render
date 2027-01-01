import { describe, it, expect, vi } from "vitest";
import type { Request, Response, NextFunction } from "express";
import { roleMiddleware } from "./roleMiddleware.js";
import { Role } from "../../../domain/enums/Role.js";

function createMockRes() {
  const res: any = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res as Response;
}

describe("roleMiddleware", () => {
  it("returns 401 when req.user is missing", () => {
    const middleware = roleMiddleware([Role.SUPER_ADMIN]);
    const req = {} as Request;
    const res = createMockRes();
    const next = vi.fn() as NextFunction;

    middleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("returns 403 when user role is not in allowedRoles", () => {
    const middleware = roleMiddleware([Role.SUPER_ADMIN]);
    const req = {
      user: { id: 2, email: "u@test.com", role: Role.UNIT_ADMIN, schoolUnitId: 3 },
    } as Request;
    const res = createMockRes();
    const next = vi.fn() as NextFunction;

    middleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it("blocks cross-unit query-vs-body bypass for UNIT_ADMIN", () => {
    const middleware = roleMiddleware([Role.SUPER_ADMIN, Role.UNIT_ADMIN]);
    const req = {
      user: { id: 2, email: "sd@test.com", role: Role.UNIT_ADMIN, schoolUnitId: 3 },
      params: {},
      query: { schoolUnitId: "3" }, // spoofed matching query
      body: { schoolUnitId: 1 }, // cross-unit body payload
    } as unknown as Request;
    const res = createMockRes();
    const next = vi.fn() as NextFunction;

    middleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it("fails closed when UNIT_ADMIN has null schoolUnitId", () => {
    const middleware = roleMiddleware([Role.UNIT_ADMIN]);
    const req = {
      user: { id: 2, email: "broken@test.com", role: Role.UNIT_ADMIN, schoolUnitId: null },
      params: {},
      query: {},
      body: {},
    } as unknown as Request;
    const res = createMockRes();
    const next = vi.fn() as NextFunction;

    middleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it("calls next() when UNIT_ADMIN matches all provided unit sources", () => {
    const middleware = roleMiddleware([Role.SUPER_ADMIN, Role.UNIT_ADMIN]);
    const req = {
      user: { id: 2, email: "sd@test.com", role: Role.UNIT_ADMIN, schoolUnitId: 3 },
      params: {},
      query: { schoolUnitId: "3" },
      body: { schoolUnitId: 3 },
    } as unknown as Request;
    const res = createMockRes();
    const next = vi.fn() as NextFunction;

    middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });
});
