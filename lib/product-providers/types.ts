export type FulfillmentInput = {
  quantity?: number;
  orderId: string;
  orderCode: string;
  shopProductId: string;
  providerProductId: string;
  providerCode: string;
  externalProductId: string | null;
  productName: string;
  sellPrice: number;
  costPrice: number;
  customerName: string;
  customerContact: string;
  idempotencyKey: string;
  checkpoint?: Record<string, unknown> | null;
};

export type FulfillmentResult = {
  success: boolean;
  errorCode?: string;
  retryAfterSeconds?: number;
  providerOrderId?: string;
  deliveryData?: {
    type: string;
    content: string;
    raw?: unknown;
  };
  pending?: {
    checkpoint: Record<string, unknown>;
    progressData: {
      type: string;
      content: string;
      raw?: unknown;
    };
    retryAfterSeconds: number;
  };
  rawResponse?: unknown;
  errorMessage?: string;
};

export interface ProductProviderAdapter {
  code: string;
  fulfillOrder(input: FulfillmentInput): Promise<FulfillmentResult>;
}
