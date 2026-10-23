import "server-only";
import { after } from "next/server";
import { getTelegramNotificationProduct } from "@/lib/db/telegram-notifications";
import { processTelegramNotificationEvent } from "./notifications";

export function scheduleTelegramStockNotifications(shopProductId: string) {
  // The inventory transaction has committed before this is scheduled. Keep
  // Telegram latency and retries out of the successful import response.
  after(async () => {
    try {
      const product = await getTelegramNotificationProduct(shopProductId);
      if (!product?.latest_stock_event_id) return;
      // Scope the kick to this stock event so a restock never drains unrelated
      // broadcasts. Claims remain atomic across concurrent imports/workers.
      for (let batch = 0; batch < 4; batch += 1) {
        const result = await processTelegramNotificationEvent(product.latest_stock_event_id, 25);
        if (result.claimed < 25) break;
      }
    } catch (error) {
      console.error("Telegram inventory notification kick failed", {
        shopProductId,
        error: error instanceof Error ? error.message.slice(0, 160) : "UNKNOWN_ERROR",
      });
    }
  });
}
