import type { Request, Response, NextFunction } from "express";
import type { LoginUseCase } from "../../../application/use-cases/LoginUseCase.js";
import type { GetMeUseCase } from "../../../application/use-cases/GetMeUseCase.js";
import type { CreateSessionUseCase } from "../../../application/use-cases/CreateSessionUseCase.js";
import type { RefreshSessionUseCase } from "../../../application/use-cases/RefreshSessionUseCase.js";
import type { LogoutUseCase } from "../../../application/use-cases/LogoutUseCase.js";
import type { ChangePasswordUseCase } from "../../../application/use-cases/ChangePasswordUseCase.js";
import { UnauthorizedError } from "../../../domain/errors/AppError.js";
import {
  ACCESS_TOKEN_COOKIE_NAME,
  REFRESH_TOKEN_COOKIE_NAME,
  getAuthCookieOptions,
  getClearAuthCookieOptions,
  getRefreshCookieOptions,
  getClearRefreshCookieOptions,
} from "../utils/cookieConfig.js";
import { extractClientIp } from "../utils/requestIp.js";

export class AuthController {
  constructor(
    private loginUseCase: LoginUseCase,
    private getMeUseCase: GetMeUseCase,
    private createSessionUseCase: CreateSessionUseCase,
    private refreshSessionUseCase: RefreshSessionUseCase,
    private logoutUseCase: LogoutUseCase,
    private changePasswordUseCase?: ChangePasswordUseCase
  ) {}

  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { identifier, password } = req.body;
      const ipAddress = extractClientIp(req);
      const userAgent = req.get("user-agent") ?? null;

      const user = await this.loginUseCase.execute(identifier, password, { ipAddress });
      const session = await this.createSessionUseCase.execute(user, {
        ipAddress,
        userAgent,
      });

      res.cookie(ACCESS_TOKEN_COOKIE_NAME, session.accessToken, getAuthCookieOptions(req));
      res.cookie(
        REFRESH_TOKEN_COOKIE_NAME,
        session.refreshToken,
        getRefreshCookieOptions(req, session.refreshExpiresAt)
      );

      res.status(200).json({
        success: true,
        message: "Login berhasil",
        data: {
          id: user.id,
          name: user.name,
          email: user.email,
          phoneNumber: user.phoneNumber,
          role: user.role,
          schoolUnitId: user.schoolUnitId,
          className: user.className,
          mustChangePassword: user.mustChangePassword,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const rawRefreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE_NAME];
      const ipAddress = extractClientIp(req);
      const userAgent = req.get("user-agent") ?? null;

      const session = await this.refreshSessionUseCase.execute(rawRefreshToken, {
        ipAddress,
        userAgent,
      });

      res.cookie(ACCESS_TOKEN_COOKIE_NAME, session.accessToken, getAuthCookieOptions(req));
      res.cookie(
        REFRESH_TOKEN_COOKIE_NAME,
        session.refreshToken,
        getRefreshCookieOptions(req, session.refreshExpiresAt)
      );

      res.status(200).json({
        success: true,
        message: "Sesi berhasil diperbarui",
        data: {
          id: session.user.id,
          name: session.user.name,
          email: session.user.email,
          phoneNumber: session.user.phoneNumber,
          role: session.user.role,
          schoolUnitId: session.user.schoolUnitId,
          className: session.user.className,
          mustChangePassword: session.user.mustChangePassword,
        },
      });
    } catch (error) {
      res.clearCookie(ACCESS_TOKEN_COOKIE_NAME, getClearAuthCookieOptions(req));
      res.clearCookie(REFRESH_TOKEN_COOKIE_NAME, getClearRefreshCookieOptions(req));
      next(error);
    }
  }

  async getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userProfile = await this.getMeUseCase.execute(req.user?.id);

      res.status(200).json({
        success: true,
        message: "Sesi pengguna aktif",
        data: userProfile,
      });
    } catch (error) {
      next(error);
    }
  }

  async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const accessToken =
        typeof req.cookies?.[ACCESS_TOKEN_COOKIE_NAME] === "string"
          ? req.cookies[ACCESS_TOKEN_COOKIE_NAME]
          : undefined;
      const refreshToken =
        typeof req.cookies?.[REFRESH_TOKEN_COOKIE_NAME] === "string"
          ? req.cookies[REFRESH_TOKEN_COOKIE_NAME]
          : undefined;

      await this.logoutUseCase.execute({
        accessToken,
        refreshToken,
        userId: req.user?.id,
        allSessions: false,
        ipAddress: extractClientIp(req),
      });

      res.clearCookie(ACCESS_TOKEN_COOKIE_NAME, getClearAuthCookieOptions(req));
      res.clearCookie(REFRESH_TOKEN_COOKIE_NAME, getClearRefreshCookieOptions(req));
      res.status(200).json({
        success: true,
        message: "Logout berhasil",
      });
    } catch (error) {
      next(error);
    }
  }

  async logoutAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const refreshToken =
        typeof req.cookies?.[REFRESH_TOKEN_COOKIE_NAME] === "string"
          ? req.cookies[REFRESH_TOKEN_COOKIE_NAME]
          : undefined;

      await this.logoutUseCase.execute({
        refreshToken,
        userId: req.user?.id,
        allSessions: true,
        ipAddress: extractClientIp(req),
      });

      res.clearCookie(ACCESS_TOKEN_COOKIE_NAME, getClearAuthCookieOptions(req));
      res.clearCookie(REFRESH_TOKEN_COOKIE_NAME, getClearRefreshCookieOptions(req));
      res.status(200).json({
        success: true,
        message: "Berhasil keluar dari seluruh perangkat",
      });
    } catch (error) {
      next(error);
    }
  }

  async changePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user?.id || !this.changePasswordUseCase) {
        throw new UnauthorizedError("Sesi pengguna tidak valid");
      }

      const { currentPassword, newPassword } = req.body;
      const result = await this.changePasswordUseCase.execute({
        userId: req.user.id,
        currentPassword,
        newPassword,
        metadata: {
          ipAddress: extractClientIp(req),
          userAgent: req.get("user-agent") ?? null,
        },
      });

      res.cookie(ACCESS_TOKEN_COOKIE_NAME, result.session.accessToken, getAuthCookieOptions(req));
      res.cookie(
        REFRESH_TOKEN_COOKIE_NAME,
        result.session.refreshToken,
        getRefreshCookieOptions(req, result.session.refreshExpiresAt)
      );

      res.status(200).json({
        success: true,
        message: "Kata sandi berhasil diperbarui",
        data: {
          id: result.user.id,
          name: result.user.name,
          email: result.user.email,
          phoneNumber: result.user.phoneNumber,
          role: result.user.role,
          schoolUnitId: result.user.schoolUnitId,
          className: result.user.className,
          mustChangePassword: result.user.mustChangePassword,
        },
      });
    } catch (error) {
      next(error);
    }
  }
}
