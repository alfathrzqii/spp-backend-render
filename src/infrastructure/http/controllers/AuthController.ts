import type { Request, Response, NextFunction } from "express";
import type { LoginUseCase } from "../../../application/use-cases/LoginUseCase.js";
import type { GetMeUseCase } from "../../../application/use-cases/GetMeUseCase.js";
import type { ITokenService } from "../../../application/ports/index.js";
import { getAuthCookieOptions, getClearAuthCookieOptions } from "../utils/cookieConfig.js";
import { revokeToken } from "../../services/SessionRevocationStore.js";

export class AuthController {
  constructor(
    private loginUseCase: LoginUseCase,
    private getMeUseCase: GetMeUseCase,
    private tokenService: ITokenService
  ) {}

  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { identifier, password } = req.body;

      const user = await this.loginUseCase.execute(identifier, password);

      const token = this.tokenService.generateToken({
        id: user.id,
        email: user.email,
        role: user.role,
        schoolUnitId: user.schoolUnitId,
        sessionStartedAt: Math.floor(Date.now() / 1000),
      });

      res.cookie("token", token, getAuthCookieOptions(req));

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
        },
      });
    } catch (error) {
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
      const token = req.cookies?.token;
      if (typeof token === "string") {
        revokeToken(token);
      }
      res.clearCookie("token", getClearAuthCookieOptions(req));
      res.status(200).json({
        success: true,
        message: "Logout berhasil",
      });
    } catch (error) {
      next(error);
    }
  }
}
