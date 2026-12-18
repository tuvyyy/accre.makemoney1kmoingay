import { after, NextResponse } from "next/server";
import { getOrderAuthorization } from "@/lib/auth/order-access";
import { requirePreauthCsrf } from "@/lib/auth/session";
import { getPublicOrderByCode } from "@/lib/db";
import { reconcilePayOSPaymentForOrder } from "@/lib/payments/payos-service";
import { dispatchConfirmedPayment } from "@/lib/services/post-payment-service";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { clientAddress } from "@/lib/security/request";

export const maxDuration = 60;

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const blocked = await requirePreauthCsrf(request);
  if (blocked) return blocked;
  // The payment page polls every three seconds. Keep enough headroom for the
  // three-minute QR window while still limiting abusive reconciliation traffic.
  const rateLimit = await consumeRateLimit({ scope: "payos-reconcile", subject: clientAddress(request), limit: 90, windowSeconds: 300 });
  if (!rateLimit.allowed) return NextResponse.json({ ok: false, message: "Too many requests" }, { status: 429 });
  const { code } = await params;
  const authorizedOrder = await getPublicOrderByCode(
    code,
    await getOrderAuthorization(request, undefined, code),
    { requireAccess: true },
  );
  if (!authorizedOrder) return NextResponse.json({ ok: false, message: "Order access denied" }, { status: 403 });

  try {
    const result = await reconcilePayOSPaymentForOrder(code);
    // Tell the customer the payment landed right away; buying from the supplier
    // and sending the account run after the response.
    after(() => dispatchConfirmedPayment(result));
    return NextResponse.json({ ok: true, data: result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("payOS reconciliation failed", error);
    return NextResponse.json({ ok: false, message: "Không thể kiểm tra giao dịch lúc này" }, { status: 502 });
  }
}
