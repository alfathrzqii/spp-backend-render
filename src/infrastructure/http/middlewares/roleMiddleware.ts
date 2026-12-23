import type { Request, Response, NextFunction } from "express";
import type { Role } from "../../../domain/enums/Role.js";

export const roleMiddleware = (allowedRoles: Role[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = req.user;

    if (!user) {
      res.status(401).json({
        success: false,
        message: "Autentikasi gagal: Sesi tidak valid atau telah berakhir",
      });
      return;
    }

    // 1. Pengecekan Role (RBAC)
    if (!allowedRoles.includes(user.role)) {
      res.status(403).json({
        success: false,
        message: "Akses ditolak: Anda tidak memiliki hak akses untuk menu ini",
      });
      return;
    }

    // 2. Logika Proteksi Cross-Unit Sekolah (validasi semua sumber parameter agar tidak bisa di-bypass)
    if (user.role === "UNIT_ADMIN") {
      if (!user.schoolUnitId) {
        res.status(403).json({
          success: false,
          message: "Akses ditolak: Akun Unit Admin tidak memiliki unit sekolah yang valid",
        });
        return;
      }

      const candidateUnitIds = [
        req.params?.schoolUnitId,
        req.query?.schoolUnitId,
        req.body?.schoolUnitId,
        req.params?.unitId,
        req.query?.unitId,
        req.body?.unitId,
      ];

      for (const candidate of candidateUnitIds) {
        if (candidate !== undefined && candidate !== null && String(candidate).trim() !== "") {
          const parsedUnitId = Number(candidate);
          if (Number.isNaN(parsedUnitId) || parsedUnitId !== user.schoolUnitId) {
            res.status(403).json({
              success: false,
              message: "Akses ditolak: Anda tidak memiliki otoritas untuk mengelola unit sekolah ini",
            });
            return;
          }
        }
      }
    }

    next();
  };
};
