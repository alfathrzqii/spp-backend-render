import type { User } from "../../domain/entities/User.js";
import type { IUserRepository } from "../../domain/repositories/IUserRepository.js";
import type { IRefreshTokenRepository } from "../../domain/repositories/IRefreshTokenRepository.js";
import type { IPasswordHasher } from "../ports/IPasswordHasher.js";
import type { IAuditLogger } from "../ports/IAuditLogger.js";
import type {
  CreateSessionUseCase,
  IssuedSession,
  SessionMetadata,
} from "./CreateSessionUseCase.js";
import { validateNewPassword } from "../../domain/services/PasswordPolicy.js";
import { BadRequestError, UnauthorizedError } from "../../domain/errors/AppError.js";

export interface ChangePasswordInput {
  userId: number;
  currentPassword: string;
  newPassword: string;
  metadata?: SessionMetadata | undefined;
}

export interface ChangePasswordResult {
  user: User;
  session: IssuedSession;
}

export class ChangePasswordUseCase {
  constructor(
    private userRepository: IUserRepository,
    private passwordHasher: IPasswordHasher,
    private refreshTokenRepository: IRefreshTokenRepository,
    private createSessionUseCase: CreateSessionUseCase,
    private auditLogger?: IAuditLogger
  ) {}

  async execute(input: ChangePasswordInput): Promise<ChangePasswordResult> {
    const user = await this.userRepository.findById(input.userId);
    if (!user || !user.password) {
      throw new UnauthorizedError("Sesi pengguna tidak valid");
    }

    const isCurrentValid = await this.passwordHasher.compare(
      input.currentPassword,
      user.password
    );
    if (!isCurrentValid) {
      throw new BadRequestError("Kata sandi saat ini tidak sesuai");
    }

    validateNewPassword(input.newPassword);

    if (input.newPassword === input.currentPassword) {
      throw new BadRequestError(
        "Kata sandi baru tidak boleh sama dengan kata sandi saat ini"
      );
    }

    const newPasswordHash = await this.passwordHasher.hash(input.newPassword);

    // Perbarui password, matikan mustChangePassword, dan naikkan tokenVersion untuk mencabut sesi lain
    const updatedUser = await this.userRepository.update(user.id, {
      passwordHash: newPasswordHash,
      mustChangePassword: false,
      incrementTokenVersion: true,
    });

    await this.refreshTokenRepository.revokeAllForUser(user.id);

    // Terbitkan sesi baru untuk perangkat aktif agar pengguna tidak langsung ter-logout
    const session = await this.createSessionUseCase.execute(
      updatedUser,
      input.metadata
    );

    await this.auditLogger?.log({
      userId: user.id,
      action: "CHANGE_PASSWORD",
      description: `Pengguna ${user.name} (${user.role}) mengganti kata sandi secara mandiri`,
      ipAddress: input.metadata?.ipAddress ?? null,
    });

    return {
      user: updatedUser,
      session,
    };
  }
}
