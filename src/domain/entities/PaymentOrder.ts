import type { InvoiceType, PaymentOrderStatus } from "../enums/index.js";

export interface PaymentOrderItemEntity {
  id: number;
  paymentOrderId: number;
  invoiceId: number;
  amount: number;
  invoice?: {
    id: number;
    invoiceType: InvoiceType;
    month: number;
    year: number;
    amount: number;
    status: string;
  } | undefined;
}

export class PaymentOrder {
  constructor(
    public readonly id: number,
    public readonly orderId: string,
    public readonly provider: string,
    public readonly studentId: number,
    public readonly paymentMethod: string,
    public readonly expectedAmount: number,
    public readonly paidAmount: number | null,
    public readonly status: PaymentOrderStatus,
    public readonly paymentUrl: string | null,
    public readonly paymentCode: string | null,
    public readonly gatewayRefId: string | null,
    public readonly expiredAt: Date | null,
    public readonly paidAt: Date | null,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
    public readonly items: PaymentOrderItemEntity[] = []
  ) {}
}
