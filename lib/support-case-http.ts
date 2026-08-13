import { NextResponse } from "next/server";

export function supportCaseErrorResponse(error: unknown, admin = false) {
  const code = error instanceof Error ? error.message : "CASE_FAILED";
  const publicMessages: Record<string, string> = {
    CASE_ACCESS_DENIED: "Không tìm thấy yêu cầu hoặc bạn không có quyền truy cập.",
    CASE_CREATE_FAILED: "Không thể gửi yêu cầu lúc này.",
    CASE_NOT_FOUND: "Không tìm thấy yêu cầu hoặc bạn không có quyền truy cập.",
    CASE_TERMINAL: "Yêu cầu này đã kết thúc. Hãy tạo yêu cầu mới nếu phát sinh vấn đề khác.",
    CASE_CANNOT_CANCEL: "Yêu cầu đã được xử lý nên không thể hủy.",
    CASE_NOT_REPLACEABLE: "Yêu cầu chưa ở trạng thái có thể cấp hàng thay thế.",
    TARGET_FULFILLMENT_MISSING: "Không tìm thấy lần giao hàng cần thay thế.",
    REPLACEMENT_SOURCE_UNAVAILABLE: "Nguồn hàng thay thế không còn khả dụng.",
    ORDER_NOT_DELIVERED: "Chỉ có thể cấp hàng thay thế cho đơn đã giao.",
    ORDER_ACCESS_DENIED: "Không tìm thấy đơn hàng hoặc bạn không có quyền truy cập.",
  };
  const status = code.includes("ACCESS_DENIED") || code === "CASE_NOT_FOUND" ? 404
    : code === "CASE_TERMINAL" || code === "CASE_CANNOT_CANCEL" || code.startsWith("INVALID_CASE_TRANSITION") ? 409
      : 400;
  return NextResponse.json({
    ok: false,
    message: publicMessages[code] ?? (admin
      ? `Không thể xử lý yêu cầu (${code.split(":")[0]}).`
      : "Không thể xử lý yêu cầu lúc này."),
  }, { status });
}
