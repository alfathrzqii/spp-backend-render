import type { IInvoiceRepository } from "../../domain/repositories/IInvoiceRepository.js";
import type { IStudentRepository } from "../../domain/repositories/IStudentRepository.js";
import type { ISppTariffRepository } from "../../domain/repositories/ISppTariffRepository.js";
import { InvoiceStatus, PaymentMethod } from "../../domain/enums/index.js";
import { BadRequestError, ForbiddenError, NotFoundError } from "../../domain/errors/AppError.js";
import { normalizeOfflinePaymentMethod } from "../../domain/services/PaymentMethodHelper.js";

export interface UpdateInvoiceStatusInput {
  invoiceId: number;
  status: InvoiceStatus;
  paymentMethod?: PaymentMethod | string | undefined;
  recordedById?: number | null | undefined;
  user: {
    id: number;
    role: string;
    schoolUnitId: number | null;
  };
}

export class UpdateInvoiceStatusUseCase {
  constructor(
    private invoiceRepository: IInvoiceRepository,
    private studentRepository: IStudentRepository,
    private sppTariffRepository?: ISppTariffRepository
  ) {}

  async execute(input: UpdateInvoiceStatusInput) {
    const { invoiceId, status, paymentMethod, recordedById, user } = input;

    if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
      throw new BadRequestError("ID tagihan tidak valid");
    }

    if (!status || (status !== InvoiceStatus.PAID && status !== InvoiceStatus.PENDING)) {
      throw new BadRequestError("Status tidak valid. Gunakan PAID atau PENDING.");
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
          "Akses ditolak: Anda tidak memiliki otoritas untuk mengubah tagihan unit sekolah lain"
        );
      }
    } else if (user.role !== "SUPER_ADMIN") {
      throw new ForbiddenError("Akses ditolak: Anda tidak memiliki otoritas untuk mengubah status tagihan");
    }

    const chosenMethod = normalizeOfflinePaymentMethod(paymentMethod);

    let categoryName = "SPP";
    if (invoice.invoiceType === "UANG_PENGEMBANGAN") categoryName = "Uang Pengembangan";
    else if (invoice.invoiceType === "DAFTAR_ULANG") categoryName = "Daftar Ulang";
    else if (invoice.invoiceType === "UANG_PERALATAN") categoryName = "Uang Peralatan";
    else if (invoice.invoiceType === "EKSTRAKURIKULER") categoryName = "Uang Ekstrakurikuler";
    else if (invoice.invoiceType === "SERAGAM") categoryName = "Uang Seragam";
    else if (invoice.invoiceType === "FULLDAY") categoryName = "Uang Fullday";

    const schoolUnitId = student.schoolUnitId;
    const studentName = student.name;

    let baseAmount = invoice.baseAmount;
    let discountApplied = invoice.discountApplied;
    let targetAmount = invoice.amount;

    if (this.sppTariffRepository && invoice.invoiceType === "SPP") {
      const tariff = await this.sppTariffRepository.findByUnitAndYear(
        student.schoolUnitId,
        student.enrollmentYear
      );
      if (tariff) {
        baseAmount = tariff.amount;
        discountApplied = Math.min(baseAmount, student.discountAmount || 0);
        targetAmount = Math.max(0, baseAmount - discountApplied);
      }
    } else if (invoice.invoiceType === "UANG_PERALATAN") {
      const disc = Math.min(baseAmount, student.discountEquipment || 0);
      discountApplied = disc;
      targetAmount = Math.max(0, baseAmount - disc);
    } else if (invoice.invoiceType === "EKSTRAKURIKULER") {
      const disc = Math.min(baseAmount, student.discountExtracurricular || 0);
      discountApplied = disc;
      targetAmount = Math.max(0, baseAmount - disc);
    }

    const updatedInvoice = await this.invoiceRepository.updateStatus(invoiceId, status, {
      paymentMethod: chosenMethod,
      amount: targetAmount,
      baseAmount,
      discountApplied,
      recordedById: recordedById ?? user.id,
      categoryName,
      description: `Pembaruan status lunas manual (${chosenMethod === PaymentMethod.TRANSFER ? "Transfer Bank" : "Tunai"}) oleh Admin SPP bulan ${invoice.month} tahun ${invoice.year} untuk siswa ${studentName}`,
      schoolUnitId,
    });

    return updatedInvoice;
  }
}
