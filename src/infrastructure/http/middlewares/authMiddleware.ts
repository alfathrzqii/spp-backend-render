import type { Request, Response, NextFunction, RequestHandler } from "express";
import type { ITokenService } from "../../../application/ports/ITokenService.js";
import type { IUserRepository } from "../../../domain/repositories/IUserRepository.js";
import {
  isTokenRevoked,
  isUserSessionRevoked,
} from "../../services/SessionRevocationStore.js";
import {
  getAuthCookieOptions,
  getClearAuthCookieOptions,
} from "../utils/cookieConfig.js";

const MAX_ABSOLUTE_SESSION_SECONDS = 12 * 60 * 60; // Batas sesi absolut maksimal 12 jam

export interface AuthMiddlewares {
  authMiddleware: RequestHandler;
  optionalAuthMiddleware: RequestHandler;
}

function rejectUnauthorized(req: Request, res: Response, message?: string): void {
  res.clearCookie("token", getClearAuthCookieOptions(req));
  res.status(401).json({
    success: false,
    message: message || "Autentikasi gagal: Sesi tidak valid atau telah berakhir",
  });
}

export function createAuthMiddlewares(
  tokenService: ITokenService,
  userRepository: IUserRepository
): AuthMiddlewares {
  const authMiddleware: RequestHandler = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const token = req.cookies?.token;

    if (!token || typeof token !== "string") {
      res.status(401).json({
        success: false,
        message: "Autentikasi gagal: Sesi tidak valid atau telah berakhir",
      });
      return;
    }

    if (isTokenRevoked(token)) {
      rejectUnauthorized(req, res, "Sesi Anda telah berakhir. Silakan login kembali.");
      return;
    }

    try {
      const decoded = tokenService.verifyToken(token);
      const nowSec = Math.floor(Date.now() / 1000);
      const sessionStartedAt = decoded.sessionStartedAt ?? decoded.iat ?? nowSec;

      if (nowSec - sessionStartedAt > MAX_ABSOLUTE_SESSION_SECONDS) {
        rejectUnauthorized(
          req,
          res,
          "Sesi login telah mencapai batas maksimal. Silakan login kembali."
        );
        return;
      }

      if (isUserSessionRevoked(decoded.id, decoded.iat ?? sessionStartedAt)) {
        rejectUnauthorized(
          req,
          res,
          "Sesi tidak lagi berlaku karena perubahan akun. Silakan login kembali."
        );
        return;
      }

      // Verifikasi eksistensi user serta kesesuaian role dan unit sekolah secara langsung di DB
      const dbUser = await userRepository.findById(decoded.id);
      if (
        !dbUser ||
        dbUser.role !== decoded.role ||
        dbUser.schoolUnitId !== decoded.schoolUnitId
      ) {
        rejectUnauthorized(
          req,
          res,
          "Hak akses akun telah berubah atau tidak aktif. Silakan login kembali."
        );
        return;
      }

      req.user = {
        id: dbUser.id,
        email: dbUser.email,
        role: dbUser.role,
        schoolUnitId: dbUser.schoolUnitId,
        className: dbUser.className,
      };

      // Sliding session dengan tetap mempertahankan sessionStartedAt agar berhenti di batas absolut 12 jam
      const newToken = tokenService.generateToken({
        id: dbUser.id,
        email: dbUser.email,
        role: dbUser.role,
        schoolUnitId: dbUser.schoolUnitId,
        sessionStartedAt,
      });

      res.cookie("token", newToken, getAuthCookieOptions(req));

      next();
    } catch {
      rejectUnauthorized(req, res);
    }
  };

  const optionalAuthMiddleware: RequestHandler = async (
    req: Request,
    _res: Response,
    next: NextFunction
  ): Promise<void> => {
    const token = req.cookies?.token;

    if (!token || typeof token !== "string" || isTokenRevoked(token)) {
      return next();
    }

    try {
      const decoded = tokenService.verifyToken(token);
      const nowSec = Math.floor(Date.now() / 1000);
      const sessionStartedAt = decoded.sessionStartedAt ?? decoded.iat ?? nowSec;

      if (
        nowSec - sessionStartedAt <= MAX_ABSOLUTE_SESSION_SECONDS &&
        !isUserSessionRevoked(decoded.id, decoded.iat ?? sessionStartedAt)
      ) {
        const dbUser = await userRepository.findById(decoded.id);
        if (
          dbUser &&
          dbUser.role === decoded.role &&
          dbUser.schoolUnitId === decoded.schoolUnitId
        ) {
          req.user = {
            id: dbUser.id,
            email: dbUser.email,
            role: dbUser.role,
            schoolUnitId: dbUser.schoolUnitId,
            className: dbUser.className,
          };
        }
      }
    } catch {
      // Sesi tidak valid atau expired diabaikan, lanjutkan sebagai guest
    }

    next();
  };

  return { authMiddleware, optionalAuthMiddleware };
}
