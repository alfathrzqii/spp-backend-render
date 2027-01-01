import type { IUserRepository } from "../../domain/repositories/IUserRepository.js";
import type { IRefreshTokenRepository } from "../../domain/repositories/IRefreshTokenRepository.js";
import type { ITokenService } from "../ports/ITokenService.js";
import type { IAuditLogger } from "../ports/IAuditLogger.js";

export interface LogoutInput {
  accessToken?: string | undefined;
  refreshToken?: string | undefined;
  userId?: number | undefined;
  allSessions?: boolean | undefined;
  ipAddress?: string | null | undefined;
}

export class LogoutUseCase {
  constructor(
    private userRepository: IUserRepository,
    private refreshTokenRepository: IRefreshTokenRepository,
    private tokenService: ITokenService,
    private auditLogger?: IAuditLogger
  ) {}

  async execute(input: LogoutInput): Promise<void> {
    let resolvedUserId = input.userId;

    if (input.refreshToken) {
      const tokenHash = this.tokenService.hashOpaqueToken(input.refreshToken);
      const record = await this.refreshTokenRepository.findByTokenHash(tokenHash);
      if (record) {
        resolvedUserId = resolvedUserId ?? record.userId;
        await this.refreshTokenRepository.revokeFamily(record.familyId);
      } else {
        await this.refreshTokenRepository.revokeByTokenHash(tokenHash);
      }
    }

    if (!resolvedUserId && input.accessToken) {
      try {
        const decoded = this.tokenService.verifyToken(input.accessToken);
        resolvedUserId = decoded.id;
      } catch {
        // Access token sudah expired/tidak valid; tidak masalah saat logout
      }
    }

    if (resolvedUserId) {
      if (input.allSessions) {
        await this.refreshTokenRepository.revokeAllForUser(resolvedUserId);
      }
      // Naikkan tokenVersion di DB agar access token yang baru saja dipakai langsung hangus
      // secara persisten (tetap berlaku meski server PM2 restart)
      await this.userRepository.incrementTokenVersion(resolvedUserId);

      await this.auditLogger?.log({
        userId: resolvedUserId,
        action: input.allSessions ? "LOGOUT_ALL" : "LOGOUT",
        description: input.allSessions
          ? "Logout dari seluruh perangkat aktif"
          : "Logout dari sesi aktif",
        ipAddress: input.ipAddress ?? null,
      });
    }
  }
}
