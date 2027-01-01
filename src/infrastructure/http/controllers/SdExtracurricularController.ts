import type { Request, Response, NextFunction } from "express";
import type { CreateSdExtracurricularUseCase } from "../../../application/use-cases/CreateSdExtracurricularUseCase.js";
import type { GetSdExtracurricularsUseCase } from "../../../application/use-cases/GetSdExtracurricularsUseCase.js";
import type { UpdateSdExtracurricularUseCase } from "../../../application/use-cases/UpdateSdExtracurricularUseCase.js";
import type { DeleteSdExtracurricularUseCase } from "../../../application/use-cases/DeleteSdExtracurricularUseCase.js";
import type { IAuditLogger } from "../../../application/ports/IAuditLogger.js";
import { extractClientIp } from "../utils/requestIp.js";

export class SdExtracurricularController {
  constructor(
    private createUseCase: CreateSdExtracurricularUseCase,
    private getUseCase: GetSdExtracurricularsUseCase,
    private updateUseCase: UpdateSdExtracurricularUseCase,
    private deleteUseCase: DeleteSdExtracurricularUseCase,
    private auditLogger?: IAuditLogger
  ) {}

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { name, fee } = req.body;
      const payload: any = { name };
      if (fee !== undefined) payload.fee = Number(fee);
      
      const result = await this.createUseCase.execute(payload);

      if (req.user) {
        await this.auditLogger?.log({
          userId: req.user.id,
          action: "CREATE_SD_EXTRACURRICULAR",
          description: `Menambahkan eskul SD baru: ${result.name} dengan tarif ${result.fee}`,
          ipAddress: extractClientIp(req),
        });
      }

      res.status(201).json({
        success: true,
        message: "Ekstrakurikuler SD berhasil ditambahkan",
        data: result,
      });
    } catch (error: any) {
      next(error);
    }
  }

  async getAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await this.getUseCase.execute();

      res.status(200).json({
        success: true,
        message: "Daftar ekstrakurikuler SD berhasil diambil",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { name, fee } = req.body;

      const updateData: any = {};
      if (name !== undefined) updateData.name = name;
      if (fee !== undefined) updateData.fee = Number(fee);

      const result = await this.updateUseCase.execute(Number(id), updateData);

      if (req.user) {
        await this.auditLogger?.log({
          userId: req.user.id,
          action: "UPDATE_SD_EXTRACURRICULAR",
          description: `Mengupdate eskul SD ID: ${id} menjadi ${result.name}`,
          ipAddress: extractClientIp(req),
        });
      }

      res.status(200).json({
        success: true,
        message: "Ekstrakurikuler SD berhasil diperbarui",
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

      if (req.user) {
        await this.auditLogger?.log({
          userId: req.user.id,
          action: "DELETE_SD_EXTRACURRICULAR",
          description: `Menghapus eskul SD ID: ${id}`,
          ipAddress: extractClientIp(req),
        });
      }

      res.status(200).json({
        success: true,
        message: "Ekstrakurikuler SD berhasil dihapus",
      });
    } catch (error: any) {
      next(error);
    }
  }
}
