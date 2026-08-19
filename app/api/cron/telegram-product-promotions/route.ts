import { NextResponse } from "next/server";
import { requireCronSecret } from "@/lib/api-auth";
import { enqueueScheduledTelegramProductPromotion } from "@/lib/db/telegram-notifications";
import { processTelegramNotificationBatch } from "@/lib/telegram/notifications";
import { telegramPromotionSlot } from "@/lib/telegram/promotion-schedule";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const authError = requireCronSecret(request);
  if (authError) return authError;

  if (process.env.TELEGRAM_PRODUCT_PROMOTIONS_ENABLED === "false") {
    return NextResponse.json({ ok: true, queued: false, reason: "DISABLED" }, {
      headers: { "Cache-Control": "no-store" },
    });
  }

  const schedule = telegramPromotionSlot();
  const promotion = await enqueueScheduledTelegramProductPromotion(schedule.key);
  const delivery = promotion.queued && promotion.recipientCount > 0
    ? await processTelegramNotificationBatch(25)
    : null;

  return NextResponse.json({ ok: true, schedule, ...promotion, delivery }, {
    headers: { "Cache-Control": "no-store" },
  });
}
