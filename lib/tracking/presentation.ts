import type { OrderStatus } from "@/types";
import type { VisitorSession } from "@/types/tracking";

const EVENT_LABELS: Record<string, string> = {
  PAGE_VIEW: "Xem trang",
  PRODUCT_VIEW: "Xem sản phẩm",
  BUY_CLICK: "Bấm mua",
  CHECKOUT_VIEW: "Xem checkout",
  CHECKOUT_STARTED: "Bắt đầu checkout",
  ORDER_CREATED: "Tạo đơn hàng",
  PAYMENT_VIEW: "Xem thanh toán",
  PAYMENT_SUCCESS: "Thanh toán thành công",
  ORDER_STATUS_CHANGED: "Cập nhật trạng thái đơn",
  PAYMENT_MATCHED: "Xác nhận thanh toán",
  PAYMENT_MISMATCH: "Sai lệch thanh toán",
  PAYMENT_AMOUNT_MISMATCH: "Sai số tiền thanh toán",
  PAYMENT_PAYMENT_REJECTED: "Thanh toán bị từ chối",
  PAYMENT_UNMATCHED: "Không khớp thanh toán",
  PAYMENT_DUPLICATE: "Webhook thanh toán trùng",
  PAYMENT_DUPLICATE_CONFLICT: "Webhook trùng nhưng khác dữ liệu",
  PAYMENT_REVIEW_REQUIRED: "Khoản tiền cần đối soát",
  LATE_PAYMENT_REVIEW_REQUIRED: "Tiền đến sau khi đơn kết thúc",
  MULTIPLE_PAYMENT_REVIEW_REQUIRED: "Khách thanh toán nhiều lần",
  PAYMENT_REVIEW_REFUND_RECORDED: "Đã ghi nhận hoàn tiền đối soát",
  ORDER_REFUND_RECORDED: "Admin ghi nhận hoàn tiền đơn hàng",
  FULFILLMENT_QUEUED: "Đưa vào hàng đợi giao hàng",
  FULFILLMENT_SUCCESS: "Giao hàng thành công",
  FULFILLMENT_FAILURE: "Giao hàng thất bại",
  FULFILLMENT_RECONCILIATION_REQUIRED: "Cần đối soát giao hàng",
  FULFILLMENT_RECONCILED_NOT_CREATED: "Đối soát: nguồn chưa tạo đơn",
  FULFILLMENT_RECONCILED_DELIVERED: "Đối soát: nguồn đã giao",
  MANUAL_FULFILLMENT_QUEUED: "Chờ Admin giao hàng",
  MANUAL_DELIVERY: "Admin giao hàng thủ công",
  PROVIDER_API_ERROR: "API nguồn hàng gặp lỗi",
  PROVIDER_SYNC_SUCCESS: "Đồng bộ nguồn hàng thành công",
  CUSTOMER_LOGIN_SUCCESS: "Khách hàng đăng nhập",
  CUSTOMER_LOGIN_FAILURE: "Đăng nhập khách hàng thất bại",
  CUSTOMER_LOGOUT: "Khách hàng đăng xuất",
  CUSTOMER_REGISTER_SUCCESS: "Khách hàng đăng ký",
  CUSTOMER_REGISTER_FAILURE: "Đăng ký khách hàng thất bại",
  CUSTOMER_APPROVED: "Duyệt tài khoản khách hàng",
  CUSTOMER_REJECTED: "Từ chối tài khoản khách hàng",
  ADMIN_LOGIN_SUCCESS: "Admin đăng nhập",
  ADMIN_LOGIN_FAILURE: "Đăng nhập Admin thất bại",
  ADMIN_LOGIN_PASSWORD_SUCCESS: "Xác thực mật khẩu thành công",
  ADMIN_MFA_SUCCESS: "Xác thực MFA thành công",
  ADMIN_MFA_FAILURE: "Xác thực MFA thất bại",
  ADMIN_LOGOUT: "Admin đăng xuất",
  ADMIN_ORDER_UPDATED: "Admin cập nhật đơn hàng",
  ADMIN_PRODUCT_CREATED: "Admin tạo sản phẩm",
  ADMIN_PRODUCT_UPDATED: "Admin cập nhật sản phẩm",
  ADMIN_PRODUCT_DELETED: "Admin xóa sản phẩm",
  ADMIN_PRODUCTS_BULK_ACTION: "Admin thao tác nhiều sản phẩm",
  ADMIN_PRODUCTS_BULK_VISIBILITY: "Admin đổi hiển thị nhiều sản phẩm",
  ADMIN_PROVIDER_SYNC_QUEUED: "Admin yêu cầu đồng bộ nguồn hàng",
  ADMIN_REVEAL_DELIVERY: "Admin xem nội dung giao hàng",
  ADMIN_CUSTOMER_APPROVE: "Admin duyệt tài khoản khách hàng",
  ADMIN_CUSTOMER_REJECT: "Admin từ chối tài khoản khách hàng",
  ADMIN_CUSTOMER_SUSPEND: "Admin tạm khóa tài khoản khách hàng",
  ADMIN_CUSTOMER_REACTIVATE: "Admin kích hoạt lại tài khoản khách hàng",
};

const ACTOR_LABELS: Record<string, string> = {
  ADMIN: "Quản trị viên",
  CUSTOMER: "Khách hàng",
  SYSTEM: "Hệ thống",
  ANONYMOUS: "Ẩn danh",
};

const OUTCOME_LABELS: Record<string, string> = {
  SUCCESS: "Thành công",
  FAILURE: "Thất bại",
  DENIED: "Bị từ chối",
  DUPLICATE: "Trùng lặp",
  MISMATCH: "Sai lệch",
  UNKNOWN: "Chưa xác định",
};

const ENTITY_LABELS: Record<string, string> = {
  ADMIN: "Quản trị viên",
  CUSTOMER: "Khách hàng",
  ORDER: "Đơn hàng",
  PRODUCT: "Sản phẩm",
  PROVIDER: "Nguồn hàng",
  FULFILLMENT_JOB: "Tiến trình giao hàng",
  PAYMENT: "Thanh toán",
  SETTINGS: "Cài đặt",
};

const FIELD_LABELS: Record<string, string> = {
  status: "Trạng thái",
  payment_status: "Trạng thái thanh toán",
  sell_price: "Giá bán",
  cost_price: "Giá vốn",
  is_active: "Hiển thị",
  is_featured: "Bán chạy",
  provider_id: "Nguồn hàng",
  customer_id: "Khách hàng",
  fulfillment_type: "Loại giao hàng",
  warranty_policy: "Bảo hành",
};

const DEVICE_LABELS: Record<VisitorSession["device_type"], string> = {
  MOBILE: "Điện thoại",
  TABLET: "Máy tính bảng",
  DESKTOP: "Máy tính",
  UNKNOWN: "Không xác định",
};

const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  CHO_THANH_TOAN: "Chờ thanh toán",
  DA_THANH_TOAN: "Đã thanh toán",
  DANG_XU_LY: "Đang xử lý",
  DANG_GOI_API: "Đang lấy hàng",
  DA_GIAO_HANG: "Đã giao hàng",
  LOI_API: "Lỗi nguồn hàng",
  CHO_XU_LY_THU_CONG: "Chờ xử lý thủ công",
  DA_HUY: "Đã hủy",
  DA_HOAN_TIEN: "Đã hoàn tiền",
};

export function eventLabel(value: string) {
  return EVENT_LABELS[value] ?? value.replaceAll("_", " ").toLocaleLowerCase("vi");
}

export function actorTypeLabel(value: string) {
  return ACTOR_LABELS[value] ?? value;
}

export function outcomeLabel(value: string) {
  return OUTCOME_LABELS[value] ?? value;
}

export function entityTypeLabel(value: string | null | undefined) {
  if (!value) return "-";
  return ENTITY_LABELS[value] ?? value;
}

export function auditFieldLabel(value: string) {
  return FIELD_LABELS[value] ?? value.replaceAll("_", " ");
}

export function auditChangedFields(metadata: Record<string, unknown>) {
  const value = Array.isArray(metadata.changed_fields)
    ? metadata.changed_fields
    : Array.isArray(metadata.changedFields)
      ? metadata.changedFields
      : [];
  return value.filter((item): item is string => typeof item === "string");
}

export function deviceTypeLabel(value: VisitorSession["device_type"]) {
  return DEVICE_LABELS[value] ?? DEVICE_LABELS.UNKNOWN;
}

export function orderStatusLabel(value: string) {
  return ORDER_STATUS_LABELS[value as OrderStatus] ?? value;
}

export function referrerLabel(value: string | null | undefined, appUrl = process.env.NEXT_PUBLIC_APP_URL) {
  if (!value) return "Trực tiếp";
  if (value.startsWith("/")) return "Nội bộ";

  try {
    const referrer = new URL(value);
    const app = appUrl ? new URL(appUrl) : null;
    const localHost = referrer.hostname === "localhost" || referrer.hostname === "127.0.0.1";
    if (localHost || (app && referrer.host === app.host)) return "Nội bộ";
    return referrer.hostname.replace(/^www\./i, "");
  } catch {
    return "Trực tiếp";
  }
}
