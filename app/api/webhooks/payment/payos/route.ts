import { after, NextResponse } from "next/server";
import {
  verifyPayOSWebhook,
} from "@/lib/payments/payos-service";
import { enforceRequestBodyLimit } from "@/lib/security/request";
import { confirmPaymentAndCreateFulfillmentJob } from "@/lib/services/payment-processing-service";
import { processFulfillmentJobUntilSettled } from "@/lib/services/fulfillment-follow-through";
import { processTelegramNotificationBatch } from "@/lib/telegram/notifications";
import { runAdminAlertCycle } from "@/lib/services/admin-alert-service";

export const maxDuration = 60;

function schedulePostPaymentWork(result: Awaited<ReturnType<typeof confirmPaymentAndCreateFulfillmentJob>>) {
  if (!result.ok || !["MATCHED", "PAYMENT_REVIEW"].includes(result.status)) return;

  after(async () => {
    if (result.status === "MATCHED" && result.fulfillmentJob?.id) {
      try {
        await processFulfillmentJobUntilSettled(result.fulfillmentJob.id, "PAYOS_WEBHOOK_KICK");
      } catch (error) {
        const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";
        console.error("payOS fulfillment queue kick failed", {
          orderCode: result.orderCode,
          error: message.slice(0, 160),
        });
      }
    }
    if (result.status === "MATCHED") {
      try {
        if (result.orderCode) {
          for (let batch = 0; batch < 4; batch += 1) {
            const notifications = await processTelegramNotificationBatch(25, {}, result.orderCode);
            if (notifications.claimed < 25) break;
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";
        console.error("payOS Telegram queue kick failed", {
          orderCode: result.orderCode,
          error: message.slice(0, 160),
        });
      }
    }
    try {
      await runAdminAlertCycle(25);
    } catch (error) {
      const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";
      console.error("payOS admin alert queue kick failed", {
        orderCode: result.orderCode,
        error: message.slice(0, 160),
      });
    }
  });
}

export async function POST(request: Request) {
  const tooLarge = enforceRequestBodyLimit(request, 64 * 1024);
  if (tooLarge) return tooLarge;
  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid JSON body." },
      { status: 400 },
    );
  }

  let verifiedData;

  try {
    verifiedData = await verifyPayOSWebhook(payload);
  } catch (error) {
    console.error("payOS webhook verify failed", error);

    return NextResponse.json(
      { ok: false, message: "Invalid payOS webhook signature." },
      { status: 400 },
    );
  }

  try {
    const result = await confirmPaymentAndCreateFulfillmentJob({
      amount: verifiedData.amount,
      description: verifiedData.description,
      payosOrderCode: verifiedData.orderCode,
      providerCode: "PAYOS",
      rawPayload: payload,
      transactionId: verifiedData.reference,
      verifiedPayOSData: verifiedData,
    });

    schedulePostPaymentWork(result);

    return NextResponse.json({
      ok: true,
      result,
    });
  } catch (error) {
    console.error("payOS webhook processing failed", error);

    return NextResponse.json(
      { ok: false, message: "Webhook processing failed." },
      { status: 500 },
    );
  }
}
