-- Add DOKU to PaymentMethod enum (backward-compatible with existing CASH/MIDTRANS/TRANSFER rows)
ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'DOKU';

-- Create PaymentOrderStatus enum
CREATE TYPE "PaymentOrderStatus" AS ENUM ('PENDING', 'PAID', 'EXPIRED', 'FAILED', 'CANCELED');

-- Create payment_orders table (replaces legacy BATCH- prefix parsing on invoices.midtrans_order_id)
CREATE TABLE "payment_orders" (
    "id" SERIAL NOT NULL,
    "order_id" VARCHAR(100) NOT NULL,
    "provider" VARCHAR(30) NOT NULL DEFAULT 'DOKU',
    "student_id" INTEGER NOT NULL,
    "payment_method" VARCHAR(50) NOT NULL,
    "expected_amount" INTEGER NOT NULL,
    "paid_amount" INTEGER,
    "status" "PaymentOrderStatus" NOT NULL DEFAULT 'PENDING',
    "payment_url" TEXT,
    "payment_code" TEXT,
    "gateway_ref_id" VARCHAR(150),
    "expired_at" TIMESTAMPTZ(3),
    "paid_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_orders_pkey" PRIMARY KEY ("id")
);

-- Create payment_order_items join table
CREATE TABLE "payment_order_items" (
    "id" SERIAL NOT NULL,
    "payment_order_id" INTEGER NOT NULL,
    "invoice_id" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,

    CONSTRAINT "payment_order_items_pkey" PRIMARY KEY ("id")
);

-- Unique constraints and indexes
CREATE UNIQUE INDEX "payment_orders_order_id_key" ON "payment_orders"("order_id");
CREATE INDEX "payment_orders_student_id_status_idx" ON "payment_orders"("student_id", "status");
CREATE INDEX "payment_orders_status_created_at_idx" ON "payment_orders"("status", "created_at");

CREATE UNIQUE INDEX "payment_order_items_payment_order_id_invoice_id_key" ON "payment_order_items"("payment_order_id", "invoice_id");
CREATE INDEX "payment_order_items_invoice_id_idx" ON "payment_order_items"("invoice_id");

-- Foreign keys
ALTER TABLE "payment_orders"
    ADD CONSTRAINT "payment_orders_student_id_fkey"
    FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payment_order_items"
    ADD CONSTRAINT "payment_order_items_payment_order_id_fkey"
    FOREIGN KEY ("payment_order_id") REFERENCES "payment_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "payment_order_items"
    ADD CONSTRAINT "payment_order_items_invoice_id_fkey"
    FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
