import type { Order, PaymentReviewReason } from "@/types";

export type AdminOrderIssueKind =
  | "PAYMENT_REVIEW"
  | "FULFILLMENT_UNKNOWN"
  | "FULFILLMENT_FAILED"
  | "MANUAL_DELIVERY"
  | "PAID_WAITING"
  | "PROCESSING_STALLED";

export type AdminOrderOperationContext = Pick<Order,
  | "fulfillment_type"
  | "payment_review_reason"
  | "payment_review_required"
  | "status"
> & {
  issue_kind?: AdminOrderIssueKind | null;
  latest_fulfillment_error?: string | null;
  latest_fulfillment_status?: string | null;
};

export type AdminOrderOperation = {
  actionLabel: string;
  actionTarget: "ORDER" | "PAYMENTS";
  cause: string;
  kind: AdminOrderIssueKind;
  nextAction: string;
  priority: "CRITICAL" | "HIGH" | "NORMAL";
  systemAction: string;
  title: string;
};

function paymentCause(reason?: PaymentReviewReason | null) {
  if (reason === "AMOUNT_MISMATCH") return "Số tiền nhận được không khớp số tiền phải thanh toán của đơn.";
  if (reason === "MULTIPLE_PAYMENT") return "Hệ thống ghi nhận nhiều giao dịch thanh toán cho cùng một đơn.";
  if (reason === "LATE_AFTER_CANCELLATION") return "Tiền đến sau khi đơn đã hết hạn hoặc đã bị hủy.";
  return "Giao dịch chưa thể ghép an toàn với một đơn hàng hợp lệ.";
}

export function getAdminOrderOperation(order: AdminOrderOperationContext): AdminOrderOperation | null {
  const inferredKind: AdminOrderIssueKind | null = order.payment_review_required
    ? "PAYMENT_REVIEW"
    : order.latest_fulfillment_status === "UNKNOWN"
      ? "FULFILLMENT_UNKNOWN"
      : order.status === "LOI_API" || order.latest_fulfillment_status === "FAILED_SAFE"
        ? "FULFILLMENT_FAILED"
        : order.status === "CHO_XU_LY_THU_CONG" || order.status === "DANG_XU_LY"
          ? "MANUAL_DELIVERY"
          : order.status === "DA_THANH_TOAN"
            ? "PAID_WAITING"
            : order.status === "DANG_GOI_API"
              ? "PROCESSING_STALLED"
              : null;
  const kind = Object.prototype.hasOwnProperty.call(order, "issue_kind")
    ? order.issue_kind ?? null
    : inferredKind;

  if (kind === "PAYMENT_REVIEW") return {
    actionLabel: "Đối soát thanh toán",
    actionTarget: "PAYMENTS",
    cause: paymentCause(order.payment_review_reason),
    kind,
    nextAction: "Kiểm tra giao dịch. Nếu phải hoàn, chuyển tiền thực tế trước rồi ghi nhận mã hoàn tiền.",
    priority: "CRITICAL",
    systemAction: "Đã khóa giao hàng và đưa giao dịch vào hàng chờ đối soát để tránh giao nhầm.",
    title: "Thanh toán cần đối soát",
  };

  if (kind === "FULFILLMENT_UNKNOWN") return {
    actionLabel: "Đối soát với nguồn",
    actionTarget: "ORDER",
    cause: order.latest_fulfillment_error || "Kết nối bị ngắt sau khi gửi yêu cầu nên chưa biết nguồn đã tạo đơn hay chưa.",
    kind,
    nextAction: "Tra đơn tại nguồn rồi xác nhận một trong hai kết quả: chưa tạo đơn hoặc đã giao thành công.",
    priority: "CRITICAL",
    systemAction: "Đã khóa tự thử lại và khóa giao thủ công để tránh cấp hàng hai lần.",
    title: "Không xác định kết quả giao hàng",
  };

  if (kind === "FULFILLMENT_FAILED") return {
    actionLabel: "Xử lý lỗi giao hàng",
    actionTarget: "ORDER",
    cause: order.latest_fulfillment_error || "Nguồn hoặc kho nội bộ trả lỗi trước khi hoàn tất giao hàng.",
    kind,
    nextAction: "Kiểm tra nguồn, sau đó thử lại, đổi nguồn hoặc giao thủ công theo trạng thái được phép.",
    priority: "HIGH",
    systemAction: "Lần giao lỗi đã dừng an toàn; khách chưa được đánh dấu là đã nhận hàng.",
    title: "Giao hàng thất bại",
  };

  if (kind === "PROCESSING_STALLED") return {
    actionLabel: "Kiểm tra tiến trình giao",
    actionTarget: "ORDER",
    cause: "Đơn ở trạng thái đang gọi nguồn nhưng tiến trình không kết thúc trong thời gian dự kiến.",
    kind,
    nextAction: "Mở đơn và kiểm tra job gần nhất. Không giao tay nếu job vẫn có khả năng đang chạy.",
    priority: "HIGH",
    systemAction: "Khóa idempotency vẫn ngăn hệ thống tạo thêm một lần giao trùng cho đơn này.",
    title: "Tiến trình giao hàng bị treo",
  };

  if (kind === "MANUAL_DELIVERY") return {
    actionLabel: "Giao hàng cho khách",
    actionTarget: "ORDER",
    cause: order.fulfillment_type === "MANUAL"
      ? "Sản phẩm được cấu hình để admin chuẩn bị và giao thủ công."
      : "Đơn đã được chuyển sang hàng chờ admin xử lý sau khi luồng tự động dừng.",
    kind,
    nextAction: "Kiểm tra đúng sản phẩm và khách nhận, sau đó nhập nội dung giao hàng và xác nhận đã giao.",
    priority: "NORMAL",
    systemAction: "Thanh toán đã được giữ nguyên; hệ thống chưa tự mua hoặc cấp thêm hàng.",
    title: "Đơn đang chờ admin giao",
  };

  if (kind === "PAID_WAITING") return {
    actionLabel: "Bắt đầu giao hàng",
    actionTarget: "ORDER",
    cause: "Thanh toán đã được xác nhận nhưng đơn chưa có kết quả giao hàng.",
    kind,
    nextAction: "Kiểm tra nguồn đã gắn và bắt đầu giao tự động hoặc giao thủ công đúng cấu hình sản phẩm.",
    priority: "NORMAL",
    systemAction: "Đơn đã được đánh dấu đã nhận tiền và chưa được tính là đã giao cho khách.",
    title: "Đã nhận tiền, chưa giao hàng",
  };

  return null;
}
