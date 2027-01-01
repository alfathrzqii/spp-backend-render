import { BadRequestError, ConflictError, NotFoundError } from "../../domain/errors/AppError.js";
import type { IInvoiceRepository } from "../../domain/repositories/IInvoiceRepository.js";
import type { IStudentRepository } from "../../domain/repositories/IStudentRepository.js";
import type { ISppTariffRepository } from "../../domain/repositories/ISppTariffRepository.js";
import type { IReRegistrationTariffRepository } from "../../domain/repositories/IReRegistrationTariffRepository.js";
import type { IExtraEquipmentTariffRepository } from "../../domain/repositories/IExtraEquipmentTariffRepository.js";
import type { IFulldayTariffRepository } from "../../domain/repositories/IFulldayTariffRepository.js";
import type {
  CreatePaymentOrderInvoiceInput,
  IPaymentOrderRepository,
} from "../../domain/repositories/IPaymentOrderRepository.js";
import type { IPaymentGateway } from "../ports/IPaymentGateway.js";
import { InvoiceStatus, InvoiceType } from "../../domain/enums/index.js";
import {
  calculateInvoiceFee,
  getCategoryNameForInvoiceType,
  resolveExtraEquipmentLevel,
  resolveSchoolUnitCode,
} from "../../domain/services/FeeCalculationService.js";

export interface CreateOnlinePaymentItemDTO {
  month: number;
  year: number;
  invoiceType: InvoiceType;
}

export interface CreateOnlinePaymentDTO {
  studentNumber: string;
  paymentMethod: string;
  items: CreateOnlinePaymentItemDTO[];
  callbackUrl?: string | undefined;
}

export class CreateOnlinePaymentUseCase {
  constructor(
    private invoiceRepository: IInvoiceRepository,
    private studentRepository: IStudentRepository,
    private sppTariffRepository: ISppTariffRepository,
    private reRegistrationTariffRepository: IReRegistrationTariffRepository,
    private extraEquipmentTariffRepository: IExtraEquipmentTariffRepository,
    private fulldayTariffRepository: IFulldayTariffRepository,
    private paymentOrderRepository: IPaymentOrderRepository,
    private paymentGateway: IPaymentGateway,
    private generateOrderId: () => string = () => {
      const rand = Math.floor(Math.random() * 1_000_000)
        .toString(36)
        .toUpperCase()
        .padStart(4, "0");
      return `ALUSWAH-${Date.now()}-${rand}`;
    }
  ) {}

  async execute(dto: CreateOnlinePaymentDTO) {
    const { studentNumber, paymentMethod, items, callbackUrl } = dto;

    if (!studentNumber || !items || items.length === 0) {
      throw new BadRequestError("NIS siswa dan daftar item tagihan wajib diisi");
    }

    const student = await this.studentRepository.findByStudentNumberWithDetails(studentNumber);
    if (!student) {
      throw new NotFoundError("Siswa tidak ditemukan");
    }

    const sppTariff = await this.sppTariffRepository.findByUnitAndYear(
      student.schoolUnitId,
      student.enrollmentYear
    );
    if (!sppTariff) {
      throw new BadRequestError("Master tarif SPP untuk angkatan siswa ini belum dikonfigurasi");
    }

    const unitCode = resolveSchoolUnitCode(student.schoolUnitId, student.schoolUnit?.name);
    const isPpdb = student.className.trim().toUpperCase() === "PPDB";
    const extraLevel = resolveExtraEquipmentLevel(unitCode, student.className, isPpdb);

    const [reRegTariff, extraTariff, fulldayTariff] = await Promise.all([
      this.reRegistrationTariffRepository.findByUnitAndYear(
        student.schoolUnitId,
        student.enrollmentYear
      ),
      extraLevel
        ? this.extraEquipmentTariffRepository.findByUnitYearAndLevel(
            student.schoolUnitId,
            student.enrollmentYear,
            extraLevel
          )
        : Promise.resolve(null),
      student.isFullday && (unitCode === "KB" || unitCode === "RA")
        ? this.fulldayTariffRepository.findByUnitAndYear(
            student.schoolUnitId,
            student.enrollmentYear
          )
        : Promise.resolve(null),
    ]);

    // Deduplikasi item berdasarkan (invoiceType, year, month)
    const dedupMap = new Map<string, CreateOnlinePaymentItemDTO>();
    for (const item of items) {
      const key = `${item.invoiceType}-${item.year}-${item.month}`;
      if (!dedupMap.has(key)) {
        dedupMap.set(key, item);
      }
    }

    const resolvedItems: CreatePaymentOrderInvoiceInput[] = [];
    const lineItems: Array<{ name: string; price: number; quantity: number }> = [];
    let totalExpectedAmount = 0;

    for (const item of dedupMap.values()) {
      const existing = await this.invoiceRepository.findByUniqueComposite(
        student.id,
        item.month,
        item.year,
        item.invoiceType
      );

      if (existing?.status === InvoiceStatus.PAID) {
        throw new ConflictError(
          `Tagihan ${item.invoiceType} periode ${item.month}/${item.year} sudah lunas`
        );
      }
      if (existing?.status === InvoiceStatus.VOID) {
        throw new ConflictError(
          `Tagihan ${item.invoiceType} periode ${item.month}/${item.year} sudah dibatalkan (VOID)`
        );
      }

      const calculated = calculateInvoiceFee({
        invoiceType: item.invoiceType,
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
        sppTariff,
        reRegistrationTariff: reRegTariff,
        extraEquipmentTariff: extraTariff,
        fulldayTariff,
      });

      const alreadyPaid = existing
        ? await this.invoiceRepository.getPaidAmount(existing.id)
        : 0;
      const remaining = Math.max(0, calculated.netAmount - alreadyPaid);

      if (remaining <= 0) {
        throw new BadRequestError(
          `Tagihan ${item.invoiceType} periode ${item.month}/${item.year} tidak memiliki sisa pembayaran (> Rp 0)`
        );
      }

      resolvedItems.push({
        month: item.month,
        year: item.year,
        invoiceType: item.invoiceType,
        baseAmount: calculated.baseAmount,
        discountApplied: calculated.discountApplied,
        netInvoiceAmount: calculated.netAmount,
        amountToPay: remaining,
        existingInvoiceId: existing?.id,
      });

      const label = getCategoryNameForInvoiceType(item.invoiceType);
      lineItems.push({
        name: `${label} ${item.month}/${item.year}`,
        price: remaining,
        quantity: 1,
      });

      totalExpectedAmount += remaining;
    }

    if (totalExpectedAmount <= 0 || resolvedItems.length === 0) {
      throw new BadRequestError("Total nominal pembayaran online harus lebih besar dari Rp 0");
    }

    const orderId = this.generateOrderId();

    const gatewayRes = await this.paymentGateway.createPayment({
      orderId,
      amount: totalExpectedAmount,
      paymentMethod,
      customerName: student.parent?.name || student.name,
      customerEmail: student.parent?.email ?? null,
      customerPhone: student.parent?.phoneNumber ?? null,
      lineItems,
      callbackUrl,
    });

    const savedOrder = await this.paymentOrderRepository.createOrderWithPendingInvoices({
      orderId: gatewayRes.orderId || orderId,
      provider: gatewayRes.provider,
      studentId: student.id,
      paymentMethod,
      expectedAmount: totalExpectedAmount,
      paymentUrl: gatewayRes.paymentUrl ?? null,
      paymentCode: gatewayRes.paymentCode ?? null,
      gatewayRefId: gatewayRes.gatewayRefId ?? null,
      expiredAt: gatewayRes.expiredAt ?? null,
      items: resolvedItems,
    });

    return {
      orderId: savedOrder.orderId,
      provider: savedOrder.provider,
      status: savedOrder.status,
      expectedAmount: savedOrder.expectedAmount,
      paymentMethod: savedOrder.paymentMethod,
      paymentUrl: savedOrder.paymentUrl,
      paymentCode: savedOrder.paymentCode,
      expiredAt: savedOrder.expiredAt,
      items: savedOrder.items,
    };
  }
}
