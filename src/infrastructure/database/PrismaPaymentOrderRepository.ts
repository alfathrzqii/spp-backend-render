import type { PrismaClient } from "../../generated/prisma/client.js";
import defaultPrisma from "./prisma.js";
import { PaymentOrder } from "../../domain/entities/PaymentOrder.js";
import type {
  CreatePaymentOrderDTO,
  IPaymentOrderRepository,
  SettlePaymentOrderPaidInput,
  SettlePaymentOrderPaidResult,
} from "../../domain/repositories/IPaymentOrderRepository.js";
import { InvoiceStatus, PaymentMethod, PaymentOrderStatus } from "../../domain/enums/index.js";
import type { InvoiceType } from "../../domain/enums/index.js";
import { getCategoryNameForInvoiceType } from "../../domain/services/FeeCalculationService.js";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "../../domain/errors/AppError.js";

export class PrismaPaymentOrderRepository implements IPaymentOrderRepository {
  constructor(private prisma: PrismaClient = defaultPrisma) {}

  private mapToDomain(raw: {
    id: number;
    orderId: string;
    provider: string;
    studentId: number;
    paymentMethod: string;
    expectedAmount: number;
    paidAmount: number | null;
    status: string;
    paymentUrl: string | null;
    paymentCode: string | null;
    gatewayRefId: string | null;
    expiredAt: Date | null;
    paidAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    items?: Array<{
      id: number;
      paymentOrderId: number;
      invoiceId: number;
      amount: number;
      invoice?: {
        id: number;
        invoiceType: string;
        month: number;
        year: number;
        amount: number;
        status: string;
      };
    }>;
  }): PaymentOrder {
    return new PaymentOrder(
      raw.id,
      raw.orderId,
      raw.provider,
      raw.studentId,
      raw.paymentMethod,
      raw.expectedAmount,
      raw.paidAmount,
      raw.status as PaymentOrderStatus,
      raw.paymentUrl,
      raw.paymentCode,
      raw.gatewayRefId,
      raw.expiredAt,
      raw.paidAt,
      raw.createdAt,
      raw.updatedAt,
      (raw.items ?? []).map((item) => ({
        id: item.id,
        paymentOrderId: item.paymentOrderId,
        invoiceId: item.invoiceId,
        amount: item.amount,
        invoice: item.invoice
          ? {
              id: item.invoice.id,
              invoiceType: item.invoice.invoiceType as InvoiceType,
              month: item.invoice.month,
              year: item.invoice.year,
              amount: item.invoice.amount,
              status: item.invoice.status,
            }
          : undefined,
      }))
    );
  }

  async createOrderWithPendingInvoices(data: CreatePaymentOrderDTO): Promise<PaymentOrder> {
    const created = await this.prisma.$transaction(async (tx) => {
      const resolvedItems: Array<{ invoiceId: number; amount: number }> = [];

      for (const item of data.items) {
        let invoiceId = item.existingInvoiceId;

        if (invoiceId) {
          const locked = await tx.$queryRaw<Array<{ id: number; status: string }>>`
            SELECT id, status::text AS status
            FROM invoices
            WHERE id = ${invoiceId}
            FOR UPDATE
          `;
          if (!locked[0]) {
            throw new NotFoundError(`Tagihan ID ${invoiceId} tidak ditemukan`);
          }
          if (locked[0].status === InvoiceStatus.PAID) {
            throw new ConflictError("Salah satu tagihan yang dipilih sudah lunas");
          }
          if (locked[0].status === InvoiceStatus.VOID) {
            throw new ConflictError("Salah satu tagihan yang dipilih sudah dibatalkan (VOID)");
          }

          await tx.invoice.update({
            where: { id: invoiceId },
            data: {
              baseAmount: item.baseAmount,
              discountApplied: item.discountApplied,
              amount: item.netInvoiceAmount,
            },
          });
        } else {
          const upserted = await tx.invoice.upsert({
            where: {
              uq_student_billing_period: {
                studentId: data.studentId,
                month: item.month,
                year: item.year,
                invoiceType: item.invoiceType,
              },
            },
            update: {
              baseAmount: item.baseAmount,
              discountApplied: item.discountApplied,
              amount: item.netInvoiceAmount,
            },
            create: {
              studentId: data.studentId,
              invoiceType: item.invoiceType,
              month: item.month,
              year: item.year,
              baseAmount: item.baseAmount,
              discountApplied: item.discountApplied,
              amount: item.netInvoiceAmount,
              status: InvoiceStatus.PENDING,
            },
          });

          if (upserted.status === InvoiceStatus.PAID) {
            throw new ConflictError("Salah satu tagihan yang dipilih sudah lunas");
          }
          if (upserted.status === InvoiceStatus.VOID) {
            throw new ConflictError("Salah satu tagihan yang dipilih sudah dibatalkan (VOID)");
          }

          invoiceId = upserted.id;
        }

        resolvedItems.push({ invoiceId, amount: item.amountToPay });
      }

      return tx.paymentOrder.create({
        data: {
          orderId: data.orderId,
          provider: data.provider,
          studentId: data.studentId,
          paymentMethod: data.paymentMethod,
          expectedAmount: data.expectedAmount,
          status: PaymentOrderStatus.PENDING,
          paymentUrl: data.paymentUrl ?? null,
          paymentCode: data.paymentCode ?? null,
          gatewayRefId: data.gatewayRefId ?? null,
          expiredAt: data.expiredAt ?? null,
          items: {
            create: resolvedItems.map((ri) => ({
              invoiceId: ri.invoiceId,
              amount: ri.amount,
            })),
          },
        },
        include: {
          items: {
            include: {
              invoice: true,
            },
          },
        },
      });
    });

    return this.mapToDomain(created);
  }

  async findByOrderId(orderId: string): Promise<PaymentOrder | null> {
    const raw = await this.prisma.paymentOrder.findUnique({
      where: { orderId },
      include: {
        items: {
          include: {
            invoice: true,
          },
        },
      },
    });
    return raw ? this.mapToDomain(raw) : null;
  }

  async settleOrderPaid(input: SettlePaymentOrderPaidInput): Promise<SettlePaymentOrderPaidResult> {
    return this.prisma.$transaction(async (tx) => {
      const lockedOrders = await tx.$queryRaw<
        Array<{ id: number; status: string; expectedAmount: number; studentId: number }>
      >`
        SELECT
          id,
          status::text AS status,
          expected_amount AS "expectedAmount",
          student_id AS "studentId"
        FROM payment_orders
        WHERE order_id = ${input.orderId}
        FOR UPDATE
      `;

      const locked = lockedOrders[0];
      if (!locked) {
        throw new NotFoundError(`PaymentOrder ${input.orderId} tidak ditemukan`);
      }

      if (locked.status === PaymentOrderStatus.PAID) {
        const existing = await tx.paymentOrder.findUniqueOrThrow({
          where: { id: locked.id },
          include: { items: { include: { invoice: true } } },
        });
        return { alreadyPaid: true, order: this.mapToDomain(existing) };
      }

      if (locked.status !== PaymentOrderStatus.PENDING) {
        throw new ConflictError(
          `PaymentOrder ${input.orderId} tidak dapat dilunasi karena berstatus ${locked.status}`
        );
      }

      if (input.verifiedPaidAmount !== locked.expectedAmount) {
        throw new BadRequestError(
          `Nominal pembayaran terverifikasi (${input.verifiedPaidAmount}) tidak cocok dengan total order (${locked.expectedAmount})`
        );
      }

      const student = await tx.student.findUnique({
        where: { id: locked.studentId },
        select: { id: true, name: true, schoolUnitId: true },
      });
      if (!student) {
        throw new NotFoundError("Data siswa untuk PaymentOrder ini tidak ditemukan");
      }

      const orderItems = await tx.paymentOrderItem.findMany({
        where: { paymentOrderId: locked.id },
        include: { invoice: true },
      });

      const paidAt = new Date();
      await tx.paymentOrder.update({
        where: { id: locked.id },
        data: {
          status: PaymentOrderStatus.PAID,
          paidAmount: input.verifiedPaidAmount,
          paidAt,
          ...(input.gatewayRefId ? { gatewayRefId: input.gatewayRefId } : {}),
        },
      });

      for (const orderItem of orderItems) {
        const lockedInvoices = await tx.$queryRaw<
          Array<{ id: number; status: string; amount: number }>
        >`
          SELECT id, status::text AS status, amount
          FROM invoices
          WHERE id = ${orderItem.invoiceId}
          FOR UPDATE
        `;
        const inv = lockedInvoices[0];
        if (!inv || inv.status === InvoiceStatus.VOID) {
          continue;
        }

        const paidAgg = await tx.transaction.aggregate({
          where: { invoiceId: inv.id, type: "INCOME" },
          _sum: { amount: true },
        });
        const existingPaid = Number(paidAgg._sum.amount ?? 0);
        const remainingInvoice = Math.max(0, inv.amount - existingPaid);
        const amountToBook = Math.min(orderItem.amount, remainingInvoice);

        if (amountToBook > 0) {
          const categoryName = getCategoryNameForInvoiceType(orderItem.invoice.invoiceType);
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

          await tx.transaction.create({
            data: {
              type: "INCOME",
              categoryId: category.id,
              invoiceId: inv.id,
              paymentMethod: PaymentMethod.DOKU,
              amount: BigInt(amountToBook),
              description: `Pembayaran Online DOKU (${input.source}) Order ${input.orderId} - ${categoryName} periode ${orderItem.invoice.month}/${orderItem.invoice.year} siswa ${student.name}`,
              schoolUnitId: student.schoolUnitId,
              recordedById: null,
            },
          });
        }

        if (existingPaid + amountToBook >= inv.amount && inv.status !== InvoiceStatus.PAID) {
          await tx.invoice.update({
            where: { id: inv.id },
            data: { status: InvoiceStatus.PAID },
          });
        }
      }

      const settled = await tx.paymentOrder.findUniqueOrThrow({
        where: { id: locked.id },
        include: { items: { include: { invoice: true } } },
      });

      return { alreadyPaid: false, order: this.mapToDomain(settled) };
    });
  }

  async markOrderStatus(
    orderId: string,
    status: PaymentOrderStatus
  ): Promise<PaymentOrder | null> {
    if (status === PaymentOrderStatus.PAID) {
      throw new BadRequestError("Gunakan settleOrderPaid untuk melunasi PaymentOrder");
    }

    const updated = await this.prisma.paymentOrder.updateMany({
      where: {
        orderId,
        status: PaymentOrderStatus.PENDING,
      },
      data: { status },
    });

    if (updated.count === 0) {
      return this.findByOrderId(orderId);
    }

    return this.findByOrderId(orderId);
  }
}
