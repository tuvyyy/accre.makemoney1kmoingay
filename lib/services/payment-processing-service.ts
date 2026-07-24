import type { WebhookData } from "@payos/node";
import { processVerifiedPayOSWebhook } from "@/lib/payments/payos-service";

export type ConfirmPaymentAndCreateFulfillmentJobInput = {
  providerCode: string;
  transactionId?: string | null;
  payosOrderCode?: number | null;
  orderCode?: string | null;
  amount: number;
  description?: string | null;
  rawPayload?: unknown;
  verifiedPayOSData?: WebhookData;
};

export async function confirmPaymentAndCreateFulfillmentJob(
  input: ConfirmPaymentAndCreateFulfillmentJobInput,
) {
  if (input.providerCode.toUpperCase() !== "PAYOS") {
    throw new Error("Unsupported payment provider.");
  }

  const verifiedData: WebhookData = input.verifiedPayOSData ?? {
    accountNumber: "",
    amount: input.amount,
    code: "00",
    currency: "VND",
    desc: "Verified payment",
    description: input.description ?? input.orderCode ?? "",
    orderCode: input.payosOrderCode ?? 0,
    paymentLinkId: "",
    reference: input.transactionId ?? "",
    transactionDateTime: new Date().toISOString(),
  };

  return processVerifiedPayOSWebhook(verifiedData, input.rawPayload ?? verifiedData);
}
