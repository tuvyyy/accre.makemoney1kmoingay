import { NextResponse } from "next/server";
import { getOrderAuthorization } from "@/lib/auth/order-access";
import { requirePreauthCsrf } from "@/lib/auth/session";
import { getPublicOrderByCode } from "@/lib/db";
import { reconcilePayOSPaymentForOrder } from "@/lib/payments/payos-service";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { clientAddress } from "@/lib/security/request";

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const blocked = await requirePreauthCsrf(request);
  if (blocked) return blocked;
  // The payment page polls every five seconds. Keep enough headroom for a full
  // five-minute QR window while still limiting abusive reconciliation traffic.
  const rateLimit = await consumeRateLimit({ scope: "payos-reconcile", subject: clientAddress(request), limit: 90, windowSeconds: 300 });
  if (!rateLimit.allowed) return NextResponse.json({ ok: false, message: "Too many requests" }, { status: 429 });
  const { code } = await params;
  const authorizedOrder = await getPublicOrderByCode(code, await getOrderAuthorization(request));
  if (!authorizedOrder) return NextResponse.json({ ok: false, message: "Order access denied" }, { status: 403 });

  try {
    const result = await reconcilePayOSPaymentForOrder(code);
    return NextResponse.json({ ok: true, data: result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("payOS reconciliation failed", error);
    return NextResponse.json({ ok: false, message: "Không thể kiểm tra giao dịch lúc này" }, { status: 502 });
  }
}
