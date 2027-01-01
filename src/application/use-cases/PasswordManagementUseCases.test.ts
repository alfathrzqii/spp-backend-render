import { describe, it, expect, vi, beforeEach } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import { ChangePasswordUseCase } from "./ChangePasswordUseCase.js";
import { AdminResetPasswordUseCase } from "./AdminResetPasswordUseCase.js";
import type { CreateSessionUseCase } from "./CreateSessionUseCase.js";
import type { IUserRepository } from "../../domain/repositories/IUserRepository.js";
import type { IRefreshTokenRepository } from "../../domain/repositories/IRefreshTokenRepository.js";
import type { IPasswordHasher } from "../ports/IPasswordHasher.js";
import type { IAuditLogger } from "../ports/IAuditLogger.js";
import { TemporaryPasswordGenerator } from "../../infrastructure/services/TemporaryPasswordGenerator.js";
import { User } from "../../domain/entities/User.js";
import { Role } from "../../domain/enums/Role.js";
import { BadRequestError, NotFoundError } from "../../domain/errors/AppError.js";

describe("Password Management Use Cases", () => {
  const userRepo = mockDeep<IUserRepository>();
  const refreshRepo = mockDeep<IRefreshTokenRepository>();
  const passwordHasher = mockDeep<IPasswordHasher>();
  const createSessionUseCase = mockDeep<CreateSessionUseCase>();
  const auditLogger = mockDeep<IAuditLogger>();
  const passwordGenerator = new TemporaryPasswordGenerator();

  beforeEach(() => {
    vi.clearAllMocks();
    passwordHasher.hash.mockResolvedValue("new_hashed_pwd");
    createSessionUseCase.execute.mockResolvedValue({
      accessToken: "fresh_jwt",
      refreshToken: "fresh_refresh",
      refreshExpiresAt: new Date(Date.now() + 12 * 3600 * 1000),
    });
  });

  describe("ChangePasswordUseCase", () => {
    it("verifies current password, enforces policy, bumps tokenVersion, clears mustChangePassword, and issues fresh session", async () => {
      const existing = new User(
        5,
        "Admin SD",
        "sd@aluswah.id",
        "0812",
        "old_hash",
        Role.UNIT_ADMIN,
        3,
        null,
        2,
        true
      );
      const updated = new User(
        5,
        "Admin SD",
        "sd@aluswah.id",
        "0812",
        "new_hashed_pwd",
        Role.UNIT_ADMIN,
        3,
        null,
        3,
        false
      );
      userRepo.findById.mockResolvedValue(existing);
      passwordHasher.compare.mockResolvedValue(true);
      userRepo.update.mockResolvedValue(updated);

      const useCase = new ChangePasswordUseCase(
        userRepo,
        passwordHasher,
        refreshRepo,
        createSessionUseCase,
        auditLogger
      );

      const res = await useCase.execute({
        userId: 5,
        currentPassword: "OldPassword1",
        newPassword: "NewPassword9",
        metadata: { ipAddress: "127.0.0.1" },
      });

      expect(userRepo.update).toHaveBeenCalledWith(5, {
        passwordHash: "new_hashed_pwd",
        mustChangePassword: false,
        incrementTokenVersion: true,
      });
      expect(refreshRepo.revokeAllForUser).toHaveBeenCalledWith(5);
      expect(createSessionUseCase.execute).toHaveBeenCalledWith(updated, {
        ipAddress: "127.0.0.1",
      });
      expect(auditLogger.log).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 5, action: "CHANGE_PASSWORD" })
      );
      expect(res.user.mustChangePassword).toBe(false);
      expect(res.session.accessToken).toBe("fresh_jwt");
    });

    it("rejects wrong current password with BadRequestError", async () => {
      userRepo.findById.mockResolvedValue(
        new User(5, "Admin SD", "sd@aluswah.id", "0812", "old_hash", Role.UNIT_ADMIN, 3)
      );
      passwordHasher.compare.mockResolvedValue(false);

      const useCase = new ChangePasswordUseCase(
        userRepo,
        passwordHasher,
        refreshRepo,
        createSessionUseCase
      );

      await expect(
        useCase.execute({
          userId: 5,
          currentPassword: "WrongPassword",
          newPassword: "NewPassword9",
        })
      ).rejects.toThrow(BadRequestError);
      expect(userRepo.update).not.toHaveBeenCalled();
    });

    it("rejects weak password or identical new password", async () => {
      userRepo.findById.mockResolvedValue(
        new User(5, "Admin SD", "sd@aluswah.id", "0812", "old_hash", Role.UNIT_ADMIN, 3)
      );
      passwordHasher.compare.mockResolvedValue(true);

      const useCase = new ChangePasswordUseCase(
        userRepo,
        passwordHasher,
        refreshRepo,
        createSessionUseCase
      );

      await expect(
        useCase.execute({
          userId: 5,
          currentPassword: "OldPassword1",
          newPassword: "onlyletters",
        })
      ).rejects.toThrow(BadRequestError);

      await expect(
        useCase.execute({
          userId: 5,
          currentPassword: "SamePassword1",
          newPassword: "SamePassword1",
        })
      ).rejects.toThrow(BadRequestError);
    });
  });

  describe("AdminResetPasswordUseCase", () => {
    it("generates strong unambiguous temporary password, sets mustChangePassword, revokes sessions, and logs audit without plaintext password", async () => {
      const target = new User(8, "Wali 1A", "wali@aluswah.id", "0813", "old", Role.WALI_KELAS, 3, "1A", 1, false);
      const updated = new User(8, "Wali 1A", "wali@aluswah.id", "0813", "new_hashed_pwd", Role.WALI_KELAS, 3, "1A", 2, true);
      userRepo.findById.mockResolvedValue(target);
      userRepo.update.mockResolvedValue(updated);

      const useCase = new AdminResetPasswordUseCase(
        userRepo,
        passwordHasher,
        refreshRepo,
        passwordGenerator,
        auditLogger
      );

      const result = await useCase.execute({
        targetUserId: 8,
        adminUserId: 1,
        ipAddress: "127.0.0.1",
      });

      expect(result.temporaryPassword).toHaveLength(10);
      expect(/[A-Z]/.test(result.temporaryPassword)).toBe(true);
      expect(/[a-z]/.test(result.temporaryPassword)).toBe(true);
      expect(/[0-9]/.test(result.temporaryPassword)).toBe(true);
      expect(userRepo.update).toHaveBeenCalledWith(8, {
        passwordHash: "new_hashed_pwd",
        mustChangePassword: true,
        incrementTokenVersion: true,
      });
      expect(refreshRepo.revokeAllForUser).toHaveBeenCalledWith(8);
      expect(auditLogger.log).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 1,
          action: "RESET_PASSWORD",
        })
      );
      const loggedDescription = auditLogger.log.mock.calls[0]?.[0]?.description ?? "";
      expect(loggedDescription).not.toContain(result.temporaryPassword);
    });

    it("prevents admin self-reset and rejects missing user", async () => {
      const useCase = new AdminResetPasswordUseCase(
        userRepo,
        passwordHasher,
        refreshRepo,
        passwordGenerator
      );

      await expect(
        useCase.execute({ targetUserId: 1, adminUserId: 1 })
      ).rejects.toThrow(BadRequestError);

      userRepo.findById.mockResolvedValue(null);
      await expect(
        useCase.execute({ targetUserId: 999, adminUserId: 1 })
      ).rejects.toThrow(NotFoundError);
    });
  });
});
