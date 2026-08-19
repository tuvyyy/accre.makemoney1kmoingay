import "server-only";
import {
  processVerifiedPayOSWebhook,
  verifyPayOSWebhook,
} from "@/lib/payments/payos-service";
import type { PaymentProcessResult, PaymentWebhookInput } from "@/lib/payments/types";

export async function processPaymentWebhook(input: PaymentWebhookInput): Promise<PaymentProcessResult> {
  if (input.providerCode.toUpperCase() !== "PAYOS") {
    return { success: false, status: "ERROR", message: "Unsupported payment provider" };
  }

  if (!input.rawPayload) {
    return { success: false, status: "ERROR", message: "Missing signed payOS payload" };
  }

  let verifiedData;
  try {
    verifiedData = await verifyPayOSWebhook(input.rawPayload);
  } catch {
    return { success: false, status: "ERROR", message: "Invalid payOS webhook signature" };
  }

  const result = await processVerifiedPayOSWebhook(verifiedData, input.rawPayload);
  return {
    success: result.ok,
    status: result.status as PaymentProcessResult["status"],
    orderCode: "orderCode" in result ? result.orderCode : undefined,
    message: result.message,
  };
}
