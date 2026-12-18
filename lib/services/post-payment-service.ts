import "server-only";
import { processFulfillmentJobUntilSettled } from "@/lib/services/fulfillment-follow-through";
import { processTelegramNotificationBatch } from "@/lib/telegram/notifications";
import { scheduleTelegramOrderNotifications } from "@/lib/telegram/order-notifications";

export type ConfirmedPaymentResult = {
  ok: boolean;
  status: string;
  orderCode?: string;
  fulfillmentJob?: { id: string };
};

// Every authenticated payment entry point must drain the outbox too. Vercel
// does not run the local development worker between requests.
export async function dispatchConfirmedPayment(result: ConfirmedPaymentResult) {
  if (!result.ok || result.status !== "MATCHED") return;
  try {
    if (result.fulfillmentJob?.id) {
      await processFulfillmentJobUntilSettled(result.fulfillmentJob.id, "PAYMENT_RECONCILIATION_KICK");
    }
  } catch (error) {
    console.error("Post-payment fulfillment failed", {
      orderCode: result.orderCode,
      error: error instanceof Error ? error.message.slice(0, 160) : "UNKNOWN_ERROR",
    });
  }
  try {
    if (result.orderCode) {
      const notifications = await processTelegramNotificationBatch(10, {}, result.orderCode);
      if (notifications?.claimed >= 10) scheduleTelegramOrderNotifications({ orderCode: result.orderCode });
    }
  } catch (error) {
    console.error("Post-payment Telegram delivery failed", {
      orderCode: result.orderCode,
      error: error instanceof Error ? error.message.slice(0, 160) : "UNKNOWN_ERROR",
    });
  }
}
