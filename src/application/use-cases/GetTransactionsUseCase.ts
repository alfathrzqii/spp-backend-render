import type { ITransactionRepository } from "../../domain/repositories/ITransactionRepository.js";
import { resolveReadUnitScope, type ScopedActor } from "../../domain/services/UnitScopeHelper.js";

export class GetTransactionsUseCase {
  constructor(private transactionRepository: ITransactionRepository) {}

  async execute(
    filter?: {
      schoolUnitId?: number | undefined;
      type?: string | undefined;
      categoryId?: number | undefined;
      startDate?: Date | undefined;
      endDate?: Date | undefined;
      endDateExclusive?: Date | undefined;
    },
    actor?: ScopedActor
  ): Promise<{ summary: any; data: any[] }> {
    const scopedUnitId = resolveReadUnitScope(actor, filter?.schoolUnitId, {
      rejectCrossUnitQuery: true,
    });

    const effectiveFilter = {
      ...filter,
      ...(scopedUnitId !== undefined ? { schoolUnitId: scopedUnitId } : {}),
    };

    const summaryFilter: {
      schoolUnitId?: number | undefined;
      startDate?: Date | undefined;
      endDate?: Date | undefined;
      endDateExclusive?: Date | undefined;
    } = {};
    if (effectiveFilter.schoolUnitId !== undefined) {
      summaryFilter.schoolUnitId = effectiveFilter.schoolUnitId;
    }
    if (effectiveFilter.startDate !== undefined) summaryFilter.startDate = effectiveFilter.startDate;
    if (effectiveFilter.endDate !== undefined) summaryFilter.endDate = effectiveFilter.endDate;
    if (effectiveFilter.endDateExclusive !== undefined) {
      summaryFilter.endDateExclusive = effectiveFilter.endDateExclusive;
    }

    const [transactions, summaryData] = await Promise.all([
      this.transactionRepository.findAll(effectiveFilter),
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
