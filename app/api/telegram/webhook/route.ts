import { NextResponse } from "next/server";
import { handleTelegramUpdate } from "@/lib/telegram/router";
import { safeEqual } from "@/lib/security/crypto";
import { enforceRequestBodyLimit } from "@/lib/security/request";
import type { TelegramUpdate } from "@/lib/telegram/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_UPDATE_BYTES = 256 * 1024;

export async function POST(request: Request) {
  const tooLarge = enforceRequestBodyLimit(request, MAX_UPDATE_BYTES);
  if (tooLarge) return tooLarge;

  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? "";
  const providedSecret = request.headers.get("x-telegram-bot-api-secret-token");
  if (!safeEqual(providedSecret, expectedSecret)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  let update: TelegramUpdate = {};
  try {
    const parsed: unknown = await request.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      update = parsed as TelegramUpdate;
    }
  } catch {
    // Telegram retries non-2xx webhook responses. Treat malformed updates as consumed/no-op.
  }

  await handleTelegramUpdate(update);
  return NextResponse.json({ ok: true });
}
