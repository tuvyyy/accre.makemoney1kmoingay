import { NextResponse } from "next/server";
import { createOrder } from "@/lib/db";
import { env } from "@/lib/env";
import { createPayOSPaymentForOrder } from "@/lib/payments/payos-service";
import { validateCreateOrderInput } from "@/lib/validations/order";
import { getCustomerSession, requirePreauthCsrf } from "@/lib/auth/session";
import { ORDER_ACCESS_COOKIE, orderAccessCookieName } from "@/lib/auth/order-access";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { applyTrackingCookies, resolveTrackingContext } from "@/lib/tracking/visitor";
import { hasTrackingSchema } from "@/lib/tracking/schema";
import { VoucherOrderError } from "@/lib/services/voucher-service";

export async function POST(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 16 * 1024) ?? await requirePreauthCsrf(request);
  if (blocked) return blocked;
  const rateLimit = await consumeRateLimit({ scope: "create-order", subject: clientAddress(request), limit: 10, windowSeconds: 900 });
  if (!rateLimit.allowed) return NextResponse.json({ ok: false, message: "Too many requests" }, { status: 429 });
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Body JSON không hợp lệ" },
      { status: 400 },
    );
  }

  const validation = validateCreateOrderInput(body);

  if (!validation.ok) {
    return NextResponse.json(
      { ok: false, message: validation.message },
      { status: 400 },
    );
  }

  try {
    const customer = await getCustomerSession();
    const tracking = await hasTrackingSchema()
      ? await resolveTrackingContext(request, {
          customerId: customer?.customer_id ?? null,
          landingPath: `/checkout/${validation.data.product_slug}`,
        })
      : null;
    const created = await createOrder(validation.data, customer?.customer_id, tracking?.context);
    const order = created.order;
    let payosPayment:
      | Awaited<ReturnType<typeof createPayOSPaymentForOrder>>
      | null = null;
    let paymentMessage: string | null = null;

    if (
      env.paymentProvider.toUpperCase() === "PAYOS" &&
      order.status === "CHO_THANH_TOAN"
    ) {
      try {
        payosPayment = await createPayOSPaymentForOrder(order.order_code);
      } catch (payosError) {
        paymentMessage =
          "Đơn đã tạo nhưng chưa tạo được link thanh toán, vui lòng thử lại hoặc liên hệ shop.";
        console.error("Could not create payOS payment link", payosError);
      }
    }

    const response = NextResponse.json({
      ok: true,
      message: paymentMessage,
      data: {
        order_code: order.order_code,
        payment_url: `/order/${order.order_code}/payment`,
        payos_checkout_url: payosPayment?.checkoutUrl ?? null,
        qr_code: payosPayment?.qrCode ?? null,
      },
    });
    response.cookies.set(ORDER_ACCESS_COOKIE, created.accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 24 * 60 * 60,
    });
    response.cookies.set(orderAccessCookieName(order.order_code), created.accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 24 * 60 * 60,
    });
    if (tracking) applyTrackingCookies(response, tracking);
    return response;
  } catch (error) {
    const isVoucherError = error instanceof VoucherOrderError;
    return NextResponse.json(
      {
        ok: false,
        error_code: isVoucherError ? error.voucherCode : undefined,
        message:
          error instanceof Error
            ? error.message
            : "Không thể tạo đơn hàng, vui lòng thử lại",
      },
      { status: isVoucherError ? 409 : 400 },
    );
  }
}
