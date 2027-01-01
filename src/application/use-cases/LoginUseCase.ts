import type { IUserRepository } from "../../domain/repositories/IUserRepository.js";
import type { User } from "../../domain/entities/User.js";
import type { IPasswordHasher } from "../ports/IPasswordHasher.js";
import type { IAuditLogger } from "../ports/IAuditLogger.js";
import { UnauthorizedError } from "../../domain/errors/AppError.js";

// Valid 60-character bcrypt hash used for constant-time comparison when user does not exist,
// mitigating timing-based account enumeration.
const DUMMY_BCRYPT_HASH =
  "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

export interface LoginContext {
  ipAddress?: string | null | undefined;
}

export class LoginUseCase {
  constructor(
    private userRepository: IUserRepository,
    private passwordHasher: IPasswordHasher,
    private auditLogger?: IAuditLogger
  ) {}

  async execute(
    identifier: string,
    password: string,
    context?: LoginContext
  ): Promise<User> {
    let user: User | null = null;

    const cleanIdentifier = identifier.trim();
    if (cleanIdentifier.includes("@")) {
      user = await this.userRepository.findByEmail(cleanIdentifier.toLowerCase());
    } else {
      // Asumsi jika bukan email, maka nomor HP (murni angka)
      user = await this.userRepository.findByPhoneNumber(cleanIdentifier);
    }

    if (!user || !user.password) {
      // Jalankan perbandingan dummy agar waktu respons konstan terhadap akun tidak terdaftar
      await this.passwordHasher.compare(password, DUMMY_BCRYPT_HASH);
      throw new UnauthorizedError("Email/Nomor HP atau password salah");
    }

    const isPasswordValid = await this.passwordHasher.compare(
      password,
      user.password
    );

    if (!isPasswordValid) {
      await this.auditLogger?.log({
        userId: user.id,
        action: "LOGIN_FAILED",
        description: `Percobaan login gagal (password salah) untuk ${user.name} (${user.role})`,
        ipAddress: context?.ipAddress ?? null,
      });
      throw new UnauthorizedError("Email/Nomor HP atau password salah");
    }

    await this.auditLogger?.log({
      userId: user.id,
      action: "LOGIN_SUCCESS",
      description: `Login berhasil: ${user.name} (${user.role})`,
      ipAddress: context?.ipAddress ?? null,
    });

    return user;
  }
}
