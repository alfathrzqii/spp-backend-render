import type { User } from "../../domain/entities/User.js";
import type { IRefreshTokenRepository } from "../../domain/repositories/IRefreshTokenRepository.js";
import type { ITokenService } from "../ports/ITokenService.js";

export const MAX_SESSION_DURATION_MS = 12 * 60 * 60 * 1000; // 12 jam

export interface SessionMetadata {
  ipAddress?: string | null | undefined;
  userAgent?: string | null | undefined;
}

export interface IssuedSession {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

export class CreateSessionUseCase {
  constructor(
    private tokenService: ITokenService,
    private refreshTokenRepository: IRefreshTokenRepository
  ) {}

  async execute(user: User, metadata?: SessionMetadata): Promise<IssuedSession> {
    const nowMs = Date.now();
    const sessionStartedAt = Math.floor(nowMs / 1000);
    const refreshExpiresAt = new Date(nowMs + MAX_SESSION_DURATION_MS);

    const accessToken = this.tokenService.generateToken({
      id: user.id,
      email: user.email,
      role: user.role,
      schoolUnitId: user.schoolUnitId,
      tokenVersion: user.tokenVersion,
      sessionStartedAt,
    });

    const { rawToken, tokenHash } = this.tokenService.generateOpaqueToken();
    const familyId = this.tokenService.generateFamilyId();

    await this.refreshTokenRepository.create({
      tokenHash,
      familyId,
      userId: user.id,
      expiresAt: refreshExpiresAt,
      ipAddress: metadata?.ipAddress ?? null,
      userAgent: metadata?.userAgent ?? null,
    });

    return {
      accessToken,
      refreshToken: rawToken,
      refreshExpiresAt,
    };
  }
}
