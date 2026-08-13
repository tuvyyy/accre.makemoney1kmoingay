import type { ProviderQualityLabel, WarrantyAnalyticsPeriod } from "@/types";

export const qualityLabels: Record<ProviderQualityLabel, string> = {
  STABLE: "Ổn định",
  WATCH: "Cần theo dõi",
  HIGH_RISK: "Rủi ro cao",
  INSUFFICIENT_DATA: "Không đủ dữ liệu",
};

export const qualityTones: Record<ProviderQualityLabel, "green" | "amber" | "red" | "gray"> = {
  STABLE: "green",
  WATCH: "amber",
  HIGH_RISK: "red",
  INSUFFICIENT_DATA: "gray",
};

export const periodLabels: Record<WarrantyAnalyticsPeriod, string> = {
  "7d": "7 ngày",
  "30d": "30 ngày",
  "90d": "90 ngày",
  this_month: "Tháng này",
  last_month: "Tháng trước",
  custom: "Tùy chọn",
};

export const resolutionLabels: Record<string, string> = {
  GUIDANCE: "Đã hướng dẫn",
  PROVIDER_FIXED: "Kho đã sửa",
  REPLACEMENT_REQUIRED: "Cần đổi hàng",
  REPLACED: "Đã đổi hàng",
  REFUND_REQUIRED: "Cần hoàn tiền",
  NO_FAULT_FOUND: "Không tìm thấy lỗi",
  OUT_OF_WARRANTY: "Hết bảo hành",
  CUSTOMER_CANCELLED: "Khách đã hủy",
  OTHER: "Khác",
};

export function formatPercent(value: number) {
  return `${(value * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;
}

export function formatHours(value: number | null) {
  if (value === null || !Number.isFinite(value)) return "Chưa đủ dữ liệu";
  if (value < 24) return `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} giờ`;
  return `${(value / 24).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ngày`;
}
