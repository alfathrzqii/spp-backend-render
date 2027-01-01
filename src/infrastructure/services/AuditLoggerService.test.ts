import { describe, it, expect, vi, beforeEach } from "vitest";
import { AuditLoggerService } from "./AuditLoggerService.js";
import type { IActivityLogRepository } from "../../domain/repositories/IActivityLogRepository.js";
import type { ILogger } from "../../domain/services/ILogger.js";

describe("AuditLoggerService", () => {
  let activityLogRepository: IActivityLogRepository;
  let logger: ILogger;

  beforeEach(() => {
    activityLogRepository = {
      create: vi.fn(),
      findAll: vi.fn(),
    };
    logger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    };
  });

  it("persists audit log entry and truncates IP address to 50 chars", async () => {
    const service = new AuditLoggerService(activityLogRepository, logger);
    const longIp = "  " + "a".repeat(80) + "  ";

    await service.log({
      userId: 1,
      action: "CREATE_STUDENT",
      description: "Mendaftarkan siswa",
      ipAddress: longIp,
    });

    expect(activityLogRepository.create).toHaveBeenCalledWith({
      userId: 1,
      action: "CREATE_STUDENT",
      description: "Mendaftarkan siswa",
      ipAddress: "a".repeat(50),
    });
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("swallows repository errors and logs via injected ILogger", async () => {
    vi.mocked(activityLogRepository.create).mockRejectedValueOnce(new Error("DB offline"));
    const service = new AuditLoggerService(activityLogRepository, logger);

    await expect(
      service.log({
        userId: 2,
        action: "DELETE_USER",
        description: "Menghapus user",
      })
    ).resolves.toBeUndefined();

    expect(logger.error).toHaveBeenCalledWith("Gagal mencatat log aktivitas: DB offline");
  });
});
