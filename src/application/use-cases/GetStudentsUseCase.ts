import type { IStudentRepository } from "../../domain/repositories/IStudentRepository.js";
import type { Student } from "../../domain/entities/Student.js";
import { ForbiddenError } from "../../domain/errors/AppError.js";

export interface GetStudentsFilter {
  schoolUnitId?: number;
  search?: string;
  className?: string;
  discount?: string;
  status?: string;
  excludePpdb?: boolean;
}

export interface GetStudentsUserContext {
  role: string;
  schoolUnitId: number | null;
  className?: string | null | undefined;
}

export class GetStudentsUseCase {
  constructor(private studentRepository: IStudentRepository) {}

  async execute(
    filter?: GetStudentsFilter,
    user?: GetStudentsUserContext
  ): Promise<
    (Student & { parent: { name: string; email: string; phoneNumber: string | null } })[]
  > {
    if (!user) {
      return this.studentRepository.findAll(filter);
    }

    const effectiveFilter: GetStudentsFilter = { ...(filter || {}) };

    if (user.role === "UNIT_ADMIN") {
      if (user.schoolUnitId === null || user.schoolUnitId === undefined) {
        throw new ForbiddenError(
          "Akses ditolak: Akun Unit Admin belum terhubung ke unit sekolah yang valid"
        );
      }
      effectiveFilter.schoolUnitId = user.schoolUnitId;
    } else if (user.role === "WALI_KELAS") {
      const normalizedClassName = user.className?.trim();
      if (
        user.schoolUnitId === null ||
        user.schoolUnitId === undefined ||
        !normalizedClassName
      ) {
        throw new ForbiddenError(
          "Akses ditolak: Akun Wali Kelas belum memiliki unit sekolah atau kelas bimbingan yang valid"
        );
      }
      effectiveFilter.schoolUnitId = user.schoolUnitId;
      effectiveFilter.className = normalizedClassName;
      effectiveFilter.status = "ACTIVE";
      delete effectiveFilter.excludePpdb;
    }

    return this.studentRepository.findAll(effectiveFilter);
  }
}
