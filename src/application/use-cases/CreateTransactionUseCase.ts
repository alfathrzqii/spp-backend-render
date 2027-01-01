import type { ITransactionRepository } from "../../domain/repositories/ITransactionRepository.js";
import type { ICategoryRepository } from "../../domain/repositories/ICategoryRepository.js";
import type { Transaction } from "../../domain/entities/Transaction.js";
import type { CategoryType, PaymentMethod } from "../../domain/enums/index.js";
import { BadRequestError, ForbiddenError } from "../../domain/errors/AppError.js";
import { resolveWriteUnitScope, type ScopedActor } from "../../domain/services/UnitScopeHelper.js";

export class CreateTransactionUseCase {
  constructor(
    private transactionRepository: ITransactionRepository,
    private categoryRepository: ICategoryRepository
  ) {}

  async execute(data: {
    type: CategoryType;
    categoryId: number;
    paymentMethod: PaymentMethod;
    amount: number;
    description?: string;
    schoolUnitId?: number | null | undefined;
    recordedById: number;
    actor?: ScopedActor | undefined;
  }): Promise<Transaction> {
    const resolvedUnitId = resolveWriteUnitScope(data.actor, data.schoolUnitId);
    const schoolUnitId = Number(resolvedUnitId);

    if (!Number.isInteger(schoolUnitId) || schoolUnitId <= 0) {
      throw new BadRequestError("Unit sekolah transaksi wajib diisi dengan ID yang valid");
    }

    const category = await this.categoryRepository.findById(data.categoryId);

    if (!category) {
      throw new BadRequestError("Kategori transaksi tidak valid");
    }

    if (category.type !== data.type) {
      throw new BadRequestError("Tipe kategori tidak cocok dengan konteks pencatatan");
    }

    if (category.schoolUnitId !== null && category.schoolUnitId !== schoolUnitId) {
      throw new ForbiddenError("Akses ditolak: Kategori transaksi tersebut milik unit sekolah lain");
    }

    return await this.transactionRepository.create({
      type: data.type,
      categoryId: data.categoryId,
      paymentMethod: data.paymentMethod,
      amount: data.amount,
      description: data.description || null,
      schoolUnitId,
      recordedById: data.recordedById,
      invoiceId: null,
    });
  }
}
