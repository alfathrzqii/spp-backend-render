import type { IStudentRepository } from "../../domain/repositories/IStudentRepository.js";
import type { IInvoiceRepository } from "../../domain/repositories/IInvoiceRepository.js";
import type { ISppTariffRepository } from "../../domain/repositories/ISppTariffRepository.js";
import type { IExtraEquipmentTariffRepository } from "../../domain/repositories/IExtraEquipmentTariffRepository.js";
import type { IFulldayTariffRepository } from "../../domain/repositories/IFulldayTariffRepository.js";
import type { IUserRepository } from "../../domain/repositories/IUserRepository.js";
import type { IReRegistrationTariffRepository } from "../../domain/repositories/IReRegistrationTariffRepository.js";
import type { InvoiceType } from "../../domain/enums/index.js";
import type { SppTariff } from "../../domain/entities/SppTariff.js";
import { BadRequestError, ForbiddenError } from "../../domain/errors/AppError.js";

function getWibYearMonth(now: Date = new Date()): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  return {
    year: y ? Number.parseInt(y, 10) : now.getUTCFullYear(),
    month: m ? Number.parseInt(m, 10) : now.getUTCMonth() + 1,
  };
}

function resolveRaClassLevel(className: string): "A" | "B" {
  const tokens = (className || "")
    .trim()
    .toUpperCase()
    .split(/[\s\-_/().,]+/)
    .filter(Boolean);
  for (const token of tokens) {
    if (token === "B" || /^B\d+$/.test(token)) {
      return "B";
    }
  }
  return "A";
}

function pickSplitFee(
  newFee: number,
  promoFee: number,
  repeatFee: number,
  legacyFee: number,
  registrationStatus?: string
): number {
  const hasSplit = newFee > 0 || promoFee > 0 || repeatFee > 0;
  if (!hasSplit) return legacyFee;
  const status = (registrationStatus || "BARU").trim().toUpperCase();
  if (status === "NAIK_KELAS") return promoFee;
  if (status === "TINGGAL_KELAS") return repeatFee;
  return newFee;
}

export interface GetUnpaidInvoicesDTO {
  user: {
    id: number;
    role: string;
    schoolUnitId: number | null;
  };
  year?: number | undefined;
  upToMonth?: number | undefined;
  className?: string | undefined;
  schoolUnitId?: number | undefined;
  invoiceType?: string | undefined;
}

export class GetUnpaidInvoicesUseCase {
  constructor(
    private studentRepository: IStudentRepository,
    private invoiceRepository: IInvoiceRepository,
    private sppTariffRepository: ISppTariffRepository,
    private extraEquipmentTariffRepository: IExtraEquipmentTariffRepository,
    private fulldayTariffRepository: IFulldayTariffRepository,
    private userRepository: IUserRepository,
    private reRegistrationTariffRepository?: IReRegistrationTariffRepository
  ) {}

  async execute(dto: GetUnpaidInvoicesDTO) {
    const { user } = dto;
    const wibNow = getWibYearMonth();
    const year = dto.year ?? wibNow.year;
    const rawUpToMonth = dto.upToMonth ?? wibNow.month;

    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      throw new BadRequestError("Parameter year harus berupa tahun valid (2000-2100)");
    }
    if (!Number.isInteger(rawUpToMonth) || rawUpToMonth < 1 || rawUpToMonth > 12) {
      throw new BadRequestError("Parameter upToMonth harus berupa bulan valid (1-12)");
    }
    const upToMonth = rawUpToMonth;

    let filterSchoolUnitId: number | undefined;
    let filterClassName: string | undefined;
    let filterParentId: number | undefined;
    let notClassName: string | undefined;

    if ((user.role as any) === "WALI_KELAS") {
      const dbUser = await this.userRepository.findById(user.id);
      if (!dbUser || !dbUser.className || !dbUser.schoolUnitId) {
        throw new ForbiddenError("Akses ditolak: Akun Wali Kelas belum terikat pada unit sekolah dan kelas yang valid");
      }
      filterSchoolUnitId = dbUser.schoolUnitId;
      filterClassName = dbUser.className;
    } else if ((user.role as any) === "UNIT_ADMIN") {
      if (!user.schoolUnitId) {
        throw new ForbiddenError("Akses ditolak: Akun Unit Admin belum terikat pada unit sekolah yang valid");
      }
      filterSchoolUnitId = user.schoolUnitId;
      if (dto.className) {
        filterClassName = dto.className.trim();
      }
    } else if ((user.role as any) === "PARENT") {
      filterParentId = user.id;
    } else {
      if (dto.schoolUnitId && !isNaN(Number(dto.schoolUnitId))) {
        filterSchoolUnitId = Number(dto.schoolUnitId);
      }
      if (dto.className) {
        filterClassName = dto.className.trim();
      }
    }

    if (!dto.className) {
      notClassName = "PPDB";
    }

    const students = await this.studentRepository.findStudentsWithDetails({
      schoolUnitId: filterSchoolUnitId,
      className: filterClassName,
      parentId: filterParentId,
      notClassName,
      status: "ACTIVE",
    });

    if (students.length === 0) {
      return {
        invoiceType: ((dto.invoiceType as string) || "SPP").toUpperCase(),
        unpaidList: [],
        summary: {
          grandTotalUnpaidAmount: 0,
          grandTotalUnpaidMonthsCount: 0,
          totalStudentsCount: 0,
          totalStudentsUnpaidCount: 0,
        },
      };
    }

    const invoiceType = ((dto.invoiceType as string) || "SPP").toUpperCase() as InvoiceType;
    const studentIds = students.map((s) => s.id);
    const schoolUnitIds = Array.from(new Set(students.map((s) => s.schoolUnitId)));

    // Batch load SPP Tariffs
    const sppTariffs = await this.sppTariffRepository.findBySchoolUnitIds(schoolUnitIds);
    const tariffMap = new Map<string, SppTariff>();
    sppTariffs.forEach((t) => tariffMap.set(`${t.schoolUnitId}-${t.enrollmentYear}`, t));

    const unpaidList = [];

    if (invoiceType === "SPP") {
      // 1. SPP Bulanan - Batch query invoices
      const dbInvoices = await this.invoiceRepository.findInvoicesForUnpaidCalculation(
        studentIds,
        "SPP" as any,
        year,
        upToMonth
      );
      const studentInvoiceMap = new Map<string, typeof dbInvoices[0]>();
      dbInvoices.forEach((inv) => studentInvoiceMap.set(`${inv.studentId}-${inv.month}`, inv));

      for (const student of students) {
        const tariff = tariffMap.get(`${student.schoolUnitId}-${student.enrollmentYear}`);
        if (!tariff) continue;
        if (year < student.enrollmentYear) continue;

        const baseAmount = tariff.amount;
        const discountApplied = Math.min(baseAmount, student.discountAmount);
        const netAmount = Math.max(0, baseAmount - discountApplied);

        let totalUnpaidMonths = 0;
        let totalUnpaidAmount = 0;
        let totalPaidAmount = 0;
        let totalGrossAmount = 0;
        const unpaidMonthsList = [];

        let startMonth = 1;
        if (year === student.enrollmentYear) {
          startMonth = 7;
        } else if (year === 2026) {
          startMonth = 7;
        }

        for (let m = startMonth; m <= upToMonth; m++) {
          const inv = studentInvoiceMap.get(`${student.id}-${m}`);
          if (!inv) {
            if (netAmount > 0) {
              totalUnpaidMonths++;
              totalGrossAmount += netAmount;
              totalUnpaidAmount += netAmount;
              unpaidMonthsList.push({
                month: m,
                status: "PENDING",
                totalAmount: netAmount,
                unpaidAmount: netAmount,
              });
            }
          } else if ((inv.status as any) === "PAID" || (inv.status as any) === "VOID") {
            continue;
          } else {
            // Tangani PENDING (termasuk cicilan parsial yang tetap berstatus PENDING di DB)
            const paid = inv.transactions.reduce((sum, tx) => sum + (tx.amount || 0), 0);
            const effectiveAmount = (inv.status as any) === "PENDING" ? netAmount : inv.amount;
            const unpaidPart = Math.max(0, effectiveAmount - paid);
            if (unpaidPart > 0) {
              totalUnpaidMonths++;
              totalGrossAmount += effectiveAmount;
              totalPaidAmount += paid;
              totalUnpaidAmount += unpaidPart;
              unpaidMonthsList.push({
                month: m,
                status: paid > 0 ? "PARTIALLY_PAID" : "PENDING",
                totalAmount: effectiveAmount,
                unpaidAmount: unpaidPart,
              });
            }
          }
        }

        if (totalUnpaidMonths > 0) {
          unpaidList.push({
            id: student.id,
            studentNumber: student.studentNumber,
            name: student.name,
            className: student.className,
            schoolUnitId: student.schoolUnitId,
            schoolUnitName: student.schoolUnit.name,
            parentName: student.parent?.name || "-",
            parentPhoneNumber: student.parent?.phoneNumber || "-",
            parentEmail: student.parent?.email || null,
            invoiceType: "SPP",
            totalAmount: totalGrossAmount,
            paidAmount: totalPaidAmount,
            unpaidAmount: totalUnpaidAmount,
            status: unpaidMonthsList.some((m) => m.status === "PARTIALLY_PAID") ? "PARTIALLY_PAID" : "PENDING",
            unpaidMonths: unpaidMonthsList,
            totalUnpaidAmount,
            totalUnpaidCount: totalUnpaidMonths,
          });
        }
      }
    } else if (invoiceType === "FULLDAY") {
      // 2. FULLDAY Bulanan - Batch query tariffs & invoices
      const fulldayTariffs = await this.fulldayTariffRepository.findAll();
      const fulldayMap = new Map<string, number>();
      fulldayTariffs.forEach((ft) => fulldayMap.set(`${ft.schoolUnitId}-${ft.enrollmentYear}`, ft.monthlyFee));

      const dbInvoices = await this.invoiceRepository.findInvoicesForUnpaidCalculation(
        studentIds,
        "FULLDAY" as any,
        year,
        upToMonth
      );
      const studentInvoiceMap = new Map<string, typeof dbInvoices[0]>();
      dbInvoices.forEach((inv) => studentInvoiceMap.set(`${inv.studentId}-${inv.month}`, inv));

      for (const student of students) {
        if (!student.isFullday) continue;
        if (year < student.enrollmentYear) continue;

        let fulldayFee = 0;
        if (student.schoolUnitId === 1 || student.schoolUnitId === 2) {
          fulldayFee = fulldayMap.get(`${student.schoolUnitId}-${student.enrollmentYear}`) || 0;
        }

        if (fulldayFee <= 0) continue;

        let totalUnpaidMonths = 0;
        let totalUnpaidAmount = 0;
        let totalPaidAmount = 0;
        let totalGrossAmount = 0;
        const unpaidMonthsList = [];

        let startMonth = 1;
        if (year === student.enrollmentYear) {
          startMonth = 7;
        } else if (year === 2026) {
          startMonth = 7;
        }

        for (let m = startMonth; m <= upToMonth; m++) {
          const inv = studentInvoiceMap.get(`${student.id}-${m}`);
          if (!inv) {
            totalUnpaidMonths++;
            totalGrossAmount += fulldayFee;
            totalUnpaidAmount += fulldayFee;
            unpaidMonthsList.push({
              month: m,
              status: "PENDING",
              totalAmount: fulldayFee,
              unpaidAmount: fulldayFee,
            });
          } else if ((inv.status as any) === "PAID" || (inv.status as any) === "VOID") {
            continue;
          } else {
            const paid = inv.transactions.reduce((sum, tx) => sum + (tx.amount || 0), 0);
            const effectiveAmount = (inv.status as any) === "PENDING" ? fulldayFee : inv.amount;
            const unpaidPart = Math.max(0, effectiveAmount - paid);
            if (unpaidPart > 0) {
              totalUnpaidMonths++;
              totalGrossAmount += effectiveAmount;
              totalPaidAmount += paid;
              totalUnpaidAmount += unpaidPart;
              unpaidMonthsList.push({
                month: m,
                status: paid > 0 ? "PARTIALLY_PAID" : "PENDING",
                totalAmount: effectiveAmount,
                unpaidAmount: unpaidPart,
              });
            }
          }
        }

        if (totalUnpaidMonths > 0) {
          unpaidList.push({
            id: student.id,
            studentNumber: student.studentNumber,
            name: student.name,
            className: student.className,
            schoolUnitId: student.schoolUnitId,
            schoolUnitName: student.schoolUnit.name,
            parentName: student.parent?.name || "-",
            parentPhoneNumber: student.parent?.phoneNumber || "-",
            parentEmail: student.parent?.email || null,
            invoiceType: "FULLDAY",
            totalAmount: totalGrossAmount,
            paidAmount: totalPaidAmount,
            unpaidAmount: totalUnpaidAmount,
            status: unpaidMonthsList.some((m) => m.status === "PARTIALLY_PAID") ? "PARTIALLY_PAID" : "PENDING",
            unpaidMonths: unpaidMonthsList,
            totalUnpaidAmount,
            totalUnpaidCount: totalUnpaidMonths,
          });
        }
      }
    } else {
      // 3. Non-Monthly (Tagihan Tahunan Juli: UANG_PENGEMBANGAN, EKSTRAKURIKULER, DAFTAR_ULANG, UANG_PERALATAN, SERAGAM)
      // Jangan tandai tagihan tahunan bulan Juli sebagai menunggak sebelum bulan Juli pada tahun ajaran berjalan
      if (upToMonth < 7) {
        return {
          invoiceType,
          unpaidList: [],
          summary: {
            grandTotalUnpaidAmount: 0,
            grandTotalUnpaidMonthsCount: 0,
            totalStudentsCount: students.length,
            totalStudentsUnpaidCount: 0,
          },
        };
      }

      const [extraTariffs, reregTariffs] = await Promise.all([
        invoiceType === "UANG_PERALATAN" || invoiceType === "EKSTRAKURIKULER"
          ? this.extraEquipmentTariffRepository.findAll()
          : Promise.resolve([]),
        invoiceType === "DAFTAR_ULANG" && this.reRegistrationTariffRepository
          ? this.reRegistrationTariffRepository.findAll()
          : Promise.resolve([]),
      ]);

      const extraMap = new Map<string, typeof extraTariffs[0]>();
      extraTariffs.forEach((et) =>
        extraMap.set(`${et.schoolUnitId}-${et.enrollmentYear}-${et.level}`, et)
      );

      const reregMap = new Map<string, typeof reregTariffs[0]>();
      reregTariffs.forEach((rt) =>
        reregMap.set(`${rt.schoolUnitId}-${rt.enrollmentYear}`, rt)
      );

      // Batch query non-monthly invoices for all student IDs (group array per student-year agar tidak saling menimpa lintas bulan)
      const dbInvoices = await this.invoiceRepository.findInvoicesForUnpaidCalculation(
        studentIds,
        invoiceType
      );
      const studentInvoicesMap = new Map<string, typeof dbInvoices>();
      dbInvoices.forEach((inv) => {
        const key = `${inv.studentId}-${inv.year}`;
        const list = studentInvoicesMap.get(key) || [];
        list.push(inv);
        studentInvoicesMap.set(key, list);
      });

      for (const student of students) {
        const tariff = tariffMap.get(`${student.schoolUnitId}-${student.enrollmentYear}`);
        if (!tariff) continue;

        let baseAmount = 0;
        let discountApplied = 0;

        if (invoiceType === "UANG_PENGEMBANGAN") {
          if (year < student.enrollmentYear) continue;
          baseAmount = tariff.developmentFee || 0;
          discountApplied = 0;
        } else if (invoiceType === "DAFTAR_ULANG") {
          if (year < student.enrollmentYear) continue;
          const reregTariff = reregMap.get(`${student.schoolUnitId}-${student.enrollmentYear}`);
          if (reregTariff) {
            const regStatus = (student.registrationStatus || "BARU").trim().toUpperCase();
            baseAmount =
              regStatus === "NAIK_KELAS"
                ? reregTariff.promotionFee
                : regStatus === "TINGGAL_KELAS"
                ? reregTariff.repeatFee
                : reregTariff.newStudentFee;
          } else {
            baseAmount = tariff.reRegistrationFee || 0;
          }
          discountApplied = 0;
        } else if (invoiceType === "SERAGAM") {
          if (year < student.enrollmentYear) continue;
          baseAmount = student.schoolUnitId === 3 ? 0 : tariff.uniformFee || 0;
          discountApplied = 0;
        } else if (invoiceType === "UANG_PERALATAN") {
          if (year < student.enrollmentYear) continue;
          let equipFee = 0;
          if (student.schoolUnitId === 1 || student.schoolUnitId === 2) {
            const level = student.schoolUnitId === 1 ? "KB" : resolveRaClassLevel(student.className);
            const extraTariff = extraMap.get(
              `${student.schoolUnitId}-${student.enrollmentYear}-${level}`
            );
            if (extraTariff) {
              equipFee = pickSplitFee(
                extraTariff.equipmentFeeNew,
                extraTariff.equipmentFeePromotion,
                extraTariff.equipmentFeeRepeat,
                extraTariff.equipmentFee,
                student.registrationStatus
              );
            }
          }
          baseAmount = equipFee;
          discountApplied = Math.min(baseAmount, student.discountEquipment || 0);
        } else if (invoiceType === "EKSTRAKURIKULER") {
          if (year < student.enrollmentYear) continue;
          let extraFee = 0;
          if (student.schoolUnitId === 1 || student.schoolUnitId === 2) {
            const level = student.schoolUnitId === 1 ? "KB" : resolveRaClassLevel(student.className);
            const extraTariff = extraMap.get(
              `${student.schoolUnitId}-${student.enrollmentYear}-${level}`
            );
            if (extraTariff) {
              extraFee = pickSplitFee(
                extraTariff.extracurricularFeeNew,
                extraTariff.extracurricularFeePromotion,
                extraTariff.extracurricularFeeRepeat,
                extraTariff.extracurricularFee,
                student.registrationStatus
              );
            }
          } else if (student.schoolUnitId === 3) {
            if (student.sdExtracurriculars && student.sdExtracurriculars.length > 0) {
              extraFee = student.sdExtracurriculars.reduce(
                (sum: number, e: any) => sum + (e.fee || 0),
                0
              );
            }
          }
          baseAmount = extraFee;
          discountApplied = Math.min(baseAmount, student.discountExtracurricular || 0);
        }

        const netAmount = Math.max(0, baseAmount - discountApplied);
        if (netAmount <= 0) continue;

        const targetYear =
          invoiceType === "UANG_PENGEMBANGAN" || invoiceType === "SERAGAM"
            ? student.enrollmentYear
            : year;

        const matchingInvoices = studentInvoicesMap.get(`${student.id}-${targetYear}`) || [];

        // Kecualikan jika sudah ada invoice berstatus PAID atau VOID
        if (matchingInvoices.some((inv) => (inv.status as any) === "PAID" || (inv.status as any) === "VOID")) {
          continue;
        }

        const paidAmount = matchingInvoices.reduce(
          (total, inv) => total + inv.transactions.reduce((sum, tx) => sum + (tx.amount || 0), 0),
          0
        );

        const unpaidAmount = Math.max(0, netAmount - paidAmount);
        if (unpaidAmount > 0) {
          const status = paidAmount > 0 ? "PARTIALLY_PAID" : "PENDING";
          unpaidList.push({
            id: student.id,
            studentNumber: student.studentNumber,
            name: student.name,
            className: student.className,
            schoolUnitId: student.schoolUnitId,
            schoolUnitName: student.schoolUnit.name,
            parentName: student.parent?.name || "-",
            parentPhoneNumber: student.parent?.phoneNumber || "-",
            parentEmail: student.parent?.email || null,
            invoiceType,
            baseAmount,
            discountApplied,
            totalAmount: netAmount,
            paidAmount,
            unpaidAmount,
            status,
            unpaidMonths: [],
            totalUnpaidAmount: unpaidAmount,
            totalUnpaidCount: 1,
          });
        }
      }
    }

    let grandTotalUnpaidAmount = 0;
    let grandTotalUnpaidMonthsCount = 0;
    let totalStudentsUnpaidCount = 0;

    for (const item of unpaidList) {
      grandTotalUnpaidAmount += item.totalUnpaidAmount;
      grandTotalUnpaidMonthsCount += item.unpaidMonths.length;
      totalStudentsUnpaidCount++;
    }

    const summary = {
      grandTotalUnpaidAmount,
      grandTotalUnpaidMonthsCount,
      totalStudentsCount: students.length,
      totalStudentsUnpaidCount,
    };

    return {
      invoiceType,
      unpaidList,
      summary,
    };
  }
}
