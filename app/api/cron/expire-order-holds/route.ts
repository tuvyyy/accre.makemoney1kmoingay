import { NextResponse } from "next/server";
import { requireCronSecret } from "@/lib/api-auth";
import { processExpiredOrderHolds } from "@/lib/services/order-expiration-worker";

export const dynamic = "force-dynamic";

async function run(request: Request) {
  const authError = requireCronSecret(request);
  if (authError) return authError;

  const result = await processExpiredOrderHolds(20);
  return NextResponse.json({ ok: true, ...result }, {
    headers: { "Cache-Control": "no-store" },
  });
}

export const GET = run;
export const POST = run;
