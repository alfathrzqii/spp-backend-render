import type { Transaction } from "../entities/Transaction.js";

export interface ITransactionRepository {
  create(data: Omit<Transaction, "id" | "date">): Promise<Transaction>;
  findAll(filter?: {
    schoolUnitId?: number | undefined;
    type?: string | undefined;
    categoryId?: number | undefined;
    startDate?: Date | undefined;
    endDate?: Date | undefined;
    endDateExclusive?: Date | undefined;
  }): Promise<any[]>;
  getSummary(filter?: {
    schoolUnitId?: number | undefined;
    startDate?: Date | undefined;
    endDate?: Date | undefined;
    endDateExclusive?: Date | undefined;
  }): Promise<{ totalIncome: number; totalExpense: number }>;
  findById(id: number): Promise<Transaction | null>;
  update(id: number, data: Partial<Omit<Transaction, "id" | "date">>): Promise<Transaction>;
  delete(id: number): Promise<void>;
}
