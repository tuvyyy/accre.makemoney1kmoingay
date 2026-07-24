export type FulfillmentInput = {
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
};

export type FulfillmentResult = {
  success: boolean;
  providerOrderId?: string;
  deliveryData?: {
    type: string;
    content: string;
    raw?: unknown;
  };
  rawResponse?: unknown;
  errorMessage?: string;
};

export interface ProductProviderAdapter {
  code: string;
  fulfillOrder(input: FulfillmentInput): Promise<FulfillmentResult>;
}
