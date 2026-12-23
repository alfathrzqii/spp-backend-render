import type { InvoiceStatus, InvoiceType, CategoryType, PaymentMethod } from "../../domain/enums/index.js";
import type { IInvoiceRepository, InvoiceWithDetailsDTO, BatchInvoiceItemDTO } from "../../domain/repositories/IInvoiceRepository.js";
import { Invoice } from "../../domain/entities/Invoice.js";
import { Transaction } from "../../domain/entities/Transaction.js";
import { BadRequestError } from "../../domain/errors/AppError.js";
import prisma from "./prisma.js";

export class PrismaInvoiceRepository implements IInvoiceRepository {
  private prisma = prisma;

  private mapToDomain(inv: any): Invoice {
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

  private mapTransactionToDomain(tx: any): Transaction {
    return new Transaction(
      tx.id,
      tx.date,
      tx.type as CategoryType,
      tx.categoryId,
      tx.paymentMethod as PaymentMethod,
      tx.amount,
      tx.schoolUnitId,
      tx.invoiceId,
      tx.description,
      tx.recordedById
    );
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
          invoiceType: invoiceType as any,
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
      let rawInvoice: any;
      let finalTxAmount = transactionData.amount;

      if (existingInvoiceId) {
        // Kunci baris invoice (SELECT ... FOR UPDATE) agar klik ganda tidak memicu double-payment TOCTOU
        const lockedRows = await tx.$queryRaw<Array<{ id: number; status: string; amount: number }>>`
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
          where: { invoiceId: existingInvoiceId, type: "INCOME" as any },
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

        const atomicStatus = existingPaidSum + finalTxAmount >= targetAmount ? "PAID" : "PENDING";

        // Simpan juga hasil rekalkulasi baseAmount, discountApplied, dan amount pada invoice PENDING
        rawInvoice = await tx.invoice.update({
          where: { id: existingInvoiceId },
          data: {
            status: atomicStatus as any,
            baseAmount: invoiceData.baseAmount,
            discountApplied: invoiceData.discountApplied,
            amount: targetAmount,
          },
        });
      } else {
        try {
          rawInvoice = await tx.invoice.create({
            data: invoiceData as any,
          });
        } catch (err: any) {
          if (err?.code === "P2002") {
            throw new BadRequestError(
              "Tagihan untuk periode ini sedang diproses secara bersamaan atau sudah tercatat. Silakan muat ulang dan coba lagi."
            );
          }
          throw err;
        }
      }

      // Ensure appropriate income category exists in database to prevent FK constraint violation
      let categoryName = "SPP";
      if (invoiceData.invoiceType === "UANG_PENGEMBANGAN") categoryName = "Uang Pengembangan";
      else if (invoiceData.invoiceType === "DAFTAR_ULANG") categoryName = "Daftar Ulang";
      else if (invoiceData.invoiceType === "UANG_PERALATAN") categoryName = "Uang Peralatan";
      else if (invoiceData.invoiceType === "EKSTRAKURIKULER") categoryName = "Uang Ekstrakurikuler";
      else if (invoiceData.invoiceType === "SERAGAM") categoryName = "Uang Seragam";
      else if (invoiceData.invoiceType === "FULLDAY") categoryName = "Uang Fullday";

      let categoryId = transactionData.categoryId;
      if (!categoryId) {
        let category = await tx.category.findFirst({
          where: {
            name: { equals: categoryName, mode: "insensitive" },
            type: "INCOME",
          },
        });

        if (!category) {
          category = await tx.category.create({
            data: {
              name: categoryName,
              type: "INCOME",
              schoolUnitId: null,
            },
          });
        }
        categoryId = category.id;
      }

      const transaction = await tx.transaction.create({
        data: {
          ...transactionData,
          amount: finalTxAmount,
          categoryId,
          invoiceId: rawInvoice.id,
        },
      });

      return { invoice: this.mapToDomain(rawInvoice), transaction: this.mapTransactionToDomain(transaction) };
    });
  }

  async findById(id: number): Promise<Invoice | null> {
    const inv = await this.prisma.invoice.findUnique({
      where: { id },
      include: {
        student: true,
      },
    });

    if (!inv) return null;
    const domainInvoice = this.mapToDomain(inv);
    if ((inv as any).student) {
      (domainInvoice as any).student = (inv as any).student;
    }
    return domainInvoice;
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
    const where: any = {};

    if (filter?.schoolUnitId) {
      where.student = { ...where.student, schoolUnitId: filter.schoolUnitId };
    }

    if (filter?.className) {
      where.student = { ...where.student, className: filter.className };
    }

    if (filter?.search) {
      where.student = {
        ...where.student,
        OR: [
          { name: { contains: filter.search, mode: "insensitive" } },
          { studentNumber: { contains: filter.search } },
        ],
      };
    }

    if (filter?.invoiceType) {
      where.invoiceType = filter.invoiceType as any;
    }

    if (filter?.status) {
      where.status = filter.status as any;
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
        orderBy: [
          { year: "desc" },
          { month: "desc" },
          { id: "desc" },
        ],
        skip,
        take,
      }),
      this.prisma.invoice.count({ where }),
    ]);

    return { invoices: invoices as unknown as InvoiceWithDetailsDTO[], total };
  }

  async getPaidAmount(invoiceId: number): Promise<number> {
    const txSum = await this.prisma.transaction.aggregate({
      where: { invoiceId, type: "INCOME" as any },
      _sum: { amount: true },
    });
    return txSum._sum.amount || 0;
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
      const updateData: any = { status: status as any };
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
        const existingTx = await tx.transaction.findFirst({
          where: { invoiceId: id, type: "INCOME" as any },
        });

        let txAmount = paymentDetails.amount ?? updated.amount;

        if (existingTx) {
          await tx.transaction.update({
            where: { id: existingTx.id },
            data: {
              amount: txAmount,
              paymentMethod: paymentDetails.paymentMethod as any,
            },
          });
        } else {
          let category = await tx.category.findFirst({
            where: {
              name: { equals: paymentDetails.categoryName, mode: "insensitive" },
              type: "INCOME",
            },
          });

          if (!category) {
            category = await tx.category.create({
              data: {
                name: paymentDetails.categoryName,
                type: "INCOME",
                schoolUnitId: null,
              },
            });
          }

          await tx.transaction.create({
            data: {
              type: "INCOME" as any,
              categoryId: category.id,
              paymentMethod: paymentDetails.paymentMethod as any,
              amount: txAmount,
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
    const invoice = await this.prisma.invoice.findUnique({
      where: { id },
    });

    if (!invoice) return;

    if (invoice.status === "PAID") {
      throw new BadRequestError(
        "Tidak dapat menghapus tagihan yang sudah berstatus LUNAS (PAID). Silakan ubah status menjadi Belum Lunas terlebih dahulu jika ingin menghapus."
      );
    }

    // Hapus transaksi kasir terkait sebelum menghapus invoice
    await this.prisma.transaction.deleteMany({
      where: { invoiceId: id },
    });

    await this.prisma.invoice.delete({
      where: { id },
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
    return invoices as unknown as BatchInvoiceItemDTO[];
  }

  async findPendingBatchInvoices(filter?: {
    studentNumber?: string | undefined;
    schoolUnitId?: number | undefined;
  }): Promise<BatchInvoiceItemDTO[]> {
    const where: any = {
      status: "PENDING" as any,
      midtransOrderId: {
        not: null,
        startsWith: "BATCH-",
      },
    };

    if (filter?.studentNumber) {
      where.student = { studentNumber: filter.studentNumber };
    } else if (filter?.schoolUnitId) {
      where.student = { schoolUnitId: filter.schoolUnitId };
    }

    const invoices = await this.prisma.invoice.findMany({
      where,
      include: {
        student: {
          select: { id: true, name: true, studentNumber: true, schoolUnitId: true },
        },
      },
    });
    return invoices as unknown as BatchInvoiceItemDTO[];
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
              invoiceType: item.invoiceType as any,
              month: item.month,
              year: item.year,
              baseAmount: item.baseAmount,
              discountApplied: item.discountApplied,
              amount: item.amountToPay,
              status: "PENDING" as any,
              midtransOrderId: uniqueOrderId,
            },
          });
        }
      }
    });
  }

  async processPaidInvoicesOnline(
    invoices: BatchInvoiceItemDTO[] | any[],
    source: string,
    paymentMethod: PaymentMethod = "MIDTRANS" as any
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      for (const invoice of invoices) {
        if ((invoice.status as any) === "PAID") continue;

        await tx.invoice.update({
          where: { id: invoice.id },
          data: {
            status: "PAID" as any,
          },
        });

        const existingTx = await tx.transaction.findFirst({
          where: { invoiceId: invoice.id, type: "INCOME" as any },
        });

        if (!existingTx) {
          let categoryName = "SPP";
          if (invoice.invoiceType === "UANG_PENGEMBANGAN") categoryName = "Uang Pengembangan";
          else if (invoice.invoiceType === "DAFTAR_ULANG") categoryName = "Daftar Ulang";
          else if (invoice.invoiceType === "UANG_PERALATAN") categoryName = "Uang Peralatan";
          else if (invoice.invoiceType === "EKSTRAKURIKULER") categoryName = "Uang Ekstrakurikuler";
          else if (invoice.invoiceType === "SERAGAM") categoryName = "Uang Seragam";
          else if (invoice.invoiceType === "FULLDAY") categoryName = "Uang Fullday";
          else if (invoice.invoiceType === "KEGIATAN") categoryName = "Uang Kegiatan";
          else if (invoice.invoiceType === "LAINNYA") categoryName = "Lain-lain";

          let category = await tx.category.findFirst({
            where: {
              name: { equals: categoryName, mode: "insensitive" },
              type: "INCOME",
            },
          });
          if (!category) {
            category = await tx.category.create({
              data: {
                name: categoryName,
                type: "INCOME",
                schoolUnitId: null,
              },
            });
          }

          const studentName = invoice.student?.name || "Siswa";
          const schoolUnitId = invoice.student?.schoolUnitId || null;

          await tx.transaction.create({
            data: {
              type: "INCOME" as any,
              categoryId: category.id,
              paymentMethod: paymentMethod as any,
              amount: invoice.amount,
              description: `Pembayaran ${categoryName} online (${source}) bulan ${invoice.month} tahun ${invoice.year} untuk siswa ${studentName}`,
              schoolUnitId,
              recordedById: null,
              invoiceId: invoice.id,
            },
          });
        }
      }
    });
  }

  async deletePendingByStudentId(studentId: number): Promise<void> {
    await this.prisma.invoice.deleteMany({
      where: {
        studentId,
        status: "PENDING" as any,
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
        invoiceType: "SPP" as any,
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
          where: { type: "INCOME" as any },
          select: { amount: true },
        },
      },
    });

    return invoices as any;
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
    const where: any = { studentId };
    if (year !== undefined) {
      where.year = year;
    }
    if (invoiceTypes && invoiceTypes.length > 0) {
      where.invoiceType = { in: invoiceTypes as any };
    }

    const invoices = await this.prisma.invoice.findMany({
      where,
      include: {
        transactions: {
          where: { type: "INCOME" as any },
          select: { id: true, amount: true, type: true },
        },
      },
      orderBy: { month: "asc" },
    });

    return invoices as any;
  }

  async findPendingBatchByStudentId(studentId: number): Promise<BatchInvoiceItemDTO[]> {
    const invoices = await this.prisma.invoice.findMany({
      where: {
        studentId,
        status: "PENDING" as any,
        midtransOrderId: {
          not: null,
          startsWith: "BATCH-",
        },
      },
      include: {
        student: { select: { id: true, name: true, schoolUnitId: true, studentNumber: true } },
      },
    });

    return invoices as any;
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
    const where: any = {
      studentId: { in: studentIds },
      invoiceType: invoiceType as any,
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
          where: { type: "INCOME" as any },
          select: { amount: true },
        },
      },
    });

    return invoices as any;
  }
}


