import "server-only";
import { processVerifiedPayOSWebhook } from "@/lib/payments/payos-service";
import type { PaymentProcessResult, PaymentWebhookInput } from "@/lib/payments/types";

export async function processPaymentWebhook(input: PaymentWebhookInput): Promise<PaymentProcessResult> {
  if (input.providerCode.toUpperCase() !== "PAYOS") {
    return { success: false, status: "ERROR", message: "Unsupported payment provider" };
  }
  const result = await processVerifiedPayOSWebhook({
    accountNumber: "",
    amount: input.amount,
    code: "00",
    currency: "VND",
    desc: "Verified payment",
    description: input.description,
    orderCode: 0,
    paymentLinkId: "",
    reference: input.transactionId ?? "",
    transactionDateTime: new Date().toISOString(),
  }, input.rawPayload ?? {});
  return {
    success: result.ok,
    status: result.status as PaymentProcessResult["status"],
    orderCode: "orderCode" in result ? result.orderCode : undefined,
    message: result.message,
  };
}
