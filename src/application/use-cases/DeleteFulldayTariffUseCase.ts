import type { IFulldayTariffRepository } from "../../domain/repositories/IFulldayTariffRepository.js";
import type { IStudentRepository } from "../../domain/repositories/IStudentRepository.js";
import { ConflictError, NotFoundError } from "../../domain/errors/AppError.js";

export class DeleteFulldayTariffUseCase {
  constructor(
    private fulldayTariffRepository: IFulldayTariffRepository,
    private studentRepository?: IStudentRepository
  ) {}

  async execute(id: number): Promise<boolean> {
    const existing = await this.fulldayTariffRepository.findById(id);
    if (!existing) {
      throw new NotFoundError("Tarif Fullday tidak ditemukan");
    }

    if (this.studentRepository) {
      const activeCount = await this.studentRepository.countActiveByUnitAndYear(
        existing.schoolUnitId,
        existing.enrollmentYear,
        { isFullday: true }
      );
      if (activeCount > 0) {
        throw new ConflictError(
          `Tarif Fullday tidak dapat dihapus karena masih diikuti oleh ${activeCount} siswa aktif pada angkatan ${existing.enrollmentYear}`
        );
      }
    }

    return this.fulldayTariffRepository.delete(id);
  }
}
