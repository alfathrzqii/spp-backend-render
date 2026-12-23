import prisma from "./prisma.js";
import type { ITransactionRepository } from "../../domain/repositories/ITransactionRepository.js";
import { Transaction } from "../../domain/entities/Transaction.js";

export class PrismaTransactionRepository implements ITransactionRepository {
  private prisma = prisma;

  async create(data: Omit<Transaction, "id" | "date">): Promise<Transaction> {
    const created = await this.prisma.transaction.create({
      data: {
        type: data.type,
        categoryId: data.categoryId,
        paymentMethod: data.paymentMethod,
        amount: BigInt(Math.round(data.amount)),
        description: data.description,
        schoolUnitId: data.schoolUnitId,
        recordedById: data.recordedById,
        invoiceId: data.invoiceId,
      },
    });

    return new Transaction(
      created.id,
      created.date,
      created.type,
      created.categoryId,
      created.paymentMethod,
      Number(created.amount),
      created.schoolUnitId,
      created.invoiceId,
      created.description,
      created.recordedById
    );
  }

  async findAll(filter?: {
    schoolUnitId?: number | undefined;
    type?: string | undefined;
    categoryId?: number | undefined;
    startDate?: Date | undefined;
    endDate?: Date | undefined;
    endDateExclusive?: Date | undefined;
  }): Promise<any[]> {
    const where: any = {};
    if (filter?.schoolUnitId !== undefined) {
      where.schoolUnitId = filter.schoolUnitId;
    }
    if (filter?.type) {
      where.type = filter.type;
    }
    if (filter?.categoryId !== undefined) {
      where.categoryId = filter.categoryId;
    }
    if (filter?.startDate || filter?.endDate || filter?.endDateExclusive) {
      where.date = {};
      if (filter.startDate) where.date.gte = filter.startDate;
      if (filter.endDateExclusive) {
        where.date.lt = filter.endDateExclusive;
      } else if (filter.endDate) {
        where.date.lte = filter.endDate;
      }
    }

    const transactions = await this.prisma.transaction.findMany({
      where,
      include: {
        category: {
          select: {
            name: true,
          },
        },
        recordedBy: {
          select: {
            name: true,
          },
        },
      },
      orderBy: {
        date: 'desc'
      }
    });

    return transactions.map((t) => ({
      ...t,
      amount: Number(t.amount),
    }));
  }

  async getSummary(filter?: {
    schoolUnitId?: number | undefined;
    startDate?: Date | undefined;
    endDate?: Date | undefined;
    endDateExclusive?: Date | undefined;
  }): Promise<{ totalIncome: number; totalExpense: number }> {
    const where: any = {};
    if (filter?.schoolUnitId !== undefined) {
      where.schoolUnitId = filter.schoolUnitId;
    }
    if (filter?.startDate || filter?.endDate || filter?.endDateExclusive) {
      where.date = {};
      if (filter.startDate) where.date.gte = filter.startDate;
      if (filter.endDateExclusive) {
        where.date.lt = filter.endDateExclusive;
      } else if (filter.endDate) {
        where.date.lte = filter.endDate;
      }
    }

    const incomeSum = await this.prisma.transaction.aggregate({
      _sum: {
        amount: true,
      },
      where: {
        ...where,
        type: "INCOME",
      },
    });

    const expenseSum = await this.prisma.transaction.aggregate({
      _sum: {
        amount: true,
      },
      where: {
        ...where,
        type: "EXPENSE",
      },
    });

    return {
      totalIncome: Number(incomeSum._sum.amount || 0),
      totalExpense: Number(expenseSum._sum.amount || 0),
    };
  }

  async findById(id: number): Promise<Transaction | null> {
    const t = await this.prisma.transaction.findUnique({
      where: { id },
    });
    if (!t) return null;
    return new Transaction(
      t.id,
      t.date,
      t.type,
      t.categoryId,
      t.paymentMethod,
      Number(t.amount),
      t.schoolUnitId,
      t.invoiceId,
      t.description,
      t.recordedById
    );
  }

  async update(id: number, data: Partial<Omit<Transaction, "id" | "date">>): Promise<Transaction> {
    const prismaData: any = { ...data };
    if (data.amount !== undefined) {
      prismaData.amount = BigInt(Math.round(data.amount));
    }
    const updated = await this.prisma.transaction.update({
      where: { id },
      data: prismaData,
    });
    return new Transaction(
      updated.id,
      updated.date,
      updated.type,
      updated.categoryId,
      updated.paymentMethod,
      Number(updated.amount),
      updated.schoolUnitId,
      updated.invoiceId,
      updated.description,
      updated.recordedById
    );
  }

  async delete(id: number): Promise<void> {
    await this.prisma.transaction.delete({
      where: { id },
    });
  }
}
