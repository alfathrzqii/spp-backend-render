import type { IInvoiceRepository } from "../../domain/repositories/IInvoiceRepository.js";
import type { IStudentRepository } from "../../domain/repositories/IStudentRepository.js";
import type { ISppTariffRepository } from "../../domain/repositories/ISppTariffRepository.js";
import type { IReRegistrationTariffRepository } from "../../domain/repositories/IReRegistrationTariffRepository.js";
import type { IExtraEquipmentTariffRepository } from "../../domain/repositories/IExtraEquipmentTariffRepository.js";
import type { IFulldayTariffRepository } from "../../domain/repositories/IFulldayTariffRepository.js";
import type { IPakasirService } from "../ports/IPakasirService.js";
import { InvoiceType, InvoiceStatus } from "../../domain/enums/index.js";
import { BadRequestError, NotFoundError } from "../../domain/errors/AppError.js";
import {
  calculateInvoiceFee,
  isBeforeBillingStart,
  resolveExtraEquipmentLevel,
  resolveSchoolUnitCode,
} from "../../domain/services/FeeCalculationService.js";

const ALLOWED_ONLINE_INVOICE_TYPES = new Set<string>(Object.values(InvoiceType));

export interface CreatePakasirTransactionInput {
  studentNumber: string;
  paymentMethod: string;
  invoices?: Array<{ month: number; year: number; invoiceType: string }> | undefined;
  month?: number | undefined;
  year?: number | undefined;
  invoiceType?: string | undefined;
}

export class CreatePakasirTransactionUseCase {
  constructor(
    private invoiceRepository: IInvoiceRepository,
    private studentRepository: IStudentRepository,
    private sppTariffRepository: ISppTariffRepository,
    private pakasirService: IPakasirService,
    private reRegistrationTariffRepository?: IReRegistrationTariffRepository,
    private extraEquipmentTariffRepository?: IExtraEquipmentTariffRepository,
    private fulldayTariffRepository?: IFulldayTariffRepository
  ) {}

  async execute(input: CreatePakasirTransactionInput) {
    const { studentNumber, paymentMethod } = input;

    if (!studentNumber || !paymentMethod) {
      throw new BadRequestError("Parameter tidak lengkap");
    }

    const student = await this.studentRepository.findByStudentNumberWithDetails(studentNumber);
    if (!student) {
      throw new NotFoundError("Siswa tidak ditemukan");
    }

    let rawItems: Array<{ month: number; year: number; invoiceType: string }> = [];
    if (Array.isArray(input.invoices) && input.invoices.length > 0) {
      rawItems = input.invoices;
    } else {
      if (!input.month || !input.year) {
        throw new BadRequestError("Parameter tidak lengkap");
      }
      rawItems = [
        {
          month: Number(input.month),
          year: Number(input.year),
          invoiceType: input.invoiceType || "SPP",
        },
      ];
    }

    // Deduplikasi dan validasi seluruh item checkout
    const seenKeys = new Set<string>();
    const invoiceItems: Array<{ month: number; year: number; invoiceType: InvoiceType }> = [];

    for (const raw of rawItems) {
      const itemMonth = Number(raw.month);
      const itemYear = Number(raw.year);
      const itemType = String(raw.invoiceType || "SPP").trim().toUpperCase();

      if (!Number.isInteger(itemMonth) || itemMonth < 1 || itemMonth > 12) {
        throw new BadRequestError(`Bulan tagihan tidak valid: ${raw.month}`);
      }
      if (!Number.isInteger(itemYear) || itemYear < 2000 || itemYear > 2100) {
        throw new BadRequestError(`Tahun tagihan tidak valid: ${raw.year}`);
      }
      if (!ALLOWED_ONLINE_INVOICE_TYPES.has(itemType)) {
        throw new BadRequestError(`Tipe tagihan tidak valid: ${itemType}`);
      }

      if (
        (itemType === InvoiceType.SPP || itemType === InvoiceType.FULLDAY) &&
        isBeforeBillingStart(itemYear, itemMonth, student.enrollmentYear)
      ) {
        throw new BadRequestError(
          "Akses ditolak: Tagihan tidak tersedia untuk periode sebelum siswa terdaftar atau sebelum sistem dimulai (Juli 2026)"
        );
      }

      const key = `${itemYear}-${itemMonth}-${itemType}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        invoiceItems.push({
          month: itemMonth,
          year: itemYear,
          invoiceType: itemType as InvoiceType,
        });
      }
    }

    const tariff = await this.sppTariffRepository.findByUnitAndYear(
      student.schoolUnitId,
      student.enrollmentYear
    );

    if (!tariff) {
      throw new BadRequestError("Gagal: Master tarif SPP untuk angkatan siswa ini belum dikonfigurasi");
    }

    const unitCode = resolveSchoolUnitCode(student.schoolUnitId, student.schoolUnit?.name);
    const isPpdb = String(student.className || "").trim().toUpperCase() === "PPDB";
    const extraLevel = resolveExtraEquipmentLevel(unitCode, student.className, isPpdb);

    // Preload master tarif tambahan sekali saja di luar loop
    const [reRegistrationTariff, extraEquipmentTariff, fulldayTariff] = await Promise.all([
      this.reRegistrationTariffRepository
        ? this.reRegistrationTariffRepository.findByUnitAndYear(student.schoolUnitId, student.enrollmentYear)
        : Promise.resolve(null),
      extraLevel && this.extraEquipmentTariffRepository
        ? this.extraEquipmentTariffRepository.findByUnitYearAndLevel(
            student.schoolUnitId,
            student.enrollmentYear,
            extraLevel
          )
        : Promise.resolve(null),
      student.isFullday && (unitCode === "KB" || unitCode === "RA") && this.fulldayTariffRepository
        ? this.fulldayTariffRepository.findByUnitAndYear(student.schoolUnitId, student.enrollmentYear)
        : Promise.resolve(null),
    ]);

    let totalAmountToPay = 0;
    const verifiedInvoices: Array<{
      month: number;
      year: number;
      invoiceType: InvoiceType;
      baseAmount: number;
      discountApplied: number;
      amountToPay: number;
      existingInvoiceId?: number | undefined;
    }> = [];

    for (const item of invoiceItems) {
      const { month: itemMonth, year: itemYear, invoiceType: itemType } = item;

      const existingInvoice = await this.invoiceRepository.findByUniqueComposite(
        student.id,
        itemMonth,
        itemYear,
        itemType
      );

      if (existingInvoice && existingInvoice.status === InvoiceStatus.PAID) {
        throw new BadRequestError(`Gagal: Tagihan ${itemType} siswa untuk periode tersebut sudah lunas`);
      }

      if (existingInvoice && existingInvoice.status === InvoiceStatus.VOID) {
        throw new BadRequestError(`Gagal: Tagihan ${itemType} untuk periode tersebut sudah dibatalkan (VOID)`);
      }

      const calculated = calculateInvoiceFee({
        invoiceType: itemType,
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

      const baseAmount = calculated.baseAmount;
      const discountApplied = calculated.discountApplied;
      const netInvoiceAmount = calculated.netAmount;

      const alreadyPaid = existingInvoice
        ? await this.invoiceRepository.getPaidAmount(existingInvoice.id)
        : 0;
      const remainingAmount = Math.max(0, netInvoiceAmount - alreadyPaid);

      if (remainingAmount <= 0) {
        throw new BadRequestError(
          `Gagal: Tagihan ${itemType} periode ${itemMonth}/${itemYear} memiliki nominal sisa Rp 0 dan tidak memerlukan pembayaran online`
        );
      }

      totalAmountToPay += remainingAmount;
      verifiedInvoices.push({
        month: itemMonth,
        year: itemYear,
        invoiceType: itemType,
        baseAmount,
        discountApplied,
        amountToPay: netInvoiceAmount,
        existingInvoiceId: existingInvoice?.id,
      });
    }

    const orderId = `BATCH-${student.studentNumber}-${Date.now()}`;
    const pakasirData = await this.pakasirService.createTransaction(
      paymentMethod,
      orderId,
      totalAmountToPay
    );

    await this.invoiceRepository.upsertPendingBatchInvoices(
      student.id,
      orderId,
      verifiedInvoices
    );

    return {
      orderId,
      amount: totalAmountToPay,
      payment: pakasirData.payment,
    };
  }
}
