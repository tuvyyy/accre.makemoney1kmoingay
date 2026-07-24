import { NextResponse } from "next/server";
import { getPublicOrderByCode } from "@/lib/db";
import { getOrderAuthorization } from "@/lib/auth/order-access";
import { clientAddress } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const limit = await consumeRateLimit({ scope: "order-lookup", subject: clientAddress(request), limit: 30, windowSeconds: 900 });
  if (!limit.allowed) return NextResponse.json({ ok: false, message: "Too many requests" }, { status: 429 });
  const order = await getPublicOrderByCode(code, await getOrderAuthorization(request, undefined, code));

  if (!order) {
    return NextResponse.json(
      { ok: false, message: "Không tìm thấy đơn hàng" },
      { status: 404 },
    );
  }

  return NextResponse.json({
    ok: true,
    data: order,
  });
}
