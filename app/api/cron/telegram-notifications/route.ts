import { NextResponse } from "next/server";
import { requireCronSecret } from "@/lib/api-auth";
import { processTelegramNotificationBatch, processTelegramNotificationEvent } from "@/lib/telegram/notifications";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const authError = requireCronSecret(request);
  if (authError) return authError;

  const orderCode = new URL(request.url).searchParams.get("orderCode") ?? undefined;
  const eventId = new URL(request.url).searchParams.get("eventId") ?? undefined;
  if (eventId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(eventId)) {
    return NextResponse.json({ ok: false, message: "Invalid event ID" }, { status: 400 });
  }
  if (eventId && orderCode) {
    return NextResponse.json({ ok: false, message: "Choose one notification scope" }, { status: 400 });
  }
  if (orderCode && !/^[A-Z0-9_-]{6,40}$/i.test(orderCode)) {
    return NextResponse.json({ ok: false, message: "Invalid order code" }, { status: 400 });
  }
  const result = eventId
    ? await processTelegramNotificationEvent(eventId, 25)
    : orderCode
      ? await processTelegramNotificationBatch(25, {}, orderCode)
      : await processTelegramNotificationBatch(25);
  return NextResponse.json({ ok: true, ...result }, {
    headers: { "Cache-Control": "no-store" },
  });
}
