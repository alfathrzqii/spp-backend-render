import type { AuditLogEntry, IAuditLogger } from "../../application/ports/IAuditLogger.js";
import type { IActivityLogRepository } from "../../domain/repositories/IActivityLogRepository.js";
import type { ILogger } from "../../domain/services/ILogger.js";

const MAX_IP_LENGTH = 50;

export class AuditLoggerService implements IAuditLogger {
  constructor(
    private readonly activityLogRepository: IActivityLogRepository,
    private readonly logger: ILogger
  ) {}

  async log(entry: AuditLogEntry): Promise<void> {
    try {
      const normalizedIp = entry.ipAddress
        ? entry.ipAddress.trim().slice(0, MAX_IP_LENGTH) || null
        : null;

      await this.activityLogRepository.create({
        userId: entry.userId,
        action: entry.action,
        description: entry.description,
        ipAddress: normalizedIp,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Gagal mencatat log aktivitas: ${message}`);
    }
  }
}
