import "server-only";
import { after } from "next/server";
import { withDatabaseReadRetry } from "@/lib/database";
import { processTelegramNotificationBatch } from "./notifications";

type OrderNotificationScope =
  | { orderCode: string }
  | { orderId: string }
  | { fulfillmentJobId: string };

// Call after the delivery transaction commits. Each claim is scoped to the
// order and idempotent, including when another worker already sent it.
export function scheduleTelegramOrderNotifications(scope: OrderNotificationScope) {
  after(async () => {
    try {
      let orderCode: string | undefined;
      if ("orderCode" in scope) {
        orderCode = scope.orderCode;
      } else {
        const [row] = "orderId" in scope
          ? await withDatabaseReadRetry((sql) => sql<Array<{ order_code: string }>>`
              select order_code from private.orders where id = ${scope.orderId} limit 1
            `)
          : await withDatabaseReadRetry((sql) => sql<Array<{ order_code: string }>>`
              select order_code from private.fulfillment_jobs where id = ${scope.fulfillmentJobId} limit 1
            `);
        orderCode = row?.order_code;
      }
      if (orderCode) {
        for (let batch = 0; batch < 4; batch += 1) {
          const result = await processTelegramNotificationBatch(25, {}, orderCode);
          if (result.claimed < 25) break;
        }
      }
    } catch (error) {
      console.error("Telegram order notification kick failed", {
        ...scope,
        error: error instanceof Error ? error.message.slice(0, 160) : "UNKNOWN_ERROR",
      });
    }
  });
}
