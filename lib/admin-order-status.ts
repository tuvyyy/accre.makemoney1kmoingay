import type { Order, OrderStatus } from "@/types";

export type AdminOrderStatusOption = {
  description: string;
  label: string;
  tone: "amber" | "blue" | "green" | "red" | "slate";
  value: OrderStatus;
};

const STATUS_OPTIONS: Record<OrderStatus, AdminOrderStatusOption> = {
  CHO_THANH_TOAN: { description: "Khách chưa được ghi nhận thanh toán.", label: "Chờ thanh toán", tone: "amber", value: "CHO_THANH_TOAN" },
  DA_THANH_TOAN: { description: "Đã nhận tiền và sẵn sàng đưa vào xử lý.", label: "Đã thanh toán", tone: "blue", value: "DA_THANH_TOAN" },
  DANG_XU_LY: { description: "Admin đang kiểm tra hoặc chuẩn bị hàng cho khách.", label: "Đang xử lý", tone: "blue", value: "DANG_XU_LY" },
  DANG_GOI_API: { description: "Hệ thống đang gọi API kho, không đổi thủ công trong lúc chạy.", label: "Đang giao tự động", tone: "blue", value: "DANG_GOI_API" },
  CHO_XU_LY_THU_CONG: { description: "Đã nhận tiền nhưng cần admin giao hàng hoặc xử lý tiếp.", label: "Chờ admin giao hàng", tone: "amber", value: "CHO_XU_LY_THU_CONG" },
  LOI_API: { description: "Đơn gặp lỗi kho/API và cần kiểm tra hoặc thử giao lại.", label: "Đơn lỗi", tone: "red", value: "LOI_API" },
  DA_GIAO_HANG: { description: "Đã giao nội dung cho khách; đơn được tính vào doanh thu.", label: "Đã giao hàng", tone: "green", value: "DA_GIAO_HANG" },
  DA_HUY: { description: "Chỉ dùng cho đơn chưa nhận tiền; đơn không tính doanh thu.", label: "Đã hủy", tone: "slate", value: "DA_HUY" },
  DA_HOAN_TIEN: { description: "Đã có bản ghi hoàn tiền; đơn bị loại khỏi doanh thu.", label: "Đã hoàn tiền", tone: "red", value: "DA_HOAN_TIEN" },
};

const PAID_WORKFLOW_STATUSES: OrderStatus[] = [
  "DA_THANH_TOAN",
  "DANG_XU_LY",
  "CHO_XU_LY_THU_CONG",
  "LOI_API",
  "DA_GIAO_HANG",
];

export function hasReceivedOrderPayment(
  order: Pick<Order, "paid_amount" | "paid_at" | "payment_status">,
) {
  return Boolean(
    order.paid_at
    || Number(order.paid_amount ?? 0) > 0
    || ["PAID", "MATCHED", "REFUNDED"].includes(order.payment_status ?? ""),
  );
}

export function getAdminOrderStatusOption(status: OrderStatus) {
  return STATUS_OPTIONS[status];
}

export function getAdminOrderStatusOptions(
  order: Pick<Order, "paid_amount" | "paid_at" | "payment_status" | "status"> & Pick<Partial<Order>, "payment_review_required">,
) {
  if (order.payment_review_required) return [STATUS_OPTIONS[order.status]];
  if (order.status === "DA_HUY") {
    return [STATUS_OPTIONS.DA_HUY];
  }
  if (order.status === "DA_HOAN_TIEN") {
    return [STATUS_OPTIONS[order.status]];
  }

  if (order.status === "DA_GIAO_HANG") {
    return [STATUS_OPTIONS.DA_GIAO_HANG];
  }

  const statuses: OrderStatus[] = hasReceivedOrderPayment(order)
    ? [...PAID_WORKFLOW_STATUSES]
    : ["CHO_THANH_TOAN", "DA_HUY"];

  if (!statuses.includes(order.status)) statuses.unshift(order.status);
  return statuses.map((status) => STATUS_OPTIONS[status]);
}

export function validateAdminOrderStatusChange(
  order: Pick<Order, "paid_amount" | "paid_at" | "payment_status" | "status"> & Pick<Partial<Order>, "payment_review_required">,
  nextStatus: OrderStatus,
  options: { hasDelivery: boolean },
) {
  if (!STATUS_OPTIONS[nextStatus]) return "INVALID_STATUS";
  if (nextStatus === order.status) return null;
  if (order.payment_review_required) return "PAYMENT_REVIEW_MUST_USE_QUEUE";
  if (nextStatus === "DA_HOAN_TIEN") return "REFUND_MUST_USE_WORKFLOW";
  if (order.status === "DA_HUY") {
    return "ORDER_FINALIZED";
  }
  if (order.status === "DA_HOAN_TIEN") return "ORDER_FINALIZED";
  if (order.status === "DA_GIAO_HANG") return "DELIVERED_ORDER_FINALIZED";
  if (nextStatus === "DANG_GOI_API") return "STATUS_RESERVED";

  const hasReceivedMoney = hasReceivedOrderPayment(order);
  if (hasReceivedMoney && (nextStatus === "CHO_THANH_TOAN" || nextStatus === "DA_HUY")) return "PAID_ORDER_MUST_REFUND";
  if (!hasReceivedMoney && nextStatus !== "CHO_THANH_TOAN" && nextStatus !== "DA_HUY") {
    return "ORDER_NOT_PAID";
  }
  if (nextStatus === "DA_GIAO_HANG" && !options.hasDelivery) return "DELIVERY_REQUIRED";
  return null;
}
