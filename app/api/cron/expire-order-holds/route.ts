import { NextResponse } from "next/server";
import { requireCronSecret } from "@/lib/api-auth";
import { processExpiredOrderHolds } from "@/lib/services/order-expiration-worker";
import { processTelegramExpirationNotifications } from "@/lib/telegram/notifications";
import { validOrderExpirationSignature } from "@/lib/security/expiration-worker-auth";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function run(request: Request) {
  const authError = requireCronSecret(request);
  const signedWorker = validOrderExpirationSignature(request, env.cronSecret);
  if (authError && !signedWorker) return authError;

  const result = await processExpiredOrderHolds(5);
  const notifications = await processTelegramExpirationNotifications(25);
  return NextResponse.json({ ok: true, ...result, results: signedWorker ? undefined : result.results, notifications }, {
    headers: { "Cache-Control": "no-store" },
  });
}

export const GET = run;
export const POST = run;
