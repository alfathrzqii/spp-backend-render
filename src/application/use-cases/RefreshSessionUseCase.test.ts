import { describe, it, expect, vi, beforeEach } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import { RefreshSessionUseCase } from "./RefreshSessionUseCase.js";
import type { IUserRepository } from "../../domain/repositories/IUserRepository.js";
import type { IRefreshTokenRepository } from "../../domain/repositories/IRefreshTokenRepository.js";
import type { ITokenService } from "../ports/ITokenService.js";
import type { IAuditLogger } from "../ports/IAuditLogger.js";
import { User } from "../../domain/entities/User.js";
import { Role } from "../../domain/enums/Role.js";
import { UnauthorizedError } from "../../domain/errors/AppError.js";

describe("RefreshSessionUseCase", () => {
  const userRepo = mockDeep<IUserRepository>();
  const refreshRepo = mockDeep<IRefreshTokenRepository>();
  const tokenService = mockDeep<ITokenService>();
  const auditLogger = mockDeep<IAuditLogger>();

  beforeEach(() => {
    vi.clearAllMocks();
    tokenService.hashOpaqueToken.mockReturnValue("hash_old");
    tokenService.generateOpaqueToken.mockReturnValue({
      rawToken: "raw_new",
      tokenHash: "hash_new",
    });
    tokenService.generateToken.mockReturnValue("jwt_new");
  });

  it("rotates refresh token preserving original familyId and 12h expiresAt", async () => {
    const expiresAt = new Date(Date.now() + 6 * 3600 * 1000);
    refreshRepo.findByTokenHash.mockResolvedValue({
      id: 10,
      tokenHash: "hash_old",
      familyId: "fam-1",
      userId: 5,
      expiresAt,
      revokedAt: null,
      createdAt: new Date(Date.now() - 6 * 3600 * 1000),
      ipAddress: "127.0.0.1",
      userAgent: "Mozilla",
    });
    userRepo.findById.mockResolvedValue(
      new User(5, "Admin SD", "sd@aluswah.id", "0812", "h", Role.UNIT_ADMIN, 3, null, 4, false)
    );

    const useCase = new RefreshSessionUseCase(userRepo, refreshRepo, tokenService, auditLogger);
    const result = await useCase.execute("raw_old", { ipAddress: "127.0.0.1", userAgent: "Chrome" });

    expect(refreshRepo.revokeById).toHaveBeenCalledWith(10);
    expect(refreshRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tokenHash: "hash_new",
        familyId: "fam-1",
        userId: 5,
        expiresAt,
      })
    );
    expect(tokenService.generateToken).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 5,
        tokenVersion: 4,
      })
    );
    expect(result.accessToken).toBe("jwt_new");
    expect(result.refreshToken).toBe("raw_new");
    expect(result.refreshExpiresAt).toBe(expiresAt);
  });

  it("detects refresh token reuse, revokes entire family, bumps tokenVersion, and logs audit alert", async () => {
    refreshRepo.findByTokenHash.mockResolvedValue({
      id: 10,
      tokenHash: "hash_old",
      familyId: "fam-compromised",
      userId: 5,
      expiresAt: new Date(Date.now() + 3600 * 1000),
      revokedAt: new Date(Date.now() - 5000),
      createdAt: new Date(Date.now() - 10000),
      ipAddress: "127.0.0.1",
      userAgent: "Mozilla",
    });

    const useCase = new RefreshSessionUseCase(userRepo, refreshRepo, tokenService, auditLogger);
    await expect(useCase.execute("raw_old", { ipAddress: "10.0.0.99" })).rejects.toThrow(
      UnauthorizedError
    );

    expect(refreshRepo.revokeFamily).toHaveBeenCalledWith("fam-compromised");
    expect(userRepo.incrementTokenVersion).toHaveBeenCalledWith(5);
    expect(auditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 5,
        action: "REFRESH_TOKEN_REUSE",
      })
    );
  });

  it("rejects and revokes expired refresh token", async () => {
    refreshRepo.findByTokenHash.mockResolvedValue({
      id: 11,
      tokenHash: "hash_old",
      familyId: "fam-exp",
      userId: 5,
      expiresAt: new Date(Date.now() - 1000),
      revokedAt: null,
      createdAt: new Date(Date.now() - 13 * 3600 * 1000),
      ipAddress: null,
      userAgent: null,
    });

    const useCase = new RefreshSessionUseCase(userRepo, refreshRepo, tokenService, auditLogger);
    await expect(useCase.execute("raw_old")).rejects.toThrow(UnauthorizedError);
    expect(refreshRepo.revokeById).toHaveBeenCalledWith(11);
    expect(refreshRepo.create).not.toHaveBeenCalled();
  });
});
