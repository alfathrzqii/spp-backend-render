import {
  Prisma,
  CategoryType as PrismaCategoryType,
  InvoiceStatus as PrismaInvoiceStatus,
  InvoiceType as PrismaInvoiceType,
  PaymentMethod as PrismaPaymentMethod,
} from "../../generated/prisma/client.js";
import type {
  Invoice as PrismaInvoiceRecord,
  Transaction as PrismaTransactionRecord,
} from "../../generated/prisma/client.js";
import type {
  InvoiceStatus,
  InvoiceType,
  CategoryType,
  PaymentMethod,
} from "../../domain/enums/index.js";
import type {
  IInvoiceRepository,
  InvoiceWithDetailsDTO,
  BatchInvoiceItemDTO,
} from "../../domain/repositories/IInvoiceRepository.js";
import { Invoice } from "../../domain/entities/Invoice.js";
import { Transaction } from "../../domain/entities/Transaction.js";
import { BadRequestError } from "../../domain/errors/AppError.js";
import prisma from "./prisma.js";

function mapCategoryNameForInvoiceType(invoiceType: string): string {
  switch (invoiceType) {
    case "UANG_PENGEMBANGAN":
      return "Uang Pengembangan";
    case "DAFTAR_ULANG":
      return "Daftar Ulang";
    case "UANG_PERALATAN":
      return "Uang Peralatan";
    case "EKSTRAKURIKULER":
      return "Uang Ekstrakurikuler";
    case "SERAGAM":
      return "Uang Seragam";
    case "FULLDAY":
      return "Uang Fullday";
    case "KEGIATAN":
      return "Uang Kegiatan";
    case "LAINNYA":
      return "Lain-lain";
    default:
      return "SPP";
  }
}

export class PrismaInvoiceRepository implements IInvoiceRepository {
  private prisma = prisma;

  private mapToDomain(inv: PrismaInvoiceRecord): Invoice {
    return new Invoice(
      inv.id,
      inv.studentId,
      inv.invoiceType as InvoiceType,
      inv.month,
      inv.year,
      inv.baseAmount,
      inv.discountApplied,
      inv.amount,
      inv.status as InvoiceStatus,
      inv.midtransOrderId
    );
  }

  private mapTransactionToDomain(tx: PrismaTransactionRecord): Transaction {
    return new Transaction(
      tx.id,
      tx.date,
      tx.type as CategoryType,
      tx.categoryId,
      tx.paymentMethod as PaymentMethod,
      Number(tx.amount),
      tx.schoolUnitId,
      tx.invoiceId,
      tx.description,
      tx.recordedById
    );
  }

  private mapToBatchItemDTO(
    inv: PrismaInvoiceRecord & {
      student: {
        id: number;
        name: string;
        studentNumber: string;
        schoolUnitId: number;
      } | null;
    }
  ): BatchInvoiceItemDTO {
    return {
      id: inv.id,
      studentId: inv.studentId,
      invoiceType: inv.invoiceType as InvoiceType,
      month: inv.month,
      year: inv.year,
      baseAmount: inv.baseAmount,
      discountApplied: inv.discountApplied,
      amount: inv.amount,
      status: inv.status as InvoiceStatus,
      midtransOrderId: inv.midtransOrderId,
      student: inv.student,
    };
  }

  async findByUniqueComposite(
    studentId: number,
    month: number,
    year: number,
    invoiceType: InvoiceType
  ): Promise<Invoice | null> {
    const inv = await this.prisma.invoice.findUnique({
      where: {
        uq_student_billing_period: {
          studentId,
          month,
          year,
          invoiceType: invoiceType as PrismaInvoiceType,
        },
      },
    });

    if (!inv) return null;
    return this.mapToDomain(inv);
  }

  async createOfflinePayment(
    invoiceData: {
      studentId: number;
      invoiceType: InvoiceType;
      month: number;
      year: number;
      baseAmount: number;
      discountApplied: number;
      amount: number;
      status: InvoiceStatus;
    },
    transactionData: {
      type: CategoryType;
      categoryId?: number | undefined;
      paymentMethod: PaymentMethod;
      amount: number;
      description: string;
      schoolUnitId: number;
      recordedById: number;
    },
    existingInvoiceId?: number
  ): Promise<{ invoice: Invoice; transaction: Transaction }> {
    return await this.prisma.$transaction(async (tx) => {
      let rawInvoice: PrismaInvoiceRecord;
      let finalTxAmount = transactionData.amount;

      if (existingInvoiceId) {
        // Kunci baris invoice (SELECT ... FOR UPDATE) agar klik ganda tidak memicu double-payment TOCTOU
        const lockedRows = await tx.$queryRaw<
          Array<{ id: number; status: string; amount: number }>
        >`
          SELECT id, status::text AS status, amount
          FROM invoices
          WHERE id = ${existingInvoiceId}
          FOR UPDATE
        `;
        const locked = lockedRows[0];
        if (!locked) {
          throw new BadRequestError("Gagal: Tagihan tidak ditemukan");
        }
        if (locked.status === "PAID") {
          throw new BadRequestError("Gagal: Tagihan ini sudah lunas (PAID)");
        }
        if (locked.status === "VOID") {
          throw new BadRequestError("Gagal: Tagihan ini sudah dibatalkan (VOID)");
        }

        const paidAgg = await tx.transaction.aggregate({
          where: { invoiceId: existingInvoiceId, type: PrismaCategoryType.INCOME },
          _sum: { amount: true },
        });
        const existingPaidSum = Number(paidAgg._sum.amount || 0);
        const targetAmount = invoiceData.amount;
        const remaining = Math.max(0, targetAmount - existingPaidSum);

        if (remaining <= 0) {
          throw new BadRequestError("Gagal: Tagihan ini sudah terbayar penuh");
        }

        finalTxAmount = Math.min(transactionData.amount, remaining);
        if (finalTxAmount <= 0) {
          throw new BadRequestError("Gagal: Nominal pembayaran tidak valid");
        }

        const atomicStatus =
          existingPaidSum + finalTxAmount >= targetAmount
            ? PrismaInvoiceStatus.PAID
            : PrismaInvoiceStatus.PENDING;

        // Simpan juga hasil rekalkulasi baseAmount, discountApplied, dan amount pada invoice PENDING
        rawInvoice = await tx.invoice.update({
          where: { id: existingInvoiceId },
          data: {
            status: atomicStatus,
            baseAmount: invoiceData.baseAmount,
            discountApplied: invoiceData.discountApplied,
            amount: targetAmount,
          },
        });
      } else {
        try {
          rawInvoice = await tx.invoice.create({
            data: {
              studentId: invoiceData.studentId,
              invoiceType: invoiceData.invoiceType as PrismaInvoiceType,
              month: invoiceData.month,
              year: invoiceData.year,
              baseAmount: invoiceData.baseAmount,
              discountApplied: invoiceData.discountApplied,
              amount: invoiceData.amount,
              status: invoiceData.status as PrismaInvoiceStatus,
            },
          });
        } catch (err: unknown) {
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
            throw new BadRequestError(
              "Tagihan untuk periode ini sedang diproses secara bersamaan atau sudah tercatat. Silakan muat ulang dan coba lagi."
            );
          }
          throw err;
        }
      }

      // Ensure appropriate income category exists in database to prevent FK constraint violation
      const categoryName = mapCategoryNameForInvoiceType(invoiceData.invoiceType);

      let categoryId = transactionData.categoryId;
      if (!categoryId) {
        let category = await tx.category.findFirst({
          where: {
            name: { equals: categoryName, mode: "insensitive" },
            type: PrismaCategoryType.INCOME,
          },
        });

        if (!category) {
          category = await tx.category.create({
            data: {
              name: categoryName,
              type: PrismaCategoryType.INCOME,
              schoolUnitId: null,
            },
          });
        }
        categoryId = category.id;
      }

      const transaction = await tx.transaction.create({
        data: {
          type: transactionData.type as PrismaCategoryType,
          paymentMethod: transactionData.paymentMethod as PrismaPaymentMethod,
          amount: finalTxAmount,
          description: transactionData.description,
          schoolUnitId: transactionData.schoolUnitId,
          recordedById: transactionData.recordedById,
          categoryId,
          invoiceId: rawInvoice.id,
        },
      });

      return {
        invoice: this.mapToDomain(rawInvoice),
        transaction: this.mapTransactionToDomain(transaction),
      };
    });
  }

  async findById(id: number): Promise<Invoice | null> {
    const inv = await this.prisma.invoice.findUnique({
      where: { id },
    });

    if (!inv) return null;
    return this.mapToDomain(inv);
  }

  async findAll(filter?: {
    schoolUnitId?: number | undefined;
    className?: string | undefined;
    status?: InvoiceStatus | undefined;
    month?: number | undefined;
    year?: number | undefined;
    search?: string | undefined;
    invoiceType?: InvoiceType | undefined;
    skip?: number | undefined;
    take?: number | undefined;
  }): Promise<{ invoices: InvoiceWithDetailsDTO[]; total: number }> {
    const studentWhere: Prisma.StudentWhereInput = {};

    if (filter?.schoolUnitId) {
      studentWhere.schoolUnitId = filter.schoolUnitId;
    }

    if (filter?.className) {
      studentWhere.className = filter.className;
    }

    if (filter?.search) {
      studentWhere.OR = [
        { name: { contains: filter.search, mode: "insensitive" } },
        { studentNumber: { contains: filter.search } },
      ];
    }

    const where: Prisma.InvoiceWhereInput = {};
    if (Object.keys(studentWhere).length > 0) {
      where.student = studentWhere;
    }

    if (filter?.invoiceType) {
      where.invoiceType = filter.invoiceType as PrismaInvoiceType;
    }

    if (filter?.status) {
      where.status = filter.status as PrismaInvoiceStatus;
    }

    if (filter?.month) {
      where.month = filter.month;
    }

    if (filter?.year) {
      where.year = filter.year;
    }

    const skip = filter?.skip ?? 0;
    const take = filter?.take ?? 50;

    const [invoices, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where,
        include: {
          student: {
            include: {
              parent: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                  phoneNumber: true,
                },
              },
            },
          },
          transactions: true,
        },
        orderBy: [{ year: "desc" }, { month: "desc" }, { id: "desc" }],
        skip,
        take,
      }),
      this.prisma.invoice.count({ where }),
    ]);

    const serializedInvoices: InvoiceWithDetailsDTO[] = invoices.map((inv) => ({
      id: inv.id,
      studentId: inv.studentId,
      invoiceType: inv.invoiceType as InvoiceType,
      month: inv.month,
      year: inv.year,
      baseAmount: inv.baseAmount,
      discountApplied: inv.discountApplied,
      amount: inv.amount,
      status: inv.status as InvoiceStatus,
      midtransOrderId: inv.midtransOrderId,
      student: inv.student
        ? {
            id: inv.student.id,
            studentNumber: inv.student.studentNumber,
            name: inv.student.name,
            className: inv.student.className,
            schoolUnitId: inv.student.schoolUnitId,
            enrollmentYear: inv.student.enrollmentYear,
            discountAmount: inv.student.discountAmount,
            status: inv.student.status,
            parent: inv.student.parent,
          }
        : null,
      transactions: inv.transactions.map((tx) => ({
        id: tx.id,
        date: tx.date,
        type: tx.type,
        amount: Number(tx.amount),
        paymentMethod: tx.paymentMethod,
        description: tx.description,
      })),
    }));

    return { invoices: serializedInvoices, total };
  }

  async getPaidAmount(invoiceId: number): Promise<number> {
    const txSum = await this.prisma.transaction.aggregate({
      where: { invoiceId, type: PrismaCategoryType.INCOME },
      _sum: { amount: true },
    });
    return Number(txSum._sum.amount || 0);
  }

  async updateStatus(
    id: number,
    status: InvoiceStatus,
    paymentDetails?: {
      paymentMethod: PaymentMethod;
      amount?: number | undefined;
      baseAmount?: number | undefined;
      discountApplied?: number | undefined;
      recordedById?: number | null | undefined;
      categoryName: string;
      description: string;
      schoolUnitId: number;
    }
  ): Promise<Invoice> {
    return await this.prisma.$transaction(async (tx) => {
      // Kunci baris invoice agar pembaruan status dan transaksi kas bersifat atomik
      const lockedRows = await tx.$queryRaw<Array<{ id: number; status: string }>>`
        SELECT id, status::text AS status
        FROM invoices
        WHERE id = ${id}
        FOR UPDATE
      `;
      if (!lockedRows[0]) {
        throw new BadRequestError("Tagihan tidak ditemukan");
      }

      const updateData: Prisma.InvoiceUpdateInput = {
        status: status as PrismaInvoiceStatus,
      };
      if (paymentDetails?.amount !== undefined) {
        updateData.amount = paymentDetails.amount;
      }
      if (paymentDetails?.baseAmount !== undefined) {
        updateData.baseAmount = paymentDetails.baseAmount;
      }
      if (paymentDetails?.discountApplied !== undefined) {
        updateData.discountApplied = paymentDetails.discountApplied;
      }

      const updated = await tx.invoice.update({
        where: { id },
        data: updateData,
      });

      if (status === "PENDING") {
        await tx.transaction.deleteMany({
          where: { invoiceId: id },
        });
      } else if (status === "PAID" && paymentDetails) {
        // Hitung total cicilan INCOME yang sudah dibukukan, lalu buat transaksi pelunasan HANYA sebesar selisihnya
        // agar riwayat cicilan historis tidak berubah dan tidak muncul phantom income.
        const paidAgg = await tx.transaction.aggregate({
          where: { invoiceId: id, type: PrismaCategoryType.INCOME },
          _sum: { amount: true },
        });
        const existingPaidSum = Number(paidAgg._sum.amount || 0);
        const targetAmount = paymentDetails.amount ?? updated.amount;
        const remainingToBook = Math.max(0, targetAmount - existingPaidSum);

        if (remainingToBook > 0) {
          let category = await tx.category.findFirst({
            where: {
              name: { equals: paymentDetails.categoryName, mode: "insensitive" },
              type: PrismaCategoryType.INCOME,
            },
          });

          if (!category) {
            category = await tx.category.create({
              data: {
                name: paymentDetails.categoryName,
                type: PrismaCategoryType.INCOME,
                schoolUnitId: null,
              },
            });
          }

          await tx.transaction.create({
            data: {
              type: PrismaCategoryType.INCOME,
              categoryId: category.id,
              paymentMethod: paymentDetails.paymentMethod as PrismaPaymentMethod,
              amount: remainingToBook,
              description: paymentDetails.description,
              schoolUnitId: paymentDetails.schoolUnitId,
              recordedById: paymentDetails.recordedById ?? null,
              invoiceId: id,
            },
          });
        }
      }

      return this.mapToDomain(updated);
    });
  }

  async delete(id: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<Array<{ id: number; status: string }>>`
        SELECT id, status::text AS status
        FROM invoices
        WHERE id = ${id}
        FOR UPDATE
      `;
      const invoice = lockedRows[0];

      if (!invoice) return;

      if (invoice.status === "PAID") {
        throw new BadRequestError(
          "Tidak dapat menghapus tagihan yang sudah berstatus LUNAS (PAID). Silakan ubah status menjadi Belum Lunas terlebih dahulu jika ingin menghapus."
        );
      }

      // Hapus transaksi kasir terkait sebelum menghapus invoice secara atomik
      await tx.transaction.deleteMany({
        where: { invoiceId: id },
      });

      await tx.invoice.delete({
        where: { id },
      });
    });
  }

  async findByOrderIdPrefix(orderIdPrefix: string): Promise<BatchInvoiceItemDTO[]> {
    const invoices = await this.prisma.invoice.findMany({
      where: {
        midtransOrderId: {
          startsWith: orderIdPrefix,
        },
      },
      include: {
        student: {
          select: { id: true, name: true, schoolUnitId: true, studentNumber: true },
        },
      },
    });
    return invoices.map((inv) => this.mapToBatchItemDTO(inv));
  }

  async findPendingBatchInvoices(filter?: {
    studentNumber?: string | undefined;
    schoolUnitId?: number | undefined;
    parentId?: number | undefined;
  }): Promise<BatchInvoiceItemDTO[]> {
    const where: Prisma.InvoiceWhereInput = {
      status: PrismaInvoiceStatus.PENDING,
      midtransOrderId: {
        not: null,
        startsWith: "BATCH-",
      },
    };

    const studentWhere: Prisma.StudentWhereInput = {};
    if (filter?.studentNumber) {
      studentWhere.studentNumber = filter.studentNumber;
    }
    if (filter?.schoolUnitId) {
      studentWhere.schoolUnitId = filter.schoolUnitId;
    }
    if (filter?.parentId) {
      studentWhere.parentId = filter.parentId;
    }
    if (Object.keys(studentWhere).length > 0) {
      where.student = studentWhere;
    }

    const invoices = await this.prisma.invoice.findMany({
      where,
      include: {
        student: {
          select: { id: true, name: true, studentNumber: true, schoolUnitId: true },
        },
      },
    });
    return invoices.map((inv) => this.mapToBatchItemDTO(inv));
  }

  async upsertPendingBatchInvoices(
    studentId: number,
    baseOrderId: string,
    items: Array<{
      month: number;
      year: number;
      invoiceType: InvoiceType;
      baseAmount: number;
      discountApplied: number;
      amountToPay: number;
      existingInvoiceId?: number | undefined;
    }>
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      let index = 0;
      for (const item of items) {
        const uniqueOrderId = `${baseOrderId}-${index++}`;

        if (item.existingInvoiceId) {
          await tx.invoice.update({
            where: { id: item.existingInvoiceId },
            data: {
              midtransOrderId: uniqueOrderId,
              baseAmount: item.baseAmount,
              discountApplied: item.discountApplied,
              amount: item.amountToPay,
            },
          });
        } else {
          await tx.invoice.create({
            data: {
              studentId,
              invoiceType: item.invoiceType as PrismaInvoiceType,
              month: item.month,
              year: item.year,
              baseAmount: item.baseAmount,
              discountApplied: item.discountApplied,
              amount: item.amountToPay,
              status: PrismaInvoiceStatus.PENDING,
              midtransOrderId: uniqueOrderId,
            },
          });
        }
      }
    });
  }

  async processPaidInvoicesOnline(
    invoices: BatchInvoiceItemDTO[],
    source: string,
    paymentMethod: PaymentMethod = "MIDTRANS"
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const categoryIdCache = new Map<string, number>();

      for (const invoice of invoices) {
        // Kunci baris invoice dan baca status terbaru di dalam transaksi agar webhook + polling paralel idempoten
        const lockedRows = await tx.$queryRaw<
          Array<{
            id: number;
            status: string;
            amount: number;
            month: number;
            year: number;
            invoice_type: string;
          }>
        >`
          SELECT id, status::text AS status, amount, month, year, invoice_type::text AS invoice_type
          FROM invoices
          WHERE id = ${invoice.id}
          FOR UPDATE
        `;
        const fresh = lockedRows[0];
        if (!fresh || fresh.status === "PAID" || fresh.status === "VOID") {
          continue;
        }

        const freshWithStudent = await tx.invoice.findUnique({
          where: { id: fresh.id },
          include: {
            student: {
              select: { name: true, schoolUnitId: true },
            },
          },
        });
        if (!freshWithStudent || !freshWithStudent.student) {
          continue;
        }

        const paidAgg = await tx.transaction.aggregate({
          where: { invoiceId: fresh.id, type: PrismaCategoryType.INCOME },
          _sum: { amount: true },
        });
        const existingPaidSum = Number(paidAgg._sum.amount || 0);
        const remainingToBook = Math.max(0, fresh.amount - existingPaidSum);

        await tx.invoice.update({
          where: { id: fresh.id },
          data: {
            status: PrismaInvoiceStatus.PAID,
          },
        });

        if (remainingToBook > 0) {
          const categoryName = mapCategoryNameForInvoiceType(fresh.invoice_type);

          let categoryId = categoryIdCache.get(categoryName);
          if (categoryId === undefined) {
            let category = await tx.category.findFirst({
              where: {
                name: { equals: categoryName, mode: "insensitive" },
                type: PrismaCategoryType.INCOME,
              },
            });
            if (!category) {
              category = await tx.category.create({
                data: {
                  name: categoryName,
                  type: PrismaCategoryType.INCOME,
                  schoolUnitId: null,
                },
              });
            }
            categoryId = category.id;
            categoryIdCache.set(categoryName, categoryId);
          }

          await tx.transaction.create({
            data: {
              type: PrismaCategoryType.INCOME,
              categoryId,
              paymentMethod: paymentMethod as PrismaPaymentMethod,
              amount: remainingToBook,
              description: `Pembayaran ${categoryName} online (${source}) bulan ${fresh.month} tahun ${fresh.year} untuk siswa ${freshWithStudent.student.name}`,
              schoolUnitId: freshWithStudent.student.schoolUnitId,
              recordedById: null,
              invoiceId: fresh.id,
            },
          });
        }
      }
    });
  }

  async deletePendingByStudentId(studentId: number): Promise<void> {
    // Hanya hapus tagihan PENDING yang belum memiliki riwayat transaksi cicilan
    // agar transaksi cicilan tidak menjadi yatim (invoiceId = null) saat siswa dibatalkan
    await this.prisma.invoice.deleteMany({
      where: {
        studentId,
        status: PrismaInvoiceStatus.PENDING,
        transactions: {
          none: {},
        },
      },
    });
  }

  async findInvoicesForRecap(
    studentIds: number[],
    year: number,
    upToMonth: number
  ): Promise<
    Array<{
      id: number;
      studentId: number;
      month: number;
      amount: number;
      status: InvoiceStatus;
      transactions: Array<{ amount: number }>;
    }>
  > {
    const invoices = await this.prisma.invoice.findMany({
      where: {
        studentId: { in: studentIds },
        invoiceType: PrismaInvoiceType.SPP,
        year,
        month: { lte: upToMonth },
      },
      select: {
        id: true,
        studentId: true,
        month: true,
        amount: true,
        status: true,
        transactions: {
          where: { type: PrismaCategoryType.INCOME },
          select: { amount: true },
        },
      },
    });

    return invoices.map((inv) => ({
      id: inv.id,
      studentId: inv.studentId,
      month: inv.month,
      amount: inv.amount,
      status: inv.status as InvoiceStatus,
      transactions: inv.transactions.map((tx) => ({
        amount: Number(tx.amount),
      })),
    }));
  }

  async findByStudentAndYearWithTransactions(
    studentId: number,
    year?: number,
    invoiceTypes?: InvoiceType[]
  ): Promise<
    Array<{
      id: number;
      studentId: number;
      invoiceType: InvoiceType;
      month: number;
      year: number;
      baseAmount: number;
      discountApplied: number;
      amount: number;
      status: InvoiceStatus;
      midtransOrderId: string | null;
      transactions: Array<{
        id: number;
        amount: number;
        type: string;
      }>;
    }>
  > {
    const where: Prisma.InvoiceWhereInput = { studentId };
    if (year !== undefined) {
      where.year = year;
    }
    if (invoiceTypes && invoiceTypes.length > 0) {
      where.invoiceType = { in: invoiceTypes as PrismaInvoiceType[] };
    }

    const invoices = await this.prisma.invoice.findMany({
      where,
      include: {
        transactions: {
          where: { type: PrismaCategoryType.INCOME },
          select: { id: true, amount: true, type: true },
        },
      },
      orderBy: { month: "asc" },
    });

    return invoices.map((inv) => ({
      id: inv.id,
      studentId: inv.studentId,
      invoiceType: inv.invoiceType as InvoiceType,
      month: inv.month,
      year: inv.year,
      baseAmount: inv.baseAmount,
      discountApplied: inv.discountApplied,
      amount: inv.amount,
      status: inv.status as InvoiceStatus,
      midtransOrderId: inv.midtransOrderId,
      transactions: inv.transactions.map((tx) => ({
        id: tx.id,
        amount: Number(tx.amount),
        type: tx.type,
      })),
    }));
  }

  async findPendingBatchByStudentId(studentId: number): Promise<BatchInvoiceItemDTO[]> {
    const invoices = await this.prisma.invoice.findMany({
      where: {
        studentId,
        status: PrismaInvoiceStatus.PENDING,
        midtransOrderId: {
          not: null,
          startsWith: "BATCH-",
        },
      },
      include: {
        student: { select: { id: true, name: true, schoolUnitId: true, studentNumber: true } },
      },
    });

    return invoices.map((inv) => this.mapToBatchItemDTO(inv));
  }

  async findInvoicesForUnpaidCalculation(
    studentIds: number[],
    invoiceType: InvoiceType,
    year?: number,
    upToMonth?: number
  ): Promise<
    Array<{
      id: number;
      studentId: number;
      invoiceType: InvoiceType;
      month: number;
      year: number;
      amount: number;
      status: InvoiceStatus;
      transactions: Array<{ amount: number }>;
    }>
  > {
    const where: Prisma.InvoiceWhereInput = {
      studentId: { in: studentIds },
      invoiceType: invoiceType as PrismaInvoiceType,
    };
    if (year !== undefined) {
      where.year = year;
    }
    if (upToMonth !== undefined) {
      where.month = { lte: upToMonth };
    }

    const invoices = await this.prisma.invoice.findMany({
      where,
      select: {
        id: true,
        studentId: true,
        invoiceType: true,
        month: true,
        year: true,
        amount: true,
        status: true,
        transactions: {
          where: { type: PrismaCategoryType.INCOME },
          select: { amount: true },
        },
      },
    });

    return invoices.map((inv) => ({
      id: inv.id,
      studentId: inv.studentId,
      invoiceType: inv.invoiceType as InvoiceType,
      month: inv.month,
      year: inv.year,
      amount: inv.amount,
      status: inv.status as InvoiceStatus,
      transactions: inv.transactions.map((tx) => ({
        amount: Number(tx.amount),
      })),
    }));
  }
}
