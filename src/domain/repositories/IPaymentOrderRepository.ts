import type { InvoiceType, PaymentOrderStatus } from "../enums/index.js";
import type { PaymentOrder } from "../entities/PaymentOrder.js";

export interface CreatePaymentOrderInvoiceInput {
  month: number;
  year: number;
  invoiceType: InvoiceType;
  baseAmount: number;
  discountApplied: number;
  netInvoiceAmount: number;
  amountToPay: number;
  existingInvoiceId?: number | undefined;
}

export interface CreatePaymentOrderDTO {
  orderId: string;
  provider: string;
  studentId: number;
  paymentMethod: string;
  expectedAmount: number;
  paymentUrl?: string | null | undefined;
  paymentCode?: string | null | undefined;
  gatewayRefId?: string | null | undefined;
  expiredAt?: Date | null | undefined;
  items: CreatePaymentOrderInvoiceInput[];
}

export interface SettlePaymentOrderPaidInput {
  orderId: string;
  verifiedPaidAmount: number;
  gatewayRefId?: string | null | undefined;
  source: string;
}

export interface SettlePaymentOrderPaidResult {
  alreadyPaid: boolean;
  order: PaymentOrder;
}

export interface IPaymentOrderRepository {
  createOrderWithPendingInvoices(data: CreatePaymentOrderDTO): Promise<PaymentOrder>;
  findByOrderId(orderId: string): Promise<PaymentOrder | null>;
  settleOrderPaid(input: SettlePaymentOrderPaidInput): Promise<SettlePaymentOrderPaidResult>;
  markOrderStatus(orderId: string, status: PaymentOrderStatus): Promise<PaymentOrder | null>;
}
