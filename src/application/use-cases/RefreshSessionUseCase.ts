import type { User } from "../../domain/entities/User.js";
import type { IUserRepository } from "../../domain/repositories/IUserRepository.js";
import type { IRefreshTokenRepository } from "../../domain/repositories/IRefreshTokenRepository.js";
import type { ITokenService } from "../ports/ITokenService.js";
import type { IAuditLogger } from "../ports/IAuditLogger.js";
import { UnauthorizedError } from "../../domain/errors/AppError.js";
import { MAX_SESSION_DURATION_MS, type SessionMetadata } from "./CreateSessionUseCase.js";

export interface RefreshedSession {
  user: User;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

export class RefreshSessionUseCase {
  constructor(
    private userRepository: IUserRepository,
    private refreshTokenRepository: IRefreshTokenRepository,
    private tokenService: ITokenService,
    private auditLogger?: IAuditLogger
  ) {}

  async execute(rawRefreshToken: string | undefined | null, metadata?: SessionMetadata): Promise<RefreshedSession> {
    if (!rawRefreshToken || typeof rawRefreshToken !== "string") {
      throw new UnauthorizedError("Sesi refresh tidak tersedia. Silakan login kembali.");
    }

    const tokenHash = this.tokenService.hashOpaqueToken(rawRefreshToken);
    const existing = await this.refreshTokenRepository.findByTokenHash(tokenHash);

    if (!existing) {
      throw new UnauthorizedError("Sesi refresh tidak valid. Silakan login kembali.");
    }

    // Deteksi reuse: jika token yang sudah di-revoke dicoba dipakai ulang, cabut seluruh family & sesi user!
    if (existing.revokedAt !== null) {
      await this.refreshTokenRepository.revokeFamily(existing.familyId);
      await this.userRepository.incrementTokenVersion(existing.userId);
      await this.auditLogger?.log({
        userId: existing.userId,
        action: "REFRESH_TOKEN_REUSE",
        description: `Terdeteksi penggunaan ulang refresh token (family ${existing.familyId}). Seluruh sesi dicabut.`,
        ipAddress: metadata?.ipAddress ?? null,
      });
      throw new UnauthorizedError("Aktivitas sesi tidak wajar terdeteksi. Silakan login kembali.");
    }

    const now = new Date();
    if (existing.expiresAt.getTime() <= now.getTime()) {
      await this.refreshTokenRepository.revokeById(existing.id);
      throw new UnauthorizedError("Sesi login telah berakhir (batas 12 jam). Silakan login kembali.");
    }

    const user = await this.userRepository.findById(existing.userId);
    if (!user) {
      await this.refreshTokenRepository.revokeFamily(existing.familyId);
      throw new UnauthorizedError("Akun pengguna tidak aktif. Silakan login kembali.");
    }

    // Rotasi token: revoke token lama dan terbitkan token baru dalam familyId & batas expiresAt yang sama
    await this.refreshTokenRepository.revokeById(existing.id);

    const { rawToken: nextRefreshToken, tokenHash: nextTokenHash } =
      this.tokenService.generateOpaqueToken();

    await this.refreshTokenRepository.create({
      tokenHash: nextTokenHash,
      familyId: existing.familyId,
      userId: user.id,
      expiresAt: existing.expiresAt,
      ipAddress: metadata?.ipAddress ?? null,
      userAgent: metadata?.userAgent ?? null,
    });

    const originalSessionStartedAt = Math.floor(
      (existing.expiresAt.getTime() - MAX_SESSION_DURATION_MS) / 1000
    );

    const accessToken = this.tokenService.generateToken({
      id: user.id,
      email: user.email,
      role: user.role,
      schoolUnitId: user.schoolUnitId,
      tokenVersion: user.tokenVersion,
      sessionStartedAt: originalSessionStartedAt,
    });

    return {
      user,
      accessToken,
      refreshToken: nextRefreshToken,
      refreshExpiresAt: existing.expiresAt,
    };
  }
}
