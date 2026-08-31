import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import { enforceRequestBodyLimit } from "@/lib/security/request";
import { recordFullOrderRefund } from "@/lib/services/order-refund-service";

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const authError = enforceRequestBodyLimit(request, 8 * 1024)
    ?? await requireAdminApi(request, { permission: "finance.write", mutation: true, reauth: true });
  if (authError) return authError;

  const { code } = await params;
  const body = await request.json().catch(() => null) as { external_reference?: unknown; reason?: unknown } | null;
  const externalReference = typeof body?.external_reference === "string" ? body.external_reference.trim() : "";
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (!code || externalReference.length < 3 || externalReference.length > 200 || reason.length < 5 || reason.length > 500) {
    return NextResponse.json({ ok: false, message: "Nhập mã giao dịch hoàn và lý do hợp lệ." }, { status: 400 });
  }

  const session = await getAdminSession();
  try {
    const result = await recordFullOrderRefund({
      actorId: session?.adminId,
      externalReference,
      orderCode: code,
      reason,
    });
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    const databaseCode = (error as { code?: string })?.code;
    const codeValue = databaseCode === "23505"
      ? "REFUND_REFERENCE_ALREADY_USED"
      : error instanceof Error ? error.message : "ORDER_REFUND_FAILED";
    const messages: Record<string, string> = {
      FULFILLMENT_IN_PROGRESS: "Kho đang xử lý đơn. Chờ kết quả trước khi hoàn tiền để tránh vừa hoàn vừa giao hàng.",
      FULFILLMENT_RECONCILIATION_REQUIRED: "Kết quả giao hàng chưa rõ. Phải đối soát nguồn trước khi hoàn tiền.",
      LEGACY_REFUND_ALREADY_RECORDED: "Đơn đã được ghi nhận hoàn tiền từ luồng cũ; không thể tạo thêm bản ghi.",
      ORDER_ALREADY_REFUNDED: "Đơn đã có một giao dịch hoàn tiền khác.",
      ORDER_NOT_FOUND: "Không tìm thấy đơn hàng.",
      ORDER_NOT_PAID: "Đơn chưa có thanh toán hợp lệ để hoàn.",
      PAYMENT_REVIEW_MUST_USE_QUEUE: "Khoản tiền bất thường phải được xử lý tại trang Thanh toán.",
      REPLACEMENT_IN_PROGRESS: "Hàng bảo hành đang được cấp. Chờ kết quả trước khi hoàn tiền.",
      REPLACEMENT_RECONCILIATION_REQUIRED: "Kết quả cấp hàng bảo hành chưa rõ; phải đối soát trước khi hoàn tiền.",
      REFUND_REFERENCE_ALREADY_USED: "Mã giao dịch hoàn này đã được dùng cho đơn khác.",
    };
    const status = codeValue === "ORDER_NOT_FOUND" ? 404 : Object.hasOwn(messages, codeValue) ? 409 : 500;
    return NextResponse.json({
      code: codeValue,
      message: messages[codeValue] ?? "Không thể ghi nhận hoàn tiền.",
      ok: false,
    }, { status });
  }
}
