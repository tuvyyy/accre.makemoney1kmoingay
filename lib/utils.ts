import type { OrderStatus, Product } from "@/types";

export function formatCurrency(value: number) {
  return `${new Intl.NumberFormat("vi-VN", {
    maximumFractionDigits: 0,
  }).format(value)}đ`;
}

export function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
}

export function maskContact(contact: string) {
  const trimmed = contact.trim();

  if (trimmed.includes("@")) {
    const [name, domain] = trimmed.split("@");
    const first = name.at(0) ?? "";
    return `${first}${"*".repeat(Math.max(name.length - 1, 3))}@${domain}`;
  }

  if (trimmed.length <= 6) {
    return trimmed;
  }

  return `${trimmed.slice(0, 3)}${"*".repeat(Math.max(trimmed.length - 6, 3))}${trimmed.slice(-3)}`;
}

export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

export function getOrderStatusLabel(status: OrderStatus) {
  const labels: Record<OrderStatus, string> = {
    CHO_THANH_TOAN: "Chờ thanh toán",
    DA_THANH_TOAN: "Đã thanh toán",
    DANG_XU_LY: "Đang xử lý",
    DANG_GOI_API: "Đang gọi API",
    DA_GIAO_HANG: "Đã giao hàng",
    LOI_API: "Đơn lỗi",
    CHO_XU_LY_THU_CONG: "Chờ admin giao hàng",
    DA_HUY: "Đã hủy",
    DA_HOAN_TIEN: "Đã hoàn tiền",
  };

  return labels[status];
}

export function getOrderStatusTone(status: OrderStatus): "green" | "blue" | "amber" | "red" | "gray" {
  if (status === "DA_GIAO_HANG") return "green";
  if (status === "DA_THANH_TOAN" || status === "DANG_XU_LY" || status === "DANG_GOI_API") return "blue";
  if (status === "CHO_THANH_TOAN" || status === "CHO_XU_LY_THU_CONG") return "amber";
  if (status === "LOI_API" || status === "DA_HUY" || status === "DA_HOAN_TIEN") return "red";
  return "gray";
}

export function getStockStatusLabel(status: string) {
  const labels: Record<string, string> = {
    AVAILABLE: "Còn hàng",
    CONTACT: "Nhận đơn, giao sau",
    OUT_OF_STOCK: "Hết hàng",
    DISABLED: "Đang cập nhật",
    DRAFT: "Đang cập nhật",
  };

  return labels[status] ?? "Đang cập nhật";
}

export function getFulfillmentJobStatusLabel(status: string) {
  const labels: Record<string, string> = {
    PENDING: "Chờ xử lý",
    PROCESSING: "Đang giao hàng",
    SUCCESS: "Đã giao hàng",
    FAILED_SAFE: "Lỗi an toàn",
    FAILED: "Xử lý thất bại",
    UNKNOWN: "Cần kiểm tra thủ công",
    CANCELLED: "Đã hủy",
  };
  return labels[status] ?? status;
}

export function getProductAccent(product: Product) {
  const accents: Record<string, string> = {
    Gmail: "#0f9f7a",
    ChatGPT: "#3563e9",
    AI: "#3563e9",
    Storage: "#8b5cf6",
    Design: "#e85d3f",
    Streaming: "#e85d3f",
  };

  return accents[product.category ?? ""] ?? "#18202f";
}

export function getShortDescription(product: Product) {
  return product.description?.trim() || "Sản phẩm số đang được shop cập nhật.";
}
