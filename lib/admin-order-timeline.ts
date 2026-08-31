import type { FulfillmentJob, Order, OrderRefundRecord } from "@/types";

export type AdminOrderTimelineState = "ACTIVE" | "DONE" | "ERROR" | "PENDING" | "SKIPPED";

export type AdminOrderLifecycleData = {
  holdCreatedAt: string | null;
  holdReleasedAt: string | null;
  holdReleaseReason: string | null;
  inventoryDeliveredAt: string | null;
  inventoryReservedAt: string | null;
  inventoryStatus: string | null;
  replacementError: string | null;
  replacementStatus: string | null;
  supportCaseCode: string | null;
  supportCaseCreatedAt: string | null;
  supportCaseRequestKind: string | null;
  supportCaseResolvedAt: string | null;
  supportCaseStatus: string | null;
  supportCaseUpdatedAt: string | null;
};

export type AdminOrderTimelineStep = {
  action: { href: string; label: string } | null;
  description: string;
  guidance: string | null;
  key: "CREATED" | "HELD" | "PAID" | "SOURCED" | "DELIVERED" | "AFTER_SALES";
  state: AdminOrderTimelineState;
  statusText: string;
  time: string | null;
  title: string;
};

const CANCELLED = new Set(["DA_HUY"]);
const OPEN_SUPPORT_STATUSES = new Set(["NEW", "IN_REVIEW", "WAITING_PROVIDER", "WAITING_CUSTOMER"]);

function wasDelivered(order: Order) {
  return order.status === "DA_GIAO_HANG" || Boolean(order.delivered_at);
}

function holdStep(order: Order, lifecycle: AdminOrderLifecycleData): AdminOrderTimelineStep {
  if (order.fulfillment_type !== "LOCAL_INVENTORY") {
    return {
      action: null,
      description: order.fulfillment_type === "MANUAL"
        ? "Đơn giao thủ công, hệ thống không khóa một mã hàng trong kho số."
        : "Hàng lấy trực tiếp từ nguồn sau thanh toán, không có giữ kho nội bộ.",
      guidance: null,
      key: "HELD",
      state: "SKIPPED",
      statusText: "Không áp dụng",
      time: null,
      title: "Giữ kho",
    };
  }

  const heldAt = lifecycle.holdCreatedAt ?? lifecycle.inventoryReservedAt;
  if (lifecycle.holdReleasedAt && !wasDelivered(order)) {
    return {
      action: { href: "#order-actions", label: "Kiểm tra đơn" },
      description: "Mã hàng đã được trả lại kho nên đơn này không còn phần hàng được giữ.",
      guidance: lifecycle.holdReleaseReason ?? "Nếu khách vẫn muốn mua, kiểm tra tồn kho rồi tạo lại quy trình giao hàng an toàn.",
      key: "HELD",
      state: "ERROR",
      statusText: "Đã trả kho",
      time: lifecycle.holdReleasedAt,
      title: "Giữ kho",
    };
  }
  if (heldAt || lifecycle.inventoryStatus === "RESERVED" || lifecycle.inventoryStatus === "DELIVERED" || wasDelivered(order)) {
    return {
      action: null,
      description: lifecycle.inventoryStatus === "DELIVERED"
        ? "Mã hàng đã giữ được dùng để giao đơn này."
        : "Một mã hàng trong kho nội bộ đã được khóa riêng cho đơn.",
      guidance: null,
      key: "HELD",
      state: "DONE",
      statusText: lifecycle.inventoryStatus === "DELIVERED" ? "Đã dùng hàng giữ" : "Đã giữ hàng",
      time: heldAt ?? lifecycle.inventoryDeliveredAt ?? order.created_at,
      title: "Giữ kho",
    };
  }
  return {
    action: { href: "#order-actions", label: "Xử lý thiếu hàng" },
    description: "Đơn dùng kho nội bộ nhưng chưa tìm thấy mã hàng được giữ.",
    guidance: "Kiểm tra tồn kho của sản phẩm; không xác nhận giao nếu chưa có mã hàng hợp lệ.",
    key: "HELD",
    state: "ERROR",
    statusText: "Chưa giữ được hàng",
    time: null,
    title: "Giữ kho",
  };
}

function paymentStep(order: Order): AdminOrderTimelineStep {
  if (order.payment_review_required) {
    return {
      action: { href: "/admin/payments", label: "Mở đối soát" },
      description: "Có tiền thật nhưng giao dịch không khớp quy tắc an toàn của đơn.",
      guidance: "Không giao thêm hàng. Kiểm tra giao dịch và ghi nhận mã hoàn tiền nếu phải hoàn.",
      key: "PAID",
      state: "ERROR",
      statusText: "Cần đối soát",
      time: order.paid_at,
      title: "Thanh toán",
    };
  }
  if (order.paid_at || ["PAID", "MATCHED", "REFUNDED"].includes(order.payment_status ?? "")) {
    return {
      action: null,
      description: `Hệ thống đã ghi nhận ${Number(order.paid_amount ?? order.sell_price).toLocaleString("vi-VN")}đ.`,
      guidance: null,
      key: "PAID",
      state: "DONE",
      statusText: order.payment_status === "REFUNDED" ? "Đã nhận tiền trước hoàn" : "Đã thanh toán",
      time: order.paid_at,
      title: "Thanh toán",
    };
  }
  if (CANCELLED.has(order.status)) {
    return {
      action: { href: "#order-actions", label: "Kiểm tra thanh toán" },
      description: "Đơn kết thúc trước khi hệ thống ghi nhận thanh toán.",
      guidance: "Nếu khách báo đã chuyển khoản, tra PayOS trước; không tự đổi đơn sang đã thanh toán.",
      key: "PAID",
      state: "ERROR",
      statusText: "Chưa thanh toán / hết hạn",
      time: order.payment_expires_at ?? order.updated_at,
      title: "Thanh toán",
    };
  }
  return {
    action: order.payment_provider === "PAYOS" ? { href: "#order-actions", label: "Kiểm tra PayOS" } : null,
    description: "Đơn đang chờ khách hoàn tất thanh toán.",
    guidance: null,
    key: "PAID",
    state: "ACTIVE",
    statusText: "Đang chờ tiền",
    time: order.payment_expires_at ?? null,
    title: "Thanh toán",
  };
}

function sourcingStep(order: Order, latestJob: FulfillmentJob | null): AdminOrderTimelineStep {
  if (CANCELLED.has(order.status)) {
    return { action: null, description: "Đơn đã hủy nên hệ thống không lấy hàng.", guidance: null, key: "SOURCED", state: "SKIPPED", statusText: "Không thực hiện", time: null, title: "Lấy hàng" };
  }
  if (order.status === "DA_HOAN_TIEN" && !order.delivered_at) {
    return { action: null, description: "Đơn hoàn tiền trước khi giao nên không lấy hàng.", guidance: null, key: "SOURCED", state: "SKIPPED", statusText: "Không thực hiện", time: null, title: "Lấy hàng" };
  }
  if (latestJob?.status === "UNKNOWN") {
    return {
      action: { href: "#order-actions", label: "Đối soát với nguồn" },
      description: "Kết nối ngắt giữa lúc lấy hàng; nguồn có thể đã tạo đơn nhưng hệ thống chưa biết kết quả.",
      guidance: "Không thử lại và không giao thủ công. Tra mã tại nguồn rồi xác nhận kết quả đối soát.",
      key: "SOURCED",
      state: "ERROR",
      statusText: "Không rõ kết quả",
      time: latestJob.updated_at,
      title: "Lấy hàng",
    };
  }
  if (latestJob && (["FAILED_SAFE", "CANCELLED"].includes(latestJob.status) || order.status === "LOI_API")) {
    return {
      action: { href: "#order-actions", label: "Mở thao tác giao" },
      description: latestJob.last_error_safe ?? "Nguồn hoặc kho nội bộ không hoàn tất việc lấy hàng.",
      guidance: latestJob.last_error_code === "LOCAL_INVENTORY_OUT_OF_STOCK"
        ? "Bổ sung kho hoặc chọn cách giao phù hợp; không đánh dấu đã giao khi chưa có hàng."
        : "Kiểm tra nguồn và số dư, sau đó thử lại an toàn hoặc chuyển sang giao thủ công.",
      key: "SOURCED",
      state: "ERROR",
      statusText: "Lấy hàng thất bại",
      time: latestJob.updated_at,
      title: "Lấy hàng",
    };
  }
  if (latestJob?.status === "SUCCESS" || wasDelivered(order)) {
    return {
      action: null,
      description: order.fulfillment_type === "LOCAL_INVENTORY" ? "Đã lấy đúng mã hàng được giữ trong kho." : order.fulfillment_type === "MANUAL" ? "Admin đã chuẩn bị nội dung giao." : "Nguồn đã cấp hàng thành công.",
      guidance: null,
      key: "SOURCED",
      state: "DONE",
      statusText: "Đã có hàng",
      time: latestJob?.response_received_at ?? latestJob?.updated_at ?? order.delivered_at ?? order.updated_at,
      title: "Lấy hàng",
    };
  }
  if (latestJob?.status === "PENDING" || latestJob?.status === "PROCESSING" || ["DA_THANH_TOAN", "DANG_XU_LY", "DANG_GOI_API", "CHO_XU_LY_THU_CONG"].includes(order.status)) {
    const manual = order.fulfillment_type === "MANUAL" || order.status === "CHO_XU_LY_THU_CONG";
    return {
      action: manual ? { href: "#order-actions", label: "Chuẩn bị hàng" } : null,
      description: manual ? "Đơn đã có tiền và đang chờ admin chuẩn bị nội dung giao." : "Hệ thống đang lấy hàng từ nguồn đã chọn.",
      guidance: null,
      key: "SOURCED",
      state: "ACTIVE",
      statusText: manual ? "Chờ admin lấy hàng" : "Đang lấy hàng",
      time: latestJob?.created_at ?? order.paid_at,
      title: "Lấy hàng",
    };
  }
  return { action: null, description: "Bước này bắt đầu sau khi thanh toán hợp lệ.", guidance: null, key: "SOURCED", state: "PENDING", statusText: "Chưa tới bước", time: null, title: "Lấy hàng" };
}

function deliveryStep(order: Order, latestJob: FulfillmentJob | null): AdminOrderTimelineStep {
  if (wasDelivered(order)) {
    return { action: null, description: "Nội dung sản phẩm đã được ghi nhận giao cho khách.", guidance: null, key: "DELIVERED", state: "DONE", statusText: "Đã giao khách", time: order.delivered_at ?? order.updated_at, title: "Giao khách" };
  }
  if (latestJob?.status === "SUCCESS") {
    return {
      action: { href: "#order-actions", label: "Kiểm tra dữ liệu giao" },
      description: "Lượt lấy hàng báo thành công nhưng đơn chưa có mốc giao khách.",
      guidance: "Kiểm tra nội dung nguồn đã cấp và hoàn tất giao; không gọi mua thêm lần nữa.",
      key: "DELIVERED",
      state: "ERROR",
      statusText: "Thiếu xác nhận giao",
      time: latestJob.updated_at,
      title: "Giao khách",
    };
  }
  if (CANCELLED.has(order.status) || order.status === "DA_HOAN_TIEN") {
    return { action: null, description: "Đơn đã kết thúc mà không giao sản phẩm.", guidance: null, key: "DELIVERED", state: "SKIPPED", statusText: "Không giao", time: null, title: "Giao khách" };
  }
  return { action: null, description: "Chờ bước lấy hàng hoàn tất trước khi giao cho khách.", guidance: null, key: "DELIVERED", state: "PENDING", statusText: "Chưa giao", time: null, title: "Giao khách" };
}

function afterSalesStep(order: Order, lifecycle: AdminOrderLifecycleData, refund: OrderRefundRecord | null, now: Date): AdminOrderTimelineStep {
  if (refund || order.status === "DA_HOAN_TIEN" || order.payment_status === "REFUNDED") {
    return {
      action: null,
      description: refund ? `Đã ghi nhận hoàn tiền với mã ${refund.external_reference}.` : "Đơn đã được ghi nhận hoàn tiền.",
      guidance: null,
      key: "AFTER_SALES",
      state: "DONE",
      statusText: "Đã hoàn tiền",
      time: refund?.recorded_at ?? order.updated_at,
      title: "Bảo hành / Hoàn tiền",
    };
  }
  if (["FAILED_SAFE", "UNKNOWN"].includes(lifecycle.replacementStatus ?? "")) {
    return {
      action: lifecycle.supportCaseCode ? { href: `/admin/support/${encodeURIComponent(lifecycle.supportCaseCode)}`, label: "Xử lý bảo hành" } : null,
      description: lifecycle.replacementError ?? "Lần cấp hàng thay thế chưa có kết quả an toàn.",
      guidance: "Kiểm tra hồ sơ bảo hành và đối soát nguồn trước khi thử cấp lại hoặc hoàn tiền.",
      key: "AFTER_SALES",
      state: "ERROR",
      statusText: "Bảo hành gặp lỗi",
      time: lifecycle.supportCaseUpdatedAt,
      title: "Bảo hành / Hoàn tiền",
    };
  }
  if (lifecycle.supportCaseCode && OPEN_SUPPORT_STATUSES.has(lifecycle.supportCaseStatus ?? "")) {
    return {
      action: { href: `/admin/support/${encodeURIComponent(lifecycle.supportCaseCode)}`, label: "Mở hồ sơ hỗ trợ" },
      description: `${lifecycle.supportCaseRequestKind === "WARRANTY" ? "Yêu cầu bảo hành" : "Yêu cầu hỗ trợ"} ${lifecycle.supportCaseCode} đang được xử lý.`,
      guidance: null,
      key: "AFTER_SALES",
      state: "ACTIVE",
      statusText: "Đang hậu mãi",
      time: lifecycle.supportCaseCreatedAt,
      title: "Bảo hành / Hoàn tiền",
    };
  }
  if (lifecycle.supportCaseCode && lifecycle.supportCaseStatus === "RESOLVED") {
    return {
      action: { href: `/admin/support/${encodeURIComponent(lifecycle.supportCaseCode)}`, label: "Xem hồ sơ" },
      description: `Hồ sơ ${lifecycle.supportCaseCode} đã được giải quyết.`,
      guidance: null,
      key: "AFTER_SALES",
      state: "DONE",
      statusText: "Đã xử lý hậu mãi",
      time: lifecycle.supportCaseResolvedAt ?? lifecycle.supportCaseUpdatedAt,
      title: "Bảo hành / Hoàn tiền",
    };
  }
  if (!order.delivered_at && order.status !== "DA_GIAO_HANG") {
    return { action: null, description: "Bắt đầu sau khi giao hàng thành công.", guidance: null, key: "AFTER_SALES", state: CANCELLED.has(order.status) ? "SKIPPED" : "PENDING", statusText: CANCELLED.has(order.status) ? "Không phát sinh" : "Chưa tới bước", time: null, title: "Bảo hành / Hoàn tiền" };
  }
  if (!order.warranty_policy_snapshot) {
    return { action: null, description: "Sản phẩm không có chính sách bảo hành được ghi nhận.", guidance: null, key: "AFTER_SALES", state: "SKIPPED", statusText: "Không bảo hành", time: order.delivered_at, title: "Bảo hành / Hoàn tiền" };
  }
  const expiresAt = order.warranty_expires_at ? new Date(order.warranty_expires_at) : null;
  if (expiresAt && !Number.isNaN(expiresAt.getTime()) && expiresAt.getTime() < now.getTime()) {
    return { action: null, description: `Thời hạn ${order.warranty_policy_snapshot} đã kết thúc.`, guidance: null, key: "AFTER_SALES", state: "DONE", statusText: "Đã hết bảo hành", time: order.warranty_expires_at ?? null, title: "Bảo hành / Hoàn tiền" };
  }
  return { action: null, description: `Đơn đang trong thời hạn ${order.warranty_policy_snapshot}.`, guidance: null, key: "AFTER_SALES", state: "ACTIVE", statusText: "Đang được bảo hành", time: order.warranty_expires_at ?? order.warranty_started_at, title: "Bảo hành / Hoàn tiền" };
}

export function buildAdminOrderTimeline(input: {
  lifecycle: AdminOrderLifecycleData;
  latestJob?: FulfillmentJob | null;
  now?: Date;
  order: Order;
  refund?: OrderRefundRecord | null;
}): AdminOrderTimelineStep[] {
  const { lifecycle, order } = input;
  const latestJob = input.latestJob ?? null;
  return [
    { action: null, description: "Đơn đã được ghi nhận vào hệ thống.", guidance: null, key: "CREATED", state: "DONE", statusText: "Đã tạo đơn", time: order.created_at, title: "Tạo đơn" },
    holdStep(order, lifecycle),
    paymentStep(order),
    sourcingStep(order, latestJob),
    deliveryStep(order, latestJob),
    afterSalesStep(order, lifecycle, input.refund ?? null, input.now ?? new Date()),
  ];
}
