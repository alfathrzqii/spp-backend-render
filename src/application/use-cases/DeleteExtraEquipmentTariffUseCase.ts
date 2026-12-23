import type { IExtraEquipmentTariffRepository } from "../../domain/repositories/IExtraEquipmentTariffRepository.js";
import type { IStudentRepository } from "../../domain/repositories/IStudentRepository.js";
import { ConflictError, NotFoundError } from "../../domain/errors/AppError.js";

export class DeleteExtraEquipmentTariffUseCase {
  constructor(
    private extraEquipmentTariffRepository: IExtraEquipmentTariffRepository,
    private studentRepository?: IStudentRepository
  ) {}

  async execute(id: number): Promise<void> {
    const existing = await this.extraEquipmentTariffRepository.findById(id);

    if (!existing) {
      throw new NotFoundError("Tarif ekstra & peralatan tidak ditemukan");
    }

    if (this.studentRepository) {
      const activeCount = await this.studentRepository.countActiveByUnitAndYear(
        existing.schoolUnitId,
        existing.enrollmentYear
      );
      if (activeCount > 0) {
        throw new ConflictError(
          `Tarif ekstra & peralatan tidak dapat dihapus karena masih digunakan oleh ${activeCount} siswa aktif pada angkatan ${existing.enrollmentYear}`
        );
      }
    }

    await this.extraEquipmentTariffRepository.delete(id);
  }
}
