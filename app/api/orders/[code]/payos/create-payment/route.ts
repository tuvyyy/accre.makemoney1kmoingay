import { NextResponse } from "next/server";
import { createPayOSPaymentForOrder } from "@/lib/payments/payos-service";
import { getOrderAuthorization } from "@/lib/auth/order-access";
import { getPublicOrderByCode } from "@/lib/db";
import { requirePreauthCsrf } from "@/lib/auth/session";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const blocked = await requirePreauthCsrf(request);
  if (blocked) return blocked;
  const authorizedOrder = await getPublicOrderByCode(code, await getOrderAuthorization(request));
  if (!authorizedOrder) return NextResponse.json({ ok: false, message: "Order access denied" }, { status: 403 });

  try {
    const payment = await createPayOSPaymentForOrder(code);

    return NextResponse.json({
      ok: true,
      data: {
        amount: payment.amount,
        checkoutUrl: payment.checkoutUrl,
        orderCode: payment.orderCode,
        paymentLinkId: payment.paymentLinkId,
        qrCode: payment.qrCode,
      },
    });
  } catch (error) {
    console.error("create payOS payment failed", error);

    return NextResponse.json(
      {
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : "Không thể tạo link thanh toán payOS.",
      },
      { status: 400 },
    );
  }
}
