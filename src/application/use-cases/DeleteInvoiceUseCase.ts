import type { IInvoiceRepository } from "../../domain/repositories/IInvoiceRepository.js";
import type { IStudentRepository } from "../../domain/repositories/IStudentRepository.js";
import { BadRequestError, ForbiddenError, NotFoundError } from "../../domain/errors/AppError.js";

export interface DeleteInvoiceActor {
  id: number;
  role: string;
  schoolUnitId: number | null;
}

export class DeleteInvoiceUseCase {
  constructor(
    private invoiceRepository: IInvoiceRepository,
    private studentRepository: IStudentRepository
  ) {}

  async execute(invoiceId: number, user: DeleteInvoiceActor): Promise<void> {
    if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
      throw new BadRequestError("ID tagihan tidak valid");
    }

    const invoice = await this.invoiceRepository.findById(invoiceId);
    if (!invoice) {
      throw new NotFoundError("Tagihan tidak ditemukan");
    }

    const student = await this.studentRepository.findById(invoice.studentId);
    if (!student) {
      throw new NotFoundError("Data siswa untuk tagihan ini tidak ditemukan");
    }

    if (user.role === "UNIT_ADMIN") {
      if (!user.schoolUnitId || student.schoolUnitId !== user.schoolUnitId) {
        throw new ForbiddenError(
          "Akses ditolak: Anda tidak memiliki otoritas untuk menghapus tagihan unit sekolah lain"
        );
      }
    } else if (user.role !== "SUPER_ADMIN") {
      throw new ForbiddenError("Akses ditolak: Anda tidak memiliki otoritas untuk menghapus tagihan");
    }

    await this.invoiceRepository.delete(invoiceId);
  }
}
