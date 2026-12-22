import type { Request } from "express";
import { PrismaActivityLogRepository } from "../database/PrismaActivityLogRepository.js";
import { logger } from "../services/WinstonLogger.js";

const activityLogRepo = new PrismaActivityLogRepository();

export async function logActivity(
  userId: number,
  action: string,
  description: string,
  req?: Request
): Promise<void> {
  try {
    let ipAddress: string | null = null;
    if (req) {
      const rawIp = req.ip || req.socket?.remoteAddress || null;
      if (rawIp) {
        ipAddress = rawIp.trim().slice(0, 50) || null;
      }
    }

    await activityLogRepo.create({
      userId,
      action,
      description,
      ipAddress,
    });
  } catch (error: any) {
    logger.error(`Gagal mencatat log aktivitas: ${error.message}`);
  }
}
