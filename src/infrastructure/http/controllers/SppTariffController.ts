import type { Request, Response, NextFunction } from "express";
import type { CreateSppTariffUseCase } from "../../../application/use-cases/CreateSppTariffUseCase.js";
import type { GetSppTariffsUseCase } from "../../../application/use-cases/GetSppTariffsUseCase.js";
import type { UpdateSppTariffUseCase } from "../../../application/use-cases/UpdateSppTariffUseCase.js";
import type { DeleteSppTariffUseCase } from "../../../application/use-cases/DeleteSppTariffUseCase.js";
import { ForbiddenError } from "../../../domain/errors/AppError.js";
import type { IAuditLogger } from "../../../application/ports/IAuditLogger.js";
import { extractClientIp } from "../utils/requestIp.js";

export class SppTariffController {
  constructor(
    private createSppTariffUseCase: CreateSppTariffUseCase,
    private getSppTariffsUseCase: GetSppTariffsUseCase,
    private updateSppTariffUseCase: UpdateSppTariffUseCase,
    private deleteSppTariffUseCase: DeleteSppTariffUseCase,
    private auditLogger?: IAuditLogger
  ) {}

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { schoolUnitId, enrollmentYear, amount, developmentFee, reRegistrationFee, equipmentFee, extracurricularFee, uniformFee } = req.body;
      const result = await this.createSppTariffUseCase.execute({
        schoolUnitId,
        enrollmentYear,
        amount,
        developmentFee,
        reRegistrationFee,
        equipmentFee,
        extracurricularFee,
        uniformFee,
      });

      // Log Aktivitas
      if (req.user) {
        await this.auditLogger?.log({
          userId: req.user.id,
          action: "CREATE_SPP_TARIFF",
          description: `Menambahkan tarif SPP baru untuk unit sekolah ID ${schoolUnitId} angkatan ${enrollmentYear} sebesar Rp ${amount.toLocaleString("id-ID")}`,
          ipAddress: extractClientIp(req),
        });
      }

      res.status(201).json({
        success: true,
        message: "Tarif SPP berhasil ditambahkan",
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
      const result = await this.getSppTariffsUseCase.execute(filter);

      res.status(200).json({
        success: true,
        message: "Daftar tarif SPP berhasil diambil",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { amount, developmentFee, reRegistrationFee, equipmentFee, extracurricularFee, uniformFee } = req.body;
      const result = await this.updateSppTariffUseCase.execute(
        Number(id),
        amount,
        developmentFee,
        reRegistrationFee,
        equipmentFee,
        extracurricularFee,
        uniformFee
      );

      // Log Aktivitas
      if (req.user) {
        await this.auditLogger?.log({
          userId: req.user.id,
          action: "UPDATE_SPP_TARIFF",
          description: `Mengupdate tarif SPP ID: ${id} menjadi Rp ${amount ? amount.toLocaleString("id-ID") : "tidak berubah"}`,
          ipAddress: extractClientIp(req),
        });
      }

      res.status(200).json({
        success: true,
        message: "Tarif SPP berhasil diperbarui",
        data: result,
      });
    } catch (error: any) {
      next(error);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      await this.deleteSppTariffUseCase.execute(Number(id));

      // Log Aktivitas
      if (req.user) {
        await this.auditLogger?.log({
          userId: req.user.id,
          action: "DELETE_SPP_TARIFF",
          description: `Menghapus tarif SPP dengan ID: ${id}`,
          ipAddress: extractClientIp(req),
        });
      }

      res.status(200).json({
        success: true,
        message: "Tarif SPP berhasil dihapus",
      });
    } catch (error: any) {
      next(error);
    }
  }
}
