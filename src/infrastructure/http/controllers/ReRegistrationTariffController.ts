import type { Request, Response, NextFunction } from "express";
import type { CreateReRegistrationTariffUseCase } from "../../../application/use-cases/CreateReRegistrationTariffUseCase.js";
import type { GetReRegistrationTariffsUseCase } from "../../../application/use-cases/GetReRegistrationTariffsUseCase.js";
import type { UpdateReRegistrationTariffUseCase } from "../../../application/use-cases/UpdateReRegistrationTariffUseCase.js";
import type { DeleteReRegistrationTariffUseCase } from "../../../application/use-cases/DeleteReRegistrationTariffUseCase.js";
import { ForbiddenError } from "../../../domain/errors/AppError.js";
import type { IAuditLogger } from "../../../application/ports/IAuditLogger.js";
import { extractClientIp } from "../utils/requestIp.js";

export class ReRegistrationTariffController {
  constructor(
    private createUseCase: CreateReRegistrationTariffUseCase,
    private getUseCase: GetReRegistrationTariffsUseCase,
    private updateUseCase: UpdateReRegistrationTariffUseCase,
    private deleteUseCase: DeleteReRegistrationTariffUseCase,
    private auditLogger?: IAuditLogger
  ) {}

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { schoolUnitId, enrollmentYear, newStudentFee, promotionFee, repeatFee } = req.body;
      const result = await this.createUseCase.execute({
        schoolUnitId,
        enrollmentYear,
        newStudentFee,
        promotionFee,
        repeatFee,
      });

      // Log Activity
      if (req.user) {
        await this.auditLogger?.log({
          userId: req.user.id,
          action: "CREATE_REREG_TARIFF",
          description: `Menambahkan tarif daftar ulang baru untuk unit ID ${schoolUnitId} angkatan ${enrollmentYear}`,
          ipAddress: extractClientIp(req),
        });
      }

      res.status(201).json({
        success: true,
        message: "Tarif daftar ulang berhasil ditambahkan",
        data: result,
      });
    } catch (error: any) {
      next(error);
    }
  }

  async getAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      let filter: { schoolUnitId?: number } | undefined;
      if (req.user?.role === "UNIT_ADMIN") {
        if (!req.user.schoolUnitId) {
          throw new ForbiddenError("Akses ditolak: Unit sekolah akun belum dikonfigurasi");
        }
        filter = { schoolUnitId: req.user.schoolUnitId };
      } else if (req.query.schoolUnitId) {
        const parsed = Number(req.query.schoolUnitId);
        if (Number.isInteger(parsed) && parsed > 0) {
          filter = { schoolUnitId: parsed };
        }
      }
      const result = await this.getUseCase.execute(filter);

      res.status(200).json({
        success: true,
        message: "Daftar tarif daftar ulang berhasil diambil",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { newStudentFee, promotionFee, repeatFee } = req.body;
      const result = await this.updateUseCase.execute(Number(id), {
        newStudentFee,
        promotionFee,
        repeatFee,
      });

      // Log Activity
      if (req.user) {
        await this.auditLogger?.log({
          userId: req.user.id,
          action: "UPDATE_REREG_TARIFF",
          description: `Mengupdate tarif daftar ulang ID: ${id}`,
          ipAddress: extractClientIp(req),
        });
      }

      res.status(200).json({
        success: true,
        message: "Tarif daftar ulang berhasil diperbarui",
        data: result,
      });
    } catch (error: any) {
      next(error);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      await this.deleteUseCase.execute(Number(id));

      // Log Activity
      if (req.user) {
        await this.auditLogger?.log({
          userId: req.user.id,
          action: "DELETE_REREG_TARIFF",
          description: `Menghapus tarif daftar ulang dengan ID: ${id}`,
          ipAddress: extractClientIp(req),
        });
      }

      res.status(200).json({
        success: true,
        message: "Tarif daftar ulang berhasil dihapus",
      });
    } catch (error: any) {
      next(error);
    }
  }
}
