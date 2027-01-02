import { describe, it, expect, vi, beforeEach } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import { CleanupExpiredRefreshTokensUseCase } from "./CleanupExpiredRefreshTokensUseCase.js";
import type { IRefreshTokenRepository } from "../../domain/repositories/IRefreshTokenRepository.js";
import type { ILogger } from "../../domain/services/ILogger.js";

describe("CleanupExpiredRefreshTokensUseCase", () => {
  const refreshRepo = mockDeep<IRefreshTokenRepository>();
  const logger = mockDeep<ILogger>();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("deletes expired refresh tokens and logs count when rows are removed", async () => {
    refreshRepo.deleteExpired.mockResolvedValue(12);
    const useCase = new CleanupExpiredRefreshTokensUseCase(refreshRepo, logger);

    const count = await useCase.execute();

    expect(count).toBe(12);
    expect(refreshRepo.deleteExpired).toHaveBeenCalledOnce();
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining("12"));
  });

  it("stays quiet when no expired refresh tokens exist", async () => {
    refreshRepo.deleteExpired.mockResolvedValue(0);
    const useCase = new CleanupExpiredRefreshTokensUseCase(refreshRepo, logger);

    const count = await useCase.execute();

    expect(count).toBe(0);
    expect(logger.info).not.toHaveBeenCalled();
  });

  it("catches repository errors safely without throwing and logs warning", async () => {
    refreshRepo.deleteExpired.mockRejectedValue(new Error("DB timeout"));
    const useCase = new CleanupExpiredRefreshTokensUseCase(refreshRepo, logger);

    const count = await useCase.execute();

    expect(count).toBe(0);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("DB timeout"));
  });
});
