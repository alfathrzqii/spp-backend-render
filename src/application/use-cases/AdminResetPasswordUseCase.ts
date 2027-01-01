import type { User } from "../../domain/entities/User.js";
import type { IUserRepository } from "../../domain/repositories/IUserRepository.js";
import type { IRefreshTokenRepository } from "../../domain/repositories/IRefreshTokenRepository.js";
import type { IPasswordHasher } from "../ports/IPasswordHasher.js";
import type { IPasswordGenerator } from "../ports/IPasswordGenerator.js";
import type { IAuditLogger } from "../ports/IAuditLogger.js";
import { validateNewPassword } from "../../domain/services/PasswordPolicy.js";
import { BadRequestError, NotFoundError } from "../../domain/errors/AppError.js";

export interface AdminResetPasswordInput {
  targetUserId: number;
  adminUserId: number;
  customPassword?: string | undefined;
  ipAddress?: string | null | undefined;
}

export interface AdminResetPasswordResult {
  user: User;
  temporaryPassword: string;
}

export class AdminResetPasswordUseCase {
  constructor(
    private userRepository: IUserRepository,
    private passwordHasher: IPasswordHasher,
    private refreshTokenRepository: IRefreshTokenRepository,
    private passwordGenerator: IPasswordGenerator,
    private auditLogger?: IAuditLogger
  ) {}

  async execute(input: AdminResetPasswordInput): Promise<AdminResetPasswordResult> {
    if (input.targetUserId === input.adminUserId) {
      throw new BadRequestError(
        "Gunakan fitur Ganti Kata Sandi untuk mengubah kata sandi akun Anda sendiri"
      );
    }

    const target = await this.userRepository.findById(input.targetUserId);
    if (!target) {
      throw new NotFoundError("User tidak ditemukan");
    }

    const trimmedCustom = input.customPassword?.trim();
    const temporaryPassword = trimmedCustom
      ? trimmedCustom
      : this.passwordGenerator.generateTemporaryPassword();

    validateNewPassword(temporaryPassword);

    const passwordHash = await this.passwordHasher.hash(temporaryPassword);

    const updatedUser = await this.userRepository.update(target.id, {
      passwordHash,
      mustChangePassword: true,
      incrementTokenVersion: true,
    });

    await this.refreshTokenRepository.revokeAllForUser(target.id);

    await this.auditLogger?.log({
      userId: input.adminUserId,
      action: "RESET_PASSWORD",
      description: `Mereset kata sandi pengguna ${target.name} (ID: ${target.id}, Role: ${target.role}) dengan status wajib ganti sandi`,
      ipAddress: input.ipAddress ?? null,
    });

    return {
      user: updatedUser,
      temporaryPassword,
    };
  }
}
