import "server-only";

import { reconcilePayOSPaymentForOrder } from "@/lib/payments/payos-service";
import { expireUnpaidOrder, getExpiredPendingOrders } from "@/lib/services/order-expiration-service";

export async function processExpiredOrderHolds(limit = 20) {
  const orders = await getExpiredPendingOrders(limit);
  const results: Array<{ ok: boolean; orderCode: string; status: string }> = [];

  for (const order of orders) {
    try {
      const result = order.payos_order_code
        ? await reconcilePayOSPaymentForOrder(order.order_code)
        : await expireUnpaidOrder(order.order_code, { reason: "Checkout expired before payment" });
      results.push({ ok: result.ok, orderCode: order.order_code, status: String(result.status) });
    } catch {
      // Never release a PayOS order when the authoritative remote check fails.
      results.push({ ok: false, orderCode: order.order_code, status: "CHECK_FAILED" });
    }
  }

  return {
    checked: results.length,
    expired: results.filter((result) => result.status === "EXPIRED").length,
    matched: results.filter((result) => result.status === "MATCHED").length,
    results,
  };
}
