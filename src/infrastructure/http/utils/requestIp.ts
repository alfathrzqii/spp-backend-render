import type { Request } from "express";

export function extractClientIp(req?: Request): string | null {
  if (!req) return null;
  const rawIp = req.ip || req.socket?.remoteAddress || null;
  if (!rawIp) return null;
  return rawIp.trim().slice(0, 50) || null;
}
