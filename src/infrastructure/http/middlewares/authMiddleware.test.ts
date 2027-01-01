import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Request, Response, NextFunction } from "express";
import { createAuthMiddlewares } from "./authMiddleware.js";
import type { ITokenService } from "../../../application/ports/ITokenService.js";
import type { IUserRepository } from "../../../domain/repositories/IUserRepository.js";
import { User } from "../../../domain/entities/User.js";
import { Role } from "../../../domain/enums/Role.js";

function createMockRes() {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    cookie: vi.fn().mockReturnThis(),
    clearCookie: vi.fn().mockReturnThis(),
  };
  return res as unknown as Response;
}

describe("createAuthMiddlewares", () => {
  let tokenService: ITokenService;
  let userRepository: IUserRepository;
  let next: NextFunction;

  beforeEach(() => {
    tokenService = {
      generateToken: vi.fn().mockReturnValue("new-token"),
      verifyToken: vi.fn(),
      generateOpaqueToken: vi.fn(),
      hashOpaqueToken: vi.fn(),
      generateFamilyId: vi.fn(),
    };
    userRepository = {
      findByEmail: vi.fn(),
      findByPhoneNumber: vi.fn(),
      findById: vi.fn(),
      findAll: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      incrementTokenVersion: vi.fn(),
      delete: vi.fn(),
      countStudentsByParentId: vi.fn(),
    };
    next = vi.fn();
  });

  it("rejects request with 401 when token cookie is missing", async () => {
    const { authMiddleware } = createAuthMiddlewares(tokenService, userRepository);
    const req = { cookies: {}, headers: {} } as unknown as Request;
    const res = createMockRes();

    await authMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("attaches req.user without sliding cookie on every request when tokenVersion and DB user match", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    vi.mocked(tokenService.verifyToken).mockReturnValue({
      id: 7,
      email: "admin@aluswah.sch.id",
      role: Role.UNIT_ADMIN,
      schoolUnitId: 3,
      tokenVersion: 2,
      iat: nowSec - 60,
      sessionStartedAt: nowSec - 600,
    });
    vi.mocked(userRepository.findById).mockResolvedValue(
      new User(7, "Admin SD", "admin@aluswah.sch.id", "0812", "hash", Role.UNIT_ADMIN, 3, null, 2, false)
    );

    const { authMiddleware } = createAuthMiddlewares(tokenService, userRepository);
    const req = { cookies: { token: "valid-token" }, headers: {} } as unknown as Request;
    const res = createMockRes();

    await authMiddleware(req, res, next);

    expect(req.user).toEqual({
      id: 7,
      email: "admin@aluswah.sch.id",
      role: Role.UNIT_ADMIN,
      schoolUnitId: 3,
      className: null,
    });
    expect(res.cookie).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledOnce();
  });

  it("rejects when tokenVersion in JWT is stale compared to DB (persistent revocation)", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    vi.mocked(tokenService.verifyToken).mockReturnValue({
      id: 7,
      email: "admin@aluswah.sch.id",
      role: Role.UNIT_ADMIN,
      schoolUnitId: 3,
      tokenVersion: 1,
      iat: nowSec - 10,
      sessionStartedAt: nowSec - 10,
    });
    vi.mocked(userRepository.findById).mockResolvedValue(
      new User(7, "Admin SD", "admin@aluswah.sch.id", "0812", "hash", Role.UNIT_ADMIN, 3, null, 2, false)
    );

    const { authMiddleware } = createAuthMiddlewares(tokenService, userRepository);
    const req = { cookies: { token: "revoked-version-token" }, headers: {} } as unknown as Request;
    const res = createMockRes();

    await authMiddleware(req, res, next);

    expect(res.clearCookie).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects session exceeding 12-hour absolute timeout", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    vi.mocked(tokenService.verifyToken).mockReturnValue({
      id: 7,
      email: "admin@aluswah.sch.id",
      role: Role.SUPER_ADMIN,
      schoolUnitId: null,
      tokenVersion: 0,
      iat: nowSec - 60,
      sessionStartedAt: nowSec - 13 * 3600,
    });

    const { authMiddleware } = createAuthMiddlewares(tokenService, userRepository);
    const req = { cookies: { token: "old-session-token" }, headers: {} } as unknown as Request;
    const res = createMockRes();

    await authMiddleware(req, res, next);

    expect(res.clearCookie).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(userRepository.findById).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects when user role or unit changed in database", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    vi.mocked(tokenService.verifyToken).mockReturnValue({
      id: 7,
      email: "admin@aluswah.sch.id",
      role: Role.UNIT_ADMIN,
      schoolUnitId: 3,
      tokenVersion: 0,
      iat: nowSec - 10,
      sessionStartedAt: nowSec - 10,
    });
    vi.mocked(userRepository.findById).mockResolvedValue(
      new User(7, "Admin KB", "admin@aluswah.sch.id", "0812", "hash", Role.UNIT_ADMIN, 1, null, 0, false)
    );

    const { authMiddleware } = createAuthMiddlewares(tokenService, userRepository);
    const req = { cookies: { token: "stale-unit-token" }, headers: {} } as unknown as Request;
    const res = createMockRes();

    await authMiddleware(req, res, next);

    expect(res.clearCookie).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("optionalAuthMiddleware continues as guest when token is invalid", async () => {
    vi.mocked(tokenService.verifyToken).mockImplementation(() => {
      throw new Error("jwt expired");
    });

    const { optionalAuthMiddleware } = createAuthMiddlewares(tokenService, userRepository);
    const req = { cookies: { token: "bad-token" }, headers: {} } as unknown as Request;
    const res = createMockRes();

    await optionalAuthMiddleware(req, res, next);

    expect(req.user).toBeUndefined();
    expect(next).toHaveBeenCalledOnce();
  });
});
