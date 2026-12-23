-- DropForeignKey
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_invoice_id_fkey";

-- AlterTable
ALTER TABLE "transactions"
  ALTER COLUMN "date" SET DATA TYPE TIMESTAMPTZ(3),
  ALTER COLUMN "amount" SET DATA TYPE BIGINT;

-- AlterTable
ALTER TABLE "activity_logs"
  ALTER COLUMN "created_at" SET DATA TYPE TIMESTAMPTZ(3);

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_invoice_id_fkey"
  FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
