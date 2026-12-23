import type { ISppTariffRepository } from "../../domain/repositories/ISppTariffRepository.js";
import type { IStudentRepository } from "../../domain/repositories/IStudentRepository.js";
import { ConflictError, NotFoundError } from "../../domain/errors/AppError.js";

export class DeleteSppTariffUseCase {
  constructor(
    private sppTariffRepository: ISppTariffRepository,
    private studentRepository?: IStudentRepository
  ) {}

  async execute(id: number): Promise<void> {
    const existing = await this.sppTariffRepository.findById(id);

    if (!existing) {
      throw new NotFoundError("Tarif SPP tidak ditemukan");
    }

    if (this.studentRepository) {
      const activeCount = await this.studentRepository.countActiveByUnitAndYear(
        existing.schoolUnitId,
        existing.enrollmentYear
      );
      if (activeCount > 0) {
        throw new ConflictError(
          `Tarif SPP tidak dapat dihapus karena masih digunakan oleh ${activeCount} siswa aktif pada angkatan ${existing.enrollmentYear}`
        );
      }
    }

    await this.sppTariffRepository.delete(id);
  }
}
