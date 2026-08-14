import { NextResponse } from "next/server";
import { requireCronSecret } from "@/lib/api-auth";
import { processTelegramNotificationBatch } from "@/lib/telegram/notifications";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const authError = requireCronSecret(request);
  if (authError) return authError;

  const result = await processTelegramNotificationBatch(25);
  return NextResponse.json({ ok: true, ...result }, {
    headers: { "Cache-Control": "no-store" },
  });
}
