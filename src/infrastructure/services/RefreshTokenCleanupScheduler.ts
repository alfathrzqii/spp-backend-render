import type { CleanupExpiredRefreshTokensUseCase } from "../../application/use-cases/CleanupExpiredRefreshTokensUseCase.js";

const DEFAULT_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 jam
const DEFAULT_INITIAL_DELAY_MS = 30 * 1000; // 30 detik setelah server siap

export interface CleanupSchedulerHandle {
  stop: () => void;
}

export function startRefreshTokenCleanupScheduler(
  cleanupUseCase: CleanupExpiredRefreshTokensUseCase,
  options?: {
    intervalMs?: number;
    initialDelayMs?: number;
  }
): CleanupSchedulerHandle {
  const intervalMs = options?.intervalMs ?? DEFAULT_CLEANUP_INTERVAL_MS;
  const initialDelayMs = options?.initialDelayMs ?? DEFAULT_INITIAL_DELAY_MS;

  const initialTimer = setTimeout(() => {
    void cleanupUseCase.execute();
  }, initialDelayMs);
  if (initialTimer.unref) {
    initialTimer.unref();
  }

  const intervalTimer = setInterval(() => {
    void cleanupUseCase.execute();
  }, intervalMs);
  if (intervalTimer.unref) {
    intervalTimer.unref();
  }

  return {
    stop: () => {
      clearTimeout(initialTimer);
      clearInterval(intervalTimer);
    },
  };
}
