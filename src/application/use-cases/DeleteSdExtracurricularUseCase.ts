import type { ISdExtracurricularRepository } from "../../domain/repositories/ISdExtracurricularRepository.js";
import type { IStudentRepository } from "../../domain/repositories/IStudentRepository.js";
import { ConflictError, NotFoundError } from "../../domain/errors/AppError.js";

export class DeleteSdExtracurricularUseCase {
  constructor(
    private sdExtracurricularRepository: ISdExtracurricularRepository,
    private studentRepository?: IStudentRepository
  ) {}

  async execute(id: number): Promise<void> {
    const existing = await this.sdExtracurricularRepository.findById(id);
    if (!existing) {
      throw new NotFoundError("Ekstrakurikuler SD tidak ditemukan");
    }

    if (this.studentRepository) {
      const activeCount = await this.studentRepository.countActiveBySdExtracurricularId(id);
      if (activeCount > 0) {
        throw new ConflictError(
          `Ekstrakurikuler "${existing.name}" tidak dapat dihapus karena masih diikuti oleh ${activeCount} siswa aktif`
        );
      }
    }

    await this.sdExtracurricularRepository.delete(id);
  }
}
