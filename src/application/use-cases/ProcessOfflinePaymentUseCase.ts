import type { IInvoiceRepository } from "../../domain/repositories/IInvoiceRepository.js";
import type { IStudentRepository } from "../../domain/repositories/IStudentRepository.js";
import type { ISppTariffRepository } from "../../domain/repositories/ISppTariffRepository.js";
import type { IExtraEquipmentTariffRepository } from "../../domain/repositories/IExtraEquipmentTariffRepository.js";
import type { IFulldayTariffRepository } from "../../domain/repositories/IFulldayTariffRepository.js";
import type { IReRegistrationTariffRepository } from "../../domain/repositories/IReRegistrationTariffRepository.js";
import { InvoiceType, InvoiceStatus, CategoryType, PaymentMethod } from "../../domain/enums/index.js";
import { BadRequestError, ForbiddenError, NotFoundError } from "../../domain/errors/AppError.js";
import {
  calculateInvoiceFee,
  getCategoryNameForInvoiceType,
  isBeforeBillingStart,
  resolveExtraEquipmentLevel,
  resolveSchoolUnitCode,
} from "../../domain/services/FeeCalculationService.js";
import { normalizeOfflinePaymentMethod } from "../../domain/services/PaymentMethodHelper.js";

export interface ProcessOfflinePaymentInput {
  studentId?: number | undefined;
  studentNumber?: string | undefined;
  month: number;
  year: number;
  recordedById: number;
  user?: {
    id: number;
    role: string;
    schoolUnitId: number | null;
  } | undefined;
  invoiceType?: InvoiceType | undefined;
  paymentAmount?: number | undefined;
  paymentMethod?: PaymentMethod | string | undefined;
}

export class ProcessOfflinePaymentUseCase {
  constructor(
    private invoiceRepository: IInvoiceRepository,
    private studentRepository: IStudentRepository,
    private sppTariffRepository: ISppTariffRepository,
    private extraEquipmentTariffRepository?: IExtraEquipmentTariffRepository,
    private fulldayTariffRepository?: IFulldayTariffRepository,
    private reRegistrationTariffRepository?: IReRegistrationTariffRepository
  ) {}

  async execute(input: ProcessOfflinePaymentInput) {
    const {
      studentId,
      studentNumber,
      month,
      year,
      recordedById,
      user,
      invoiceType = InvoiceType.SPP,
      paymentAmount,
      paymentMethod: rawPaymentMethod,
    } = input;

    const paymentMethod = normalizeOfflinePaymentMethod(rawPaymentMethod);

    let student: any;
    if (studentId) {
      student = await this.studentRepository.findById(studentId);
    } else if (studentNumber) {
      student = await this.studentRepository.findByStudentNumber(studentNumber);
    }

    if (!student) {
      throw new NotFoundError("Gagal: Siswa tidak ditemukan");
    }

    const finalStudentId = student.id;

    if (user && (user.role as any) === "UNIT_ADMIN") {
      if (student.schoolUnitId !== user.schoolUnitId) {
        throw new ForbiddenError("Akses ditolak: Anda tidak memiliki otoritas untuk mengelola unit sekolah ini");
      }
    }

    const yearNum = Number(year);
    const monthNum = Number(month);

    if (isBeforeBillingStart(yearNum, monthNum, student.enrollmentYear)) {
      throw new BadRequestError(
        "Akses ditolak: Tagihan tidak tersedia untuk periode sebelum siswa terdaftar atau sebelum sistem dimulai (Juli 2026)"
      );
    }

    // 1. Validasi Eksistensi Invoice
    const existingInvoice = await this.invoiceRepository.findByUniqueComposite(
      finalStudentId,
      monthNum,
      yearNum,
      invoiceType
    );

    if (existingInvoice && existingInvoice.status === InvoiceStatus.PAID) {
      throw new BadRequestError(`Gagal: Tagihan ${invoiceType} siswa untuk bulan dan tahun tersebut sudah lunas`);
    }

    if (existingInvoice && existingInvoice.status === InvoiceStatus.VOID) {
      throw new BadRequestError(`Gagal: Tagihan ${invoiceType} ini sudah dibatalkan (VOID) dan tidak dapat dibayar`);
    }

    // 2. Kalkulasi & Snapshot Tarif Dasar melalui FeeCalculationService tunggal
    const tariff = await this.sppTariffRepository.findByUnitAndYear(
      student.schoolUnitId,
      student.enrollmentYear
    );

    if (!tariff) {
      throw new NotFoundError("Gagal: Master tarif SPP untuk angkatan siswa ini belum dikonfigurasi");
    }

    const unitCode = resolveSchoolUnitCode(student.schoolUnitId, student.schoolUnit?.name);
    const isPpdb = String(student.className || "").trim().toUpperCase() === "PPDB";

    let reRegistrationTariff = null;
    if (invoiceType === InvoiceType.DAFTAR_ULANG && this.reRegistrationTariffRepository) {
      reRegistrationTariff = await this.reRegistrationTariffRepository.findByUnitAndYear(
        student.schoolUnitId,
        student.enrollmentYear
      );
    }

    let extraEquipmentTariff = null;
    if (
      (invoiceType === InvoiceType.UANG_PERALATAN || invoiceType === InvoiceType.EKSTRAKURIKULER) &&
      this.extraEquipmentTariffRepository
    ) {
      const level = resolveExtraEquipmentLevel(unitCode, student.className, isPpdb);
      if (level) {
        extraEquipmentTariff = await this.extraEquipmentTariffRepository.findByUnitYearAndLevel(
          student.schoolUnitId,
          student.enrollmentYear,
          level
        );
      }
    }

    let fulldayTariff = null;
    if (
      invoiceType === InvoiceType.FULLDAY &&
      student.isFullday &&
      (unitCode === "KB" || unitCode === "RA") &&
      this.fulldayTariffRepository
    ) {
      fulldayTariff = await this.fulldayTariffRepository.findByUnitAndYear(
        student.schoolUnitId,
        student.enrollmentYear
      );
    }

    const { baseAmount, discountApplied, netAmount: totalInvoiceAmount } = calculateInvoiceFee({
      invoiceType,
      student: {
        schoolUnitId: student.schoolUnitId,
        schoolUnitName: student.schoolUnit?.name,
        className: student.className,
        enrollmentYear: student.enrollmentYear,
        discountAmount: student.discountAmount,
        discountEquipment: student.discountEquipment,
        discountExtracurricular: student.discountExtracurricular,
        registrationStatus: student.registrationStatus,
        isFullday: student.isFullday,
        sdExtracurriculars: student.sdExtracurriculars,
      },
      sppTariff: tariff,
      reRegistrationTariff,
      extraEquipmentTariff,
      fulldayTariff,
    });

    // Hitung total cicilan yang sudah dibayarkan (tanpa pernah mereset currentPaid ke 0)
    let currentPaid = 0;
    if (existingInvoice) {
      currentPaid = await this.invoiceRepository.getPaidAmount(existingInvoice.id);
    }

    const targetInvoiceAmount =
      existingInvoice && existingInvoice.status !== InvoiceStatus.PENDING
        ? existingInvoice.amount
        : totalInvoiceAmount;
    const remainingAmount = Math.max(0, targetInvoiceAmount - currentPaid);

    // Tentukan nominal transaksi pembayaran offline ini
    let paymentTxAmount = paymentAmount !== undefined ? paymentAmount : remainingAmount;
    if (paymentTxAmount > remainingAmount) {
      paymentTxAmount = remainingAmount;
    }

    if (paymentTxAmount <= 0) {
      throw new BadRequestError("Gagal: Nominal pembayaran tidak boleh nol atau negatif, atau tagihan sudah lunas");
    }

    // Tentukan status akhir invoice setelah pembayaran ini
    const totalPaidAfterTx = currentPaid + paymentTxAmount;
    const finalStatus = totalPaidAfterTx >= targetInvoiceAmount ? InvoiceStatus.PAID : InvoiceStatus.PENDING;

    let invoiceData: any;
    if (!existingInvoice) {
      invoiceData = {
        studentId: finalStudentId,
        invoiceType,
        month: monthNum,
        year: yearNum,
        baseAmount,
        discountApplied,
        amount: totalInvoiceAmount,
        status: finalStatus,
      };
    } else {
      invoiceData = {
        ...existingInvoice,
        status: finalStatus,
      };
      if (existingInvoice.status === InvoiceStatus.PENDING) {
        invoiceData.baseAmount = baseAmount;
        invoiceData.discountApplied = discountApplied;
        invoiceData.amount = totalInvoiceAmount;
      }
    }

    const categoryName = getCategoryNameForInvoiceType(invoiceType);
    const isTransfer = paymentMethod === PaymentMethod.TRANSFER;
    const transactionData = {
      type: CategoryType.INCOME,
      paymentMethod,
      amount: paymentTxAmount,
      description: `Pembayaran ${categoryName} offline ${isTransfer ? "transfer bank" : "tunai"} bulan ${monthNum} tahun ${yearNum} untuk siswa ${student.name}`,
      schoolUnitId: student.schoolUnitId,
      recordedById,
    };

    const result = await this.invoiceRepository.createOfflinePayment(
      invoiceData,
      transactionData,
      existingInvoice?.id
    );

    const invoiceAmount = result.invoice.amount ?? targetInvoiceAmount;
    const status = result.invoice.status ?? finalStatus;
    const totalPaid =
      status === InvoiceStatus.PAID
        ? invoiceAmount
        : Math.min(invoiceAmount, currentPaid + result.transaction.amount);
    const remainingAmountAfterTx =
      status === InvoiceStatus.PAID ? 0 : Math.max(0, invoiceAmount - totalPaid);

    return {
      invoiceId: result.invoice.id,
      studentId: result.invoice.studentId,
      invoiceType: result.invoice.invoiceType ?? invoiceType,
      month: result.invoice.month,
      year: result.invoice.year,
      amountPaid: result.transaction.amount,
      invoiceAmount,
      totalPaid,
      remainingAmount: remainingAmountAfterTx,
      status,
      paymentMethod,
      transactionId: result.transaction.id,
    };
  }
}
