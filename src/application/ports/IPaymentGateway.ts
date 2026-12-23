import type { PaymentOrderStatus } from "../../domain/enums/index.js";

export interface CreatePaymentGatewayRequest {
  orderId: string;
  amount: number;
  paymentMethod: string;
  customerName: string;
  customerEmail?: string | null | undefined;
  customerPhone?: string | null | undefined;
  lineItems: Array<{
    name: string;
    price: number;
    quantity: number;
  }>;
  callbackUrl?: string | undefined;
  expiryMinutes?: number | undefined;
}

export interface CreatePaymentGatewayResult {
  provider: string;
  orderId: string;
  totalAmount: number;
  paymentUrl?: string | null | undefined;
  paymentCode?: string | null | undefined;
  gatewayRefId?: string | null | undefined;
  expiredAt?: Date | null | undefined;
}

export interface GatewayPaymentStatusResult {
  orderId: string;
  status: PaymentOrderStatus;
  paidAmount?: number | undefined;
  gatewayRefId?: string | null | undefined;
}

export interface VerifyWebhookInput {
  rawBody: string;
  headers: Record<string, string | string[] | undefined>;
  requestTarget: string;
}

export interface VerifiedWebhookPayload {
  orderId: string;
  status: PaymentOrderStatus;
  paidAmount: number;
  gatewayRefId?: string | null | undefined;
  rawStatus?: string | undefined;
}

export interface IPaymentGateway {
  readonly providerName: string;
  createPayment(request: CreatePaymentGatewayRequest): Promise<CreatePaymentGatewayResult>;
  getPaymentStatus(orderId: string): Promise<GatewayPaymentStatusResult>;
  verifyAndParseWebhook(input: VerifyWebhookInput): VerifiedWebhookPayload;
}
