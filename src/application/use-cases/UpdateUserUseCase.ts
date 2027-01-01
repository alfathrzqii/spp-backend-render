import type { IUserRepository, UpdateUserData } from "../../domain/repositories/IUserRepository.js";
import type { IRefreshTokenRepository } from "../../domain/repositories/IRefreshTokenRepository.js";
import type { IPasswordHasher } from "../ports/IPasswordHasher.js";
import type { User } from "../../domain/entities/User.js";
import type { Role } from "../../domain/enums/Role.js";
import { BadRequestError, NotFoundError } from "../../domain/errors/AppError.js";

export interface UpdateUserInput {
  name?: string | undefined;
  email?: string | null | undefined;
  phoneNumber?: string | undefined;
  password?: string | undefined;
  role?: Role | undefined;
  schoolUnitId?: number | null | undefined;
  className?: string | null | undefined;
}

export class UpdateUserUseCase {
  constructor(
    private userRepository: IUserRepository,
    private passwordHasher: IPasswordHasher,
    private refreshTokenRepository?: IRefreshTokenRepository
  ) {}

  async execute(id: number, input: UpdateUserInput): Promise<User> {
    const existing = await this.userRepository.findById(id);
    if (!existing) {
      throw new NotFoundError("User tidak ditemukan");
    }

    if (input.phoneNumber && input.phoneNumber !== existing.phoneNumber) {
      const dup = await this.userRepository.findByPhoneNumber(input.phoneNumber);
      if (dup && dup.id !== id) {
        throw new BadRequestError("Nomor HP sudah digunakan oleh akun lain");
      }
    }

    const updatePayload: UpdateUserData = {
      name: input.name ?? existing.name,
      email: input.email !== undefined ? input.email : existing.email,
      phoneNumber: input.phoneNumber ?? (existing.phoneNumber ?? undefined),
      role: input.role ?? existing.role,
      schoolUnitId: input.schoolUnitId !== undefined ? input.schoolUnitId : existing.schoolUnitId,
      className: (input.role ?? existing.role) === "WALI_KELAS"
        ? (input.className !== undefined ? input.className : existing.className)
        : null,
    };

    const hasPasswordChange = Boolean(input.password && input.password.trim().length > 0);
    const hasPrivilegeChange =
      (input.role !== undefined && input.role !== existing.role) ||
      (input.schoolUnitId !== undefined && input.schoolUnitId !== existing.schoolUnitId);

    if (hasPasswordChange && input.password) {
      updatePayload.passwordHash = await this.passwordHasher.hash(input.password);
    }

    if (hasPasswordChange || hasPrivilegeChange) {
      updatePayload.incrementTokenVersion = true;
    }

    const updated = await this.userRepository.update(id, updatePayload);

    if (hasPasswordChange || hasPrivilegeChange) {
      await this.refreshTokenRepository?.revokeAllForUser(id);
    }

    return updated;
  }
}
