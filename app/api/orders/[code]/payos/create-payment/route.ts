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
  const authorizedOrder = await getPublicOrderByCode(
    code,
    await getOrderAuthorization(request, undefined, code),
    { requireAccess: true },
  );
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

    const errorMessage = error instanceof Error ? error.message : "";
    let clientMessage = "Lỗi không tạo được QR thanh toán, vui lòng liên hệ admin.";

    if (errorMessage === "Order not found") {
      clientMessage = "Đơn hàng không tồn tại.";
    } else if (errorMessage === "Order is not awaiting payment") {
      clientMessage = "Đơn hàng không còn ở trạng thái chờ thanh toán.";
    } else if (errorMessage === "Payment window expired") {
      clientMessage = "Đơn hàng đã hết hạn thanh toán.";
    } else if (errorMessage === "PAYOS_AMOUNT_TOO_LOW") {
      clientMessage = "Số tiền thanh toán tối thiểu qua PayOS là 2.000đ.";
    }

    return NextResponse.json(
      {
        ok: false,
        message: clientMessage,
      },
      { status: 400 },
    );
  }
}
