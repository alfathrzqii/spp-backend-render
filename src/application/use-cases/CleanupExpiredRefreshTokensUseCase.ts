import type { IRefreshTokenRepository } from "../../domain/repositories/IRefreshTokenRepository.js";
import type { ILogger } from "../../domain/services/ILogger.js";

export class CleanupExpiredRefreshTokensUseCase {
  constructor(
    private refreshTokenRepository: IRefreshTokenRepository,
    private logger?: ILogger
  ) {}

  async execute(): Promise<number> {
    try {
      const deletedCount = await this.refreshTokenRepository.deleteExpired();
      if (deletedCount > 0) {
        this.logger?.info(
          `[AuthCleanup] Menghapus ${deletedCount} refresh token kedaluwarsa dari database.`
        );
      }
      return deletedCount;
    } catch (error) {
      this.logger?.warn(
        `[AuthCleanup] Gagal membersihkan refresh token kedaluwarsa: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      return 0;
    }
  }
}
