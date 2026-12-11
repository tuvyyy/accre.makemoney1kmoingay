import { NextResponse } from "next/server";
import { getCustomerSession, requirePreauthCsrf } from "@/lib/auth/session";
import { getProductBySlug } from "@/lib/db";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { hasTrackingSchema } from "@/lib/tracking/schema";
import { applyTrackingCookies, resolveTrackingContext } from "@/lib/tracking/visitor";
import {
  validateVoucher,
  voucherIdentityHash,
  voucherPublicMessage,
} from "@/lib/services/voucher-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 4 * 1024) ?? await requirePreauthCsrf(request);
  if (blocked) return blocked;
  const rateLimit = await consumeRateLimit({
    scope: "voucher-preview",
    subject: clientAddress(request),
    limit: 30,
    windowSeconds: 300,
  });
  if (!rateLimit.allowed) {
    return NextResponse.json({ ok: false, message: "Bạn thao tác quá nhanh. Vui lòng thử lại sau." }, { status: 429 });
  }

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || Object.keys(body).some((key) => key !== "code" && key !== "product_slug")) {
    return NextResponse.json({ ok: false, message: "Dữ liệu mã giảm giá không hợp lệ." }, { status: 400 });
  }
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const productSlug = typeof body.product_slug === "string" ? body.product_slug.trim() : "";
  if (!code || code.length > 64 || !productSlug || productSlug.length > 200) {
    return NextResponse.json({ ok: false, message: "Dữ liệu mã giảm giá không hợp lệ." }, { status: 400 });
  }

  const product = await getProductBySlug(productSlug);
  if (!product || !product.is_active) {
    return NextResponse.json({ ok: false, message: "Sản phẩm không còn khả dụng." }, { status: 404 });
  }
  const subtotal = Math.round(Number(product.sell_price));
  if (!Number.isSafeInteger(subtotal) || subtotal < 0) {
    return NextResponse.json({ ok: false, message: "Giá sản phẩm hiện tại không hợp lệ." }, { status: 409 });
  }

  const customer = await getCustomerSession();
  const tracking = await hasTrackingSchema()
    ? await resolveTrackingContext(request, {
        customerId: customer?.customer_id ?? null,
        landingPath: `/checkout/${productSlug}`,
      })
    : null;
  const validation = await validateVoucher({
    code,
    subtotal,
    customerId: customer?.customer_id ?? null,
    identityHash: customer ? null : voucherIdentityHash(tracking?.context.visitorId),
  });

  const belowPayOSMinimum = validation.valid && validation.finalAmount < 2_000;
  const response = validation.valid && validation.voucher && !belowPayOSMinimum
    ? NextResponse.json({
        ok: true,
        data: {
          code: validation.voucher.code_normalized,
          subtotal: validation.subtotal,
          discount_amount: validation.discountAmount,
          final_amount: validation.finalAmount,
        },
      })
    : NextResponse.json({
        ok: false,
        error_code: belowPayOSMinimum ? "BELOW_MIN_PAYABLE_AMOUNT" : validation.errorCode,
        message: belowPayOSMinimum
          ? "Mã giảm giá làm số tiền thanh toán còn dưới 2.000đ nên chưa thể thanh toán qua PayOS."
          : voucherPublicMessage(validation.errorCode ?? "INVALID_CONFIGURATION"),
      }, { status: 400 });
  response.headers.set("Cache-Control", "no-store");
  if (tracking) applyTrackingCookies(response, tracking);
  return response;
}
