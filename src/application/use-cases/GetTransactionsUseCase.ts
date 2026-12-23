import type { ITransactionRepository } from "../../domain/repositories/ITransactionRepository.js";

export class GetTransactionsUseCase {
  constructor(private transactionRepository: ITransactionRepository) {}

  async execute(filter?: {
    schoolUnitId?: number | undefined;
    type?: string | undefined;
    categoryId?: number | undefined;
    startDate?: Date | undefined;
    endDate?: Date | undefined;
    endDateExclusive?: Date | undefined;
  }): Promise<{ summary: any; data: any[] }> {
    const summaryFilter: {
      schoolUnitId?: number | undefined;
      startDate?: Date | undefined;
      endDate?: Date | undefined;
      endDateExclusive?: Date | undefined;
    } = {};
    if (filter?.schoolUnitId !== undefined) summaryFilter.schoolUnitId = filter.schoolUnitId;
    if (filter?.startDate !== undefined) summaryFilter.startDate = filter.startDate;
    if (filter?.endDate !== undefined) summaryFilter.endDate = filter.endDate;
    if (filter?.endDateExclusive !== undefined) summaryFilter.endDateExclusive = filter.endDateExclusive;

    const [transactions, summaryData] = await Promise.all([
      this.transactionRepository.findAll(filter),
      this.transactionRepository.getSummary(summaryFilter),
    ]);

    const summary = {
      totalIncome: summaryData.totalIncome,
      totalExpense: summaryData.totalExpense,
      currentBalance: summaryData.totalIncome - summaryData.totalExpense,
    };

    return {
      summary,
      data: transactions,
    };
  }
}
