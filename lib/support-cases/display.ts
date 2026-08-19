import type {
  SupportCaseEventType,
  SupportCaseIssueType,
  SupportCaseStatus,
  WarrantyEligibilityStatus,
} from "@/types";

export const issueLabels: Record<SupportCaseIssueType, string> = {
  LOGIN_FAILED: "Không đăng nhập được",
  PRODUCT_STOPPED: "Tài khoản / sản phẩm ngừng hoạt động",
  WRONG_DELIVERY: "Thông tin được giao không đúng",
  NOT_RECEIVED: "Chưa nhận được hàng",
  NEED_GUIDANCE: "Cần hướng dẫn sử dụng",
  CREDENTIAL_INVALID: "Thông tin đăng nhập không hợp lệ",
  OTHER: "Vấn đề khác",
};

export const statusLabels: Record<SupportCaseStatus, string> = {
  NEW: "Mới",
  IN_REVIEW: "Đang kiểm tra",
  WAITING_PROVIDER: "Chờ kho",
  WAITING_CUSTOMER: "Chờ khách",
  RESOLVED: "Đã giải quyết",
  REJECTED: "Từ chối",
  CANCELLED: "Đã hủy",
};

export const statusTones: Record<SupportCaseStatus, "green" | "blue" | "amber" | "red" | "gray"> = {
  NEW: "blue",
  IN_REVIEW: "amber",
  WAITING_PROVIDER: "amber",
  WAITING_CUSTOMER: "blue",
  RESOLVED: "green",
  REJECTED: "red",
  CANCELLED: "gray",
};

export const eligibilityLabels: Record<WarrantyEligibilityStatus, string> = {
  ELIGIBLE: "Còn bảo hành",
  EXPIRED: "Hết bảo hành",
  NO_WARRANTY: "Không bảo hành",
  MANUAL_REVIEW: "Cần kiểm tra",
  NOT_DELIVERED: "Chưa giao hàng",
  ORDER_INVALID: "Đơn không hợp lệ",
};

export const eligibilityTones: Record<WarrantyEligibilityStatus, "green" | "amber" | "red" | "gray"> = {
  ELIGIBLE: "green",
  EXPIRED: "red",
  NO_WARRANTY: "gray",
  MANUAL_REVIEW: "amber",
  NOT_DELIVERED: "gray",
  ORDER_INVALID: "red",
};

export const eventLabels: Record<SupportCaseEventType, string> = {
  CASE_CREATED: "Đã gửi yêu cầu",
  ELIGIBILITY_EVALUATED: "Đã kiểm tra bảo hành",
  ADMIN_ACCEPTED: "Shop đã tiếp nhận",
  STATUS_CHANGED: "Cập nhật trạng thái",
  CUSTOMER_MESSAGE: "Khách đã gửi bổ sung",
  ADMIN_MESSAGE: "Shop đã gửi cập nhật",
  INTERNAL_NOTE: "Ghi chú nội bộ",
  PROVIDER_CONTACTED: "Đã liên hệ kho",
  PROVIDER_RESPONSE: "Phản hồi từ kho",
  RESOLUTION_RECORDED: "Đã giải quyết",
  CASE_REJECTED: "Yêu cầu bị từ chối",
  CASE_CANCELLED: "Yêu cầu đã hủy",
  REPLACEMENT_REQUESTED: "Đã yêu cầu hàng thay thế",
  REPLACEMENT_STARTED: "Đang lấy hàng thay thế",
  REPLACEMENT_SUCCEEDED: "Đã cấp sản phẩm thay thế",
  REPLACEMENT_FAILED_SAFE: "Không thể cấp hàng thay thế",
  REPLACEMENT_UNKNOWN: "Kết quả cấp hàng chưa xác định",
  LOCAL_INVENTORY_REPLACEMENT_REQUESTED: "Yêu cầu đổi từ kho nội bộ",
  LOCAL_INVENTORY_REPLACEMENT_RESERVED: "Đã giữ mục kho thay thế",
  LOCAL_INVENTORY_REPLACEMENT_SUCCEEDED: "Đổi sản phẩm giao thành công",
  LOCAL_INVENTORY_REPLACEMENT_FAILED: "Đổi sản phẩm giao thất bại",
  LOCAL_INVENTORY_REPLACEMENT_OUT_OF_STOCK: "Kho nội bộ hết hàng thay thế",
};

export function formatSupportDate(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}
