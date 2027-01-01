import type { Request, Response, NextFunction, RequestHandler } from "express";
import type { ITokenService } from "../../../application/ports/ITokenService.js";
import type { IUserRepository } from "../../../domain/repositories/IUserRepository.js";
import {
  ACCESS_TOKEN_COOKIE_NAME,
  getClearAuthCookieOptions,
} from "../utils/cookieConfig.js";

const MAX_ABSOLUTE_SESSION_SECONDS = 12 * 60 * 60; // Batas sesi absolut maksimal 12 jam

export interface AuthMiddlewares {
  authMiddleware: RequestHandler;
  optionalAuthMiddleware: RequestHandler;
}

function rejectUnauthorized(req: Request, res: Response, message?: string): void {
  res.clearCookie(ACCESS_TOKEN_COOKIE_NAME, getClearAuthCookieOptions(req));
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
    const token = req.cookies?.[ACCESS_TOKEN_COOKIE_NAME];

    if (!token || typeof token !== "string") {
      res.status(401).json({
        success: false,
        message: "Autentikasi gagal: Sesi tidak valid atau telah berakhir",
      });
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

      // Verifikasi eksistensi user, tokenVersion (revokasi persisten), role, dan unit sekolah di DB
      const dbUser = await userRepository.findById(decoded.id);
      if (
        !dbUser ||
        dbUser.tokenVersion !== (decoded.tokenVersion ?? 0) ||
        dbUser.role !== decoded.role ||
        dbUser.schoolUnitId !== decoded.schoolUnitId
      ) {
        rejectUnauthorized(
          req,
          res,
          "Sesi tidak lagi berlaku atau hak akses telah berubah. Silakan login kembali."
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
    const token = req.cookies?.[ACCESS_TOKEN_COOKIE_NAME];

    if (!token || typeof token !== "string") {
      return next();
    }

    try {
      const decoded = tokenService.verifyToken(token);
      const nowSec = Math.floor(Date.now() / 1000);
      const sessionStartedAt = decoded.sessionStartedAt ?? decoded.iat ?? nowSec;

      if (nowSec - sessionStartedAt <= MAX_ABSOLUTE_SESSION_SECONDS) {
        const dbUser = await userRepository.findById(decoded.id);
        if (
          dbUser &&
          dbUser.tokenVersion === (decoded.tokenVersion ?? 0) &&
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
