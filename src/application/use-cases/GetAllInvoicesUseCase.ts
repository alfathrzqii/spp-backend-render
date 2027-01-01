import type { IInvoiceRepository } from "../../domain/repositories/IInvoiceRepository.js";
import type { InvoiceStatus, InvoiceType } from "../../domain/enums/index.js";
import { resolveReadUnitScope, type ScopedActor } from "../../domain/services/UnitScopeHelper.js";

export interface GetAllInvoicesInput {
  schoolUnitId?: number | undefined;
  className?: string | undefined;
  status?: InvoiceStatus | undefined;
  month?: number | undefined;
  year?: number | undefined;
  search?: string | undefined;
  invoiceType?: InvoiceType | undefined;
  page?: number | undefined;
  limit?: number | undefined;
  actor?: ScopedActor | undefined;
}

export interface GetAllInvoicesResult {
  invoices: any[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

const MAX_INVOICES_PAGE_LIMIT = 200;

export class GetAllInvoicesUseCase {
  constructor(private invoiceRepository: IInvoiceRepository) {}

  async execute(input: GetAllInvoicesInput): Promise<GetAllInvoicesResult> {
    const scopedUnitId = resolveReadUnitScope(input.actor, input.schoolUnitId);
    const rawPage = Number(input.page);
    const rawLimit = Number(input.limit);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;
    const limit =
      Number.isFinite(rawLimit) && rawLimit > 0
        ? Math.min(MAX_INVOICES_PAGE_LIMIT, Math.floor(rawLimit))
        : 50;
    const skip = (page - 1) * limit;

    const { invoices, total } = await this.invoiceRepository.findAll({
      schoolUnitId: scopedUnitId,
      className: input.className,
      status: input.status,
      month: input.month,
      year: input.year,
      search: input.search,
      invoiceType: input.invoiceType,
      skip,
      take: limit,
    });

    return {
      invoices,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}
