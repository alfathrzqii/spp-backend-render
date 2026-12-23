import type { IReRegistrationTariffRepository } from "../../domain/repositories/IReRegistrationTariffRepository.js";
import type { IStudentRepository } from "../../domain/repositories/IStudentRepository.js";
import { ConflictError, NotFoundError } from "../../domain/errors/AppError.js";

export class DeleteReRegistrationTariffUseCase {
  constructor(
    private repo: IReRegistrationTariffRepository,
    private studentRepository?: IStudentRepository
  ) {}

  async execute(id: number): Promise<void> {
    const existing = await this.repo.findById(id);

    if (!existing) {
      throw new NotFoundError("Tarif daftar ulang tidak ditemukan");
    }

    if (this.studentRepository) {
      const activeCount = await this.studentRepository.countActiveByUnitAndYear(
        existing.schoolUnitId,
        existing.enrollmentYear
      );
      if (activeCount > 0) {
        throw new ConflictError(
          `Tarif daftar ulang tidak dapat dihapus karena masih digunakan oleh ${activeCount} siswa aktif pada angkatan ${existing.enrollmentYear}`
        );
      }
    }

    await this.repo.delete(id);
  }
}
