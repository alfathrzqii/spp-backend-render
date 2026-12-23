import { BadRequestError, ForbiddenError, NotFoundError } from "../../domain/errors/AppError.js";
import type { IInvoiceRepository } from "../../domain/repositories/IInvoiceRepository.js";
import type { IStudentRepository } from "../../domain/repositories/IStudentRepository.js";
import type { ISppTariffRepository } from "../../domain/repositories/ISppTariffRepository.js";
import type { IExtraEquipmentTariffRepository } from "../../domain/repositories/IExtraEquipmentTariffRepository.js";
import type { IFulldayTariffRepository } from "../../domain/repositories/IFulldayTariffRepository.js";
import type { IReRegistrationTariffRepository } from "../../domain/repositories/IReRegistrationTariffRepository.js";
import type { IUserRepository } from "../../domain/repositories/IUserRepository.js";
import type { IPakasirService } from "../ports/IPakasirService.js";
import type { ILogger } from "../../domain/services/ILogger.js";
import {
  calculateInvoiceFee,
  getBillingStartMonth,
  resolveExtraEquipmentLevel,
  resolveSchoolUnitCode,
} from "../../domain/services/FeeCalculationService.js";

export interface GetStudentInvoicesDTO {
  user?: {
    id: number;
    role: string;
    schoolUnitId: number | null;
  } | undefined;
  studentNumber: string;
  year?: number | undefined;
}

export class GetStudentInvoicesUseCase {
  constructor(
    private invoiceRepository: IInvoiceRepository,
    private studentRepository: IStudentRepository,
    private sppTariffRepository: ISppTariffRepository,
    private extraEquipmentTariffRepository: IExtraEquipmentTariffRepository,
    private fulldayTariffRepository: IFulldayTariffRepository,
    private userRepository: IUserRepository,
    private pakasirService: IPakasirService,
    private logger: ILogger,
    private reRegistrationTariffRepository?: IReRegistrationTariffRepository
  ) {}

  async execute(dto: GetStudentInvoicesDTO) {
    const { user, studentNumber } = dto;
    const year = dto.year ?? new Date().getFullYear();

    if (!studentNumber) {
      throw new BadRequestError("NIS siswa harus disertakan");
    }

    const student = await this.studentRepository.findByStudentNumberWithDetails(studentNumber);

    if (!student) {
      throw new NotFoundError("Siswa tidak ditemukan");
    }

    // Role-based access control when authenticated
    if (user) {
      if ((user.role as any) === "PARENT") {
        if (student.parentId !== user.id) {
          throw new ForbiddenError("Akses ditolak: Anda hanya diizinkan melihat tagihan anak Anda sendiri");
        }
      } else if ((user.role as any) === "WALI_KELAS") {
        const dbUser = await this.userRepository.findById(user.id);
        const userClassName = dbUser?.className || null;

        if (
          student.schoolUnitId !== user.schoolUnitId ||
          student.className !== userClassName
        ) {
          throw new ForbiddenError("Akses ditolak: Anda hanya diizinkan melihat tagihan siswa kelas bimbingan Anda");
        }
      } else if ((user.role as any) === "UNIT_ADMIN") {
        if (student.schoolUnitId !== user.schoolUnitId) {
          throw new ForbiddenError("Akses ditolak: Anda hanya diizinkan melihat tagihan siswa unit sekolah Anda");
        }
      }
    }

    const tariff = await this.sppTariffRepository.findByUnitAndYear(
      student.schoolUnitId,
      student.enrollmentYear
    );

    if (!tariff) {
      throw new BadRequestError("Master tarif SPP untuk angkatan siswa ini belum dikonfigurasi");
    }

    // Auto-reconcile any pending Pakasir invoices only when online payment gateway is enabled
    if (process.env["ONLINE_PAYMENT_ENABLED"] === "true") {
      try {
        const pendingPakasir = await this.invoiceRepository.findPendingBatchByStudentId(student.id);

        if (pendingPakasir.length > 0) {
          const studentBatchMap = new Map<string, typeof pendingPakasir>();
          for (const inv of pendingPakasir) {
            const rawId = inv.midtransOrderId || "";
            const baseId = rawId.replace(/-\d+$/, "");
            if (!studentBatchMap.has(baseId)) studentBatchMap.set(baseId, []);
            studentBatchMap.get(baseId)!.push(inv);
          }

          for (const [baseOrderId, invs] of studentBatchMap.entries()) {
            const totalAmount = invs.reduce((sum, inv) => sum + inv.amount, 0);
            const checkData = await this.pakasirService.getTransactionDetail(baseOrderId, totalAmount);
            if (checkData?.transaction?.status === "completed") {
              await this.invoiceRepository.processPaidInvoicesOnline(invs, "Auto-Sync");
            }
          }
        }
      } catch (autoSyncErr) {
        this.logger.warn(
          `Auto-sync Pakasir for student ${studentNumber} skipped: ${
            autoSyncErr instanceof Error ? autoSyncErr.message : String(autoSyncErr)
          }`
        );
      }
    }

    // === LOGIKA PPDB (SISWA BARU / DAFTAR ULANG) ===
    if (student.className.toUpperCase() === "PPDB") {
      const dbInvoices = await this.invoiceRepository.findByStudentAndYearWithTransactions(
        student.id,
        undefined,
        [
          "UANG_PENGEMBANGAN",
          "DAFTAR_ULANG",
          "UANG_PERALATAN",
          "SPP",
          "EKSTRAKURIKULER",
          "SERAGAM",
          "FULLDAY",
        ] as any
      );

      const unitCode = resolveSchoolUnitCode(student.schoolUnitId, student.schoolUnit?.name);
      const isSd = unitCode === "SD";
      const extraLevel = resolveExtraEquipmentLevel(unitCode, student.className, true);

      const [reRegistrationTariff, extraEquipmentTariff, fulldayTariff] = await Promise.all([
        this.reRegistrationTariffRepository
          ? this.reRegistrationTariffRepository.findByUnitAndYear(
              student.schoolUnitId,
              student.enrollmentYear
            )
          : Promise.resolve(null),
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

      const studentSnapshot = {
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
      };

      const calcPpdb = (type: string) =>
        calculateInvoiceFee({
          invoiceType: type,
          student: studentSnapshot,
          sppTariff: tariff,
          reRegistrationTariff,
          extraEquipmentTariff,
          fulldayTariff,
        });

      const reregCalc = calcPpdb("DAFTAR_ULANG");
      const devCalc = calcPpdb("UANG_PENGEMBANGAN");
      const sppCalc = calcPpdb("SPP");
      const equipCalc = calcPpdb("UANG_PERALATAN");
      const extraCalc = calcPpdb("EKSTRAKURIKULER");
      const uniformCalc = calcPpdb("SERAGAM");
      const fulldayCalc = calcPpdb("FULLDAY");

      const feeTypes = isSd
        ? [
            { type: "DAFTAR_ULANG", base: reregCalc.baseAmount, net: reregCalc.netAmount, month: 7 },
            { type: "UANG_PENGEMBANGAN", base: devCalc.baseAmount, net: devCalc.netAmount, month: 7 },
            { type: "SPP", base: sppCalc.baseAmount, net: sppCalc.netAmount, month: 7 },
            ...(extraCalc.baseAmount > 0
              ? [{ type: "EKSTRAKURIKULER", base: extraCalc.baseAmount, net: extraCalc.netAmount, month: 7 }]
              : []),
          ]
        : [
            { type: "DAFTAR_ULANG", base: reregCalc.baseAmount, net: reregCalc.netAmount, month: 7 },
            { type: "UANG_PENGEMBANGAN", base: devCalc.baseAmount, net: devCalc.netAmount, month: 7 },
            { type: "SPP", base: sppCalc.baseAmount, net: sppCalc.netAmount, month: 7 },
            { type: "UANG_PERALATAN", base: equipCalc.baseAmount, net: equipCalc.netAmount, month: 7 },
            { type: "EKSTRAKURIKULER", base: extraCalc.baseAmount, net: extraCalc.netAmount, month: 7 },
            { type: "SERAGAM", base: uniformCalc.baseAmount, net: uniformCalc.netAmount, month: 7 },
            ...(fulldayCalc.baseAmount > 0
              ? [{ type: "FULLDAY", base: fulldayCalc.baseAmount, net: fulldayCalc.netAmount, month: 7 }]
              : []),
          ];

      const invoices: any[] = feeTypes.map((fee) => {
        const existing = dbInvoices.find((inv) => inv.invoiceType === fee.type && inv.month === fee.month);
        if (existing) {
          if (existing.status === "PENDING") {
            existing.baseAmount = fee.base;
            existing.discountApplied = fee.base - fee.net;
            existing.amount = fee.net;
          }
          return existing;
        }
        return {
          id: null,
          studentId: student.id,
          invoiceType: fee.type,
          month: fee.month,
          year: student.enrollmentYear,
          baseAmount: fee.base,
          discountApplied: fee.base - fee.net,
          amount: fee.net,
          status: "PENDING",
          midtransOrderId: null,
        };
      });

      return {
        invoices,
        allInvoices: dbInvoices,
        student: this.sanitizeStudentForCaller(student, user),
        isPpdb: true,
      };
    }

    // === LOGIKA SPP BULANAN (SISWA AKTIF) ===
    const baseAmount = tariff.amount;
    const discountApplied = Math.min(baseAmount, student.discountAmount);
    const netAmount = baseAmount - discountApplied;

    if (year < student.enrollmentYear) {
      return {
        invoices: [],
        allInvoices: [],
        student: this.sanitizeStudentForCaller(student, user),
        isPpdb: false,
      };
    }

    const dbInvoices = await this.invoiceRepository.findByStudentAndYearWithTransactions(
      student.id,
      year
    );

    const startMonth = getBillingStartMonth(year, student.enrollmentYear);

    const invoices: any[] = Array.from({ length: 12 - startMonth + 1 }, (_, i) => {
      const month = startMonth + i;
      const existing = dbInvoices.find(
        (inv) => inv.month === month && inv.invoiceType === ("SPP" as any)
      );
      if (existing) {
        // Hanya rekalkulasi tagihan PENDING (jangan menimpa tagihan PAID termasuk beasiswa 100% Rp 0,
        // dan jangan pernah menghapus riwayat cicilan existing.transactions)
        if (existing.status === "PENDING") {
          existing.baseAmount = baseAmount;
          existing.discountApplied = discountApplied;
          existing.amount = netAmount;
        }
        return existing;
      }
      return {
        id: null,
        studentId: student.id,
        invoiceType: "SPP",
        month,
        year,
        baseAmount,
        discountApplied,
        amount: netAmount,
        status: "PENDING",
        midtransOrderId: null,
      };
    });

    // Tagihan tahunan / sekali bayar bulan Juli (berlaku untuk setiap tahun >= enrollmentYear, tidak hanya saat startMonth === 7)
    const unitCode = resolveSchoolUnitCode(student.schoolUnitId, student.schoolUnit?.name);
    const isSd = unitCode === "SD";
    const extraLevel = resolveExtraEquipmentLevel(unitCode, student.className, false);

    const [reRegistrationTariff, extraEquipmentTariff, fulldayTariff] = await Promise.all([
      this.reRegistrationTariffRepository
        ? this.reRegistrationTariffRepository.findByUnitAndYear(
            student.schoolUnitId,
            student.enrollmentYear
          )
        : Promise.resolve(null),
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

    const studentSnapshot = {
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
    };

    const appendAnnualFee = (
      type: string,
      calculated: { baseAmount: number; discountApplied: number; netAmount: number }
    ) => {
      const existing = dbInvoices.find((inv) => inv.invoiceType === type && inv.month === 7);
      if (existing) {
        if (existing.status === "PENDING") {
          existing.baseAmount = calculated.baseAmount;
          existing.discountApplied = calculated.discountApplied;
          existing.amount = calculated.netAmount;
        }
        invoices.push(existing);
      } else if (calculated.baseAmount > 0) {
        invoices.push({
          id: null,
          studentId: student.id,
          invoiceType: type as any,
          month: 7,
          year,
          baseAmount: calculated.baseAmount,
          discountApplied: calculated.discountApplied,
          amount: calculated.netAmount,
          status: "PENDING" as any,
          midtransOrderId: null,
        });
      }
    };

    // 1. DAFTAR_ULANG (berlaku setiap tahun >= enrollmentYear, termasuk 2027+)
    appendAnnualFee(
      "DAFTAR_ULANG",
      calculateInvoiceFee({
        invoiceType: "DAFTAR_ULANG",
        student: studentSnapshot,
        sppTariff: tariff,
        reRegistrationTariff,
      })
    );

    // 2. UANG_PENGEMBANGAN (hanya tahun angkatan masuk)
    if (year === student.enrollmentYear) {
      appendAnnualFee(
        "UANG_PENGEMBANGAN",
        calculateInvoiceFee({
          invoiceType: "UANG_PENGEMBANGAN",
          student: studentSnapshot,
          sppTariff: tariff,
        })
      );
    }

    // 3. SERAGAM (hanya tahun angkatan masuk & non-SD)
    if (year === student.enrollmentYear && !isSd) {
      appendAnnualFee(
        "SERAGAM",
        calculateInvoiceFee({
          invoiceType: "SERAGAM",
          student: studentSnapshot,
          sppTariff: tariff,
        })
      );
    }

    // 4. UANG_PERALATAN (KB & RA, setiap tahun >= enrollmentYear)
    if (unitCode === "KB" || unitCode === "RA") {
      appendAnnualFee(
        "UANG_PERALATAN",
        calculateInvoiceFee({
          invoiceType: "UANG_PERALATAN",
          student: studentSnapshot,
          sppTariff: tariff,
          extraEquipmentTariff,
        })
      );
    }

    // 5. EKSTRAKURIKULER (KB/RA & SD, setiap tahun >= enrollmentYear)
    appendAnnualFee(
      "EKSTRAKURIKULER",
      calculateInvoiceFee({
        invoiceType: "EKSTRAKURIKULER",
        student: studentSnapshot,
        sppTariff: tariff,
        extraEquipmentTariff,
      })
    );

    // 6. FULLDAY (Bulanan untuk KB & RA jika student.isFullday aktif)
    if (student.isFullday && (unitCode === "KB" || unitCode === "RA") && fulldayTariff && fulldayTariff.monthlyFee > 0) {
      for (let m = startMonth; m <= 12; m++) {
        const existingFullday = dbInvoices.find(
          (inv) => inv.month === m && inv.invoiceType === ("FULLDAY" as any)
        );
        if (existingFullday) {
          if (existingFullday.status === "PENDING") {
            existingFullday.baseAmount = fulldayTariff.monthlyFee;
            existingFullday.discountApplied = 0;
            existingFullday.amount = fulldayTariff.monthlyFee;
          }
          invoices.push(existingFullday);
        } else {
          invoices.push({
            id: null,
            studentId: student.id,
            invoiceType: "FULLDAY" as any,
            month: m,
            year,
            baseAmount: fulldayTariff.monthlyFee,
            discountApplied: 0,
            amount: fulldayTariff.monthlyFee,
            status: "PENDING" as any,
            midtransOrderId: null,
          });
        }
      }
    }

    return {
      invoices,
      allInvoices: dbInvoices,
      student: this.sanitizeStudentForCaller(student, user),
      isPpdb: false,
    };
  }

  private sanitizeStudentForCaller<
    T extends {
      parent: {
        id: number;
        name: string;
        email: string;
        phoneNumber: string | null;
      } | null;
    }
  >(student: T, user: GetStudentInvoicesDTO["user"]) {
    if (user) {
      return student;
    }

    const maskPhoneNumber = (phone: string | null | undefined): string | null => {
      if (!phone) return null;
      const clean = phone.trim();
      if (clean.length <= 6) return "****";
      return clean.slice(0, 4) + "****" + clean.slice(-2);
    };

    const maskEmail = (email: string | null | undefined): string | null => {
      if (!email) return null;
      const atIndex = email.indexOf("@");
      if (atIndex <= 1) return "***" + email.slice(atIndex);
      return email.slice(0, 2) + "***" + email.slice(atIndex);
    };

    return {
      ...student,
      parent: student.parent
        ? {
            ...student.parent,
            phoneNumber: maskPhoneNumber(student.parent.phoneNumber),
            email: maskEmail(student.parent.email),
          }
        : null,
    };
  }
}
