import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import { enforceRequestBodyLimit } from "@/lib/security/request";
import { resolvePaymentReviewAsRefunded } from "@/lib/services/payment-review-service";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const authError = enforceRequestBodyLimit(request, 8 * 1024)
    ?? await requireAdminApi(request, { permission: "finance.write", mutation: true, reauth: true });
  if (authError) return authError;

  const { id } = await params;
  const body = await request.json().catch(() => null) as { note?: unknown; refund_reference?: unknown } | null;
  const note = typeof body?.note === "string" ? body.note.trim() : "";
  const refundReference = typeof body?.refund_reference === "string" ? body.refund_reference.trim() : "";
  if (!UUID_PATTERN.test(id) || note.length < 5 || note.length > 500 || refundReference.length < 3 || refundReference.length > 200) {
    return NextResponse.json({ ok: false, message: "Nhập mã hoàn tiền và ghi chú đối soát hợp lệ." }, { status: 400 });
  }

  const session = await getAdminSession();
  try {
    const result = await resolvePaymentReviewAsRefunded({
      actorId: session?.adminId,
      eventId: id,
      note,
      refundReference,
    });
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    const code = error instanceof Error ? error.message : "PAYMENT_REVIEW_FAILED";
    const messages: Record<string, string> = {
      PAYMENT_EVENT_NOT_FOUND: "Không tìm thấy giao dịch thanh toán.",
      PAYMENT_REVIEW_NOT_PENDING: "Mục đối soát này đã được xử lý hoặc không còn chờ xử lý.",
      PAYMENT_REVIEW_ORDER_CHANGED: "Liên kết đơn hàng đã thay đổi; hãy tải lại trang.",
    };
    return NextResponse.json({ ok: false, code, message: messages[code] ?? "Không thể đóng mục đối soát." }, {
      status: code === "PAYMENT_EVENT_NOT_FOUND" ? 404 : Object.hasOwn(messages, code) ? 409 : 500,
    });
  }
}
