import type { ITransactionRepository } from "../../domain/repositories/ITransactionRepository.js";
import { BadRequestError, NotFoundError } from "../../domain/errors/AppError.js";

export class DeleteTransactionUseCase {
  constructor(private transactionRepository: ITransactionRepository) {}

  async execute(id: number): Promise<void> {
    if (!Number.isInteger(id) || id <= 0) {
      throw new BadRequestError("ID transaksi tidak valid");
    }

    const existingTransaction = await this.transactionRepository.findById(id);
    if (!existingTransaction) {
      throw new NotFoundError("Transaksi tidak ditemukan");
    }

    if (existingTransaction.invoiceId !== null) {
      throw new BadRequestError(
        "Transaksi yang terhubung dengan tagihan siswa tidak dapat dihapus langsung. Batalkan pelunasan melalui menu Tagihan/Invoice."
      );
    }

    await this.transactionRepository.delete(id);
  }
}
