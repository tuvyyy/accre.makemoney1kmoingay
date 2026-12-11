import { NextResponse } from "next/server";
import { requireCronSecret } from "@/lib/api-auth";
import { reconcilePendingTelegramPayOSPayments } from "@/lib/payments/payos-service";
import { reconcileAndDispatchPayOSPayment } from "@/lib/services/payment-reconciliation-service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const authError = requireCronSecret(request);
  if (authError) return authError;

  const result = await reconcilePendingTelegramPayOSPayments(5, reconcileAndDispatchPayOSPayment);
  return NextResponse.json({ ok: true, ...result }, {
    headers: { "Cache-Control": "no-store" },
  });
}
