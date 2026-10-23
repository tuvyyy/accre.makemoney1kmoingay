import "server-only";
import { reconcilePayOSPaymentForOrder } from "@/lib/payments/payos-service";
import { dispatchConfirmedPayment } from "@/lib/services/post-payment-service";

export async function reconcileAndDispatchPayOSPayment(orderCode: string) {
  const result = await reconcilePayOSPaymentForOrder(orderCode);
  await dispatchConfirmedPayment(result);
  return result;
}
