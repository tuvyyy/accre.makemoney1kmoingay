import type { FulfillmentServiceResult } from "@/lib/services/fulfillment-service";

export type PaymentWebhookInput = {
  providerCode: string;
  transactionId?: string;
  amount: number;
  description: string;
  rawPayload?: unknown;
};

export type PaymentProcessResult = {
  success: boolean;
  status:
    | "MATCHED"
    | "UNMATCHED"
    | "AMOUNT_MISMATCH"
    | "IGNORED"
    | "DUPLICATE"
    | "ERROR";
  orderCode?: string;
  message: string;
  fulfillment?: FulfillmentServiceResult;
};

export interface PaymentProviderAdapter {
  code: string;
  normalizeWebhookPayload(payload: unknown): PaymentWebhookInput;
}
