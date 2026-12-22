import type { IStudentRepository } from "../../domain/repositories/IStudentRepository.js";
import type { IInvoiceRepository } from "../../domain/repositories/IInvoiceRepository.js";
import type { Student } from "../../domain/entities/Student.js";
import { NotFoundError, ForbiddenError } from "../../domain/errors/AppError.js";

export class UpdateStudentUseCase {
  constructor(
    private studentRepository: IStudentRepository,
    private invoiceRepository?: IInvoiceRepository
  ) {}

  async execute(
    id: number,
    data: {
      name?: string;
      className?: string;
      schoolUnitId?: number;
      enrollmentYear?: number;
      discountAmount?: number;
      discountEquipment?: number;
      discountExtracurricular?: number;
      registrationStatus?: string;
      isFullday?: boolean;
      birthDate?: string | null;
      parentName?: string;
      parentEmail?: string | null;
      parentPhoneNumber?: string;
      status?: string;
      sdExtracurricularIds?: number[];
    },
    user: { role: string; schoolUnitId: number | null }
  ): Promise<Student> {
    const student = await this.studentRepository.findById(id);

    if (!student) {
      throw new NotFoundError("Data siswa tidak ditemukan");
    }

    if (user.role === "UNIT_ADMIN" && student.schoolUnitId !== user.schoolUnitId) {
      throw new ForbiddenError("Akses ditolak: Anda tidak memiliki otoritas untuk mengelola unit sekolah ini");
    }

    if (
      user.role === "UNIT_ADMIN" &&
      data.schoolUnitId !== undefined &&
      data.schoolUnitId !== user.schoolUnitId
    ) {
      throw new ForbiddenError("Akses ditolak: Anda tidak memiliki otoritas untuk memindahkan siswa ke unit sekolah lain");
    }

    if (data.status === "CANCELED" && this.invoiceRepository) {
      await this.invoiceRepository.deletePendingByStudentId(id);
    }

    const sanitizedData = { ...data };
    if (sanitizedData.discountAmount !== undefined) {
      sanitizedData.discountAmount = Math.max(0, sanitizedData.discountAmount || 0);
    }
    if (sanitizedData.discountEquipment !== undefined) {
      sanitizedData.discountEquipment = Math.max(0, sanitizedData.discountEquipment || 0);
    }
    if (sanitizedData.discountExtracurricular !== undefined) {
      sanitizedData.discountExtracurricular = Math.max(0, sanitizedData.discountExtracurricular || 0);
    }

    return this.studentRepository.update(id, sanitizedData);
  }
}

