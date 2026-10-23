import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import { enforceRequestBodyLimit } from "@/lib/security/request";
import { scheduleTelegramOrderNotifications } from "@/lib/telegram/order-notifications";
import {
  reconcileUnknownFulfillment,
  type FulfillmentReconciliationOutcome,
} from "@/lib/services/fulfillment-reconciliation-service";

type ReconciliationBody = {
  delivery_content?: unknown;
  outcome?: unknown;
  provider_order_id?: unknown;
  reason?: unknown;
};

const OUTCOMES = new Set<FulfillmentReconciliationOutcome>([
  "CONFIRMED_NOT_CREATED",
  "CONFIRMED_DELIVERED",
]);

export async function POST(
  request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const authError = enforceRequestBodyLimit(request, 16 * 1024)
    ?? await requireAdminApi(request, { permission: "fulfillment.write", mutation: true, reauth: true });
  if (authError) return authError;

  const body = await request.json().catch(() => null) as ReconciliationBody | null;
  const outcome = typeof body?.outcome === "string" && OUTCOMES.has(body.outcome as FulfillmentReconciliationOutcome)
    ? body.outcome as FulfillmentReconciliationOutcome
    : null;
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  const deliveryContent = typeof body?.delivery_content === "string" ? body.delivery_content.trim() : "";
  const providerOrderId = typeof body?.provider_order_id === "string" ? body.provider_order_id.trim() : "";

  if (!outcome || reason.length < 5 || reason.length > 500) {
    return NextResponse.json({ ok: false, message: "Chọn kết quả và nhập lý do đối soát từ 5–500 ký tự." }, { status: 400 });
  }
  if (providerOrderId.length > 200) {
    return NextResponse.json({ ok: false, message: "Mã đơn tại nguồn không được vượt quá 200 ký tự." }, { status: 400 });
  }
  if (outcome === "CONFIRMED_DELIVERED" && (!deliveryContent || deliveryContent.length > 10_000)) {
    return NextResponse.json({ ok: false, message: "Nhập nội dung giao cho khách, tối đa 10.000 ký tự." }, { status: 400 });
  }

  const { code } = await params;
  const session = await getAdminSession();
  try {
    const result = await reconcileUnknownFulfillment({
      actorId: session?.adminId,
      deliveryContent,
      orderCode: code,
      outcome,
      providerOrderId,
      reason,
    });
    scheduleTelegramOrderNotifications({ orderCode: code });
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    const code = error instanceof Error ? error.message : "RECONCILIATION_FAILED";
    const messages: Record<string, string> = {
      DELIVERY_CONTENT_REQUIRED: "Phải nhập nội dung nguồn đã giao cho khách.",
      ORDER_CHANGED_BEFORE_RECONCILIATION: "Đơn đã thay đổi trong lúc đối soát. Hãy tải lại trang.",
      ORDER_FINALIZED: "Đơn đã hủy hoặc hoàn tiền, không thể ghi nhận giao hàng.",
      ORDER_NOT_FOUND: "Không tìm thấy đơn hàng.",
      ORDER_NOT_PAID: "Đơn chưa xác nhận thanh toán nên không thể đối soát giao hàng.",
      PAYMENT_REVIEW_REQUIRED: "Đơn có khoản tiền bất thường đang chờ đối soát; không được giao thêm hàng.",
      RECONCILIATION_NOT_PENDING: "Không còn kết quả giao hàng nào đang chờ đối soát.",
      RETRY_JOB_CREATE_FAILED: "Không thể tạo lượt giao mới.",
    };
    const status = code === "ORDER_NOT_FOUND" ? 404
      : code === "DELIVERY_CONTENT_REQUIRED" ? 400
        : Object.hasOwn(messages, code) ? 409 : 500;
    return NextResponse.json({
      code,
      ok: false,
      message: messages[code] ?? "Không thể lưu kết quả đối soát.",
    }, { status });
  }
}
