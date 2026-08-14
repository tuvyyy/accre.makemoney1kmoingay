import type { Product } from "@/types/products";
import type { TelegramOrderView } from "@/lib/db/telegram";

export function formatTelegramVnd(value: number) {
  return `${Math.max(0, Math.round(value)).toLocaleString("vi-VN")}đ`;
}

export function truncateTelegramText(value: string, maxLength: number) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
}

function availabilityLabel(stockStatus: string) {
  switch (stockStatus.toUpperCase()) {
    case "AVAILABLE": return "Còn hàng";
    case "OUT_OF_STOCK": return "Hết hàng";
    case "CONTACT": return "Liên hệ shop";
    case "DISABLED": return "Tạm ngừng";
    default: return "Đang cập nhật";
  }
}

export function startMessage() {
  return "Chào bạn 👋\nChào mừng đến với Acc Re.\n\nBạn muốn xem gì?";
}

export function productListMessage(productCount: number) {
  if (productCount === 0) return "Hiện chưa có sản phẩm khả dụng. Bạn vui lòng quay lại sau.";
  return `🛍 Sản phẩm Acc Re\n\nChọn một sản phẩm để xem chi tiết (${productCount} sản phẩm):`;
}

export function productUnavailableMessage() {
  return "Sản phẩm này hiện không còn khả dụng.";
}

export function notificationPreferencesMessage(input: {
  enabled: boolean;
  products: Array<{ name: string }>;
}) {
  const followed = input.products.length
    ? input.products.map((product) => `• ${truncateTelegramText(product.name, 70)}`).join("\n")
    : "Chưa theo dõi sản phẩm nào.";
  return [
    "🔔 THÔNG BÁO",
    "",
    `Thông báo chung: ${input.enabled ? "Bật" : "Tắt"}`,
    "",
    "Sản phẩm đang theo dõi:",
    followed,
  ].join("\n");
}

export function productDetailMessage(product: Product) {
  const lines = [`📦 ${product.name}`, "", `Giá: ${formatTelegramVnd(product.sell_price)}`];

  if (product.compare_at_price != null && product.compare_at_price > product.sell_price) {
    lines.push(`Giá tham khảo: ${formatTelegramVnd(product.compare_at_price)}`);
  }

  const description = truncateTelegramText(product.description ?? "", 500);
  if (description) lines.push("", description);

  lines.push("", `Tình trạng: ${availabilityLabel(product.stock_status)}`);
  if (product.warranty_policy?.trim()) {
    lines.push(`Bảo hành: ${truncateTelegramText(product.warranty_policy, 160)}`);
  }
  if (product.support_level?.trim()) {
    lines.push(`Hỗ trợ: ${truncateTelegramText(product.support_level, 160)}`);
  }

  return lines.join("\n");
}

function orderStatusLabel(status: string) {
  switch (status) {
    case "CHO_THANH_TOAN": return "⏳ Chờ thanh toán";
    case "DA_THANH_TOAN": return "✅ Đã thanh toán";
    case "DANG_XU_LY":
    case "DANG_GOI_API": return "⚙️ Đang xử lý";
    case "CHO_XU_LY_THU_CONG": return "👤 Chờ admin giao hàng";
    case "DA_GIAO_HANG": return "📦 Đã giao";
    case "LOI_API": return "⚠️ Cần admin xử lý";
    case "DA_HUY": return "❌ Đã hủy";
    case "DA_HOAN_TIEN": return "↩️ Đã hoàn tiền";
    default: return "Đang cập nhật";
  }
}

export function purchaseConfirmationMessage(product: Product) {
  return [
    "🛒 XÁC NHẬN ĐƠN HÀNG",
    "",
    `Sản phẩm: ${product.name}`,
    `Giá: ${formatTelegramVnd(product.sell_price)}`,
    "",
    "Vui lòng kiểm tra trước khi tiếp tục.",
  ].join("\n");
}

export function checkoutProcessingMessage() {
  return "⏳ Đơn hàng đang được tạo. Vui lòng chờ vài giây rồi kiểm tra lại.";
}

export function checkoutExpiredMessage() {
  return "Phiên xác nhận đã hết hạn hoặc không còn khả dụng. Vui lòng chọn lại sản phẩm.";
}

export function paymentLinkFailureMessage(order: TelegramOrderView) {
  return [
    "⚠️ Đơn đã được tạo nhưng chưa tạo được link thanh toán.",
    "",
    `Mã đơn: ${order.order_code}`,
    `Sản phẩm: ${order.product_name}`,
    `Số tiền: ${formatTelegramVnd(order.sell_price)}`,
    "",
    "Bạn có thể thử tạo lại link thanh toán.",
  ].join("\n");
}

export function orderDetailMessage(order: TelegramOrderView, paymentChecked = false) {
  const paid = order.payment_status === "PAID";
  const heading = paid
    ? "✅ Thanh toán thành công"
    : paymentChecked
      ? "⏳ CHƯA GHI NHẬN THANH TOÁN"
      : order.status === "CHO_THANH_TOAN"
        ? "💳 THANH TOÁN ĐƠN HÀNG"
        : "📦 CHI TIẾT ĐƠN HÀNG";
  const lines = [
    heading,
    "",
    `Mã đơn: ${order.order_code}`,
    `Sản phẩm: ${order.product_name}`,
    `Số tiền: ${formatTelegramVnd(order.sell_price)}`,
    `Thanh toán: ${paid ? "Đã thanh toán" : "Chưa thanh toán"}`,
    `Trạng thái: ${orderStatusLabel(order.status)}`,
    `Tạo lúc: ${new Date(order.created_at).toLocaleString("vi-VN")}`,
  ];
  if (order.status === "DA_GIAO_HANG") {
    lines.push("", "✅ Đơn đã giao.");
  } else if (paid) {
    lines.push("", "Đơn hàng đang được xử lý.");
  }
  return lines.join("\n");
}

export function ordersMessage(orders: TelegramOrderView[]) {
  if (orders.length === 0) return "📦 Bạn chưa có đơn hàng Telegram nào.";
  const rows = orders.map((order) => (
    `${order.order_code} • ${truncateTelegramText(order.product_name, 42)}\n${orderStatusLabel(order.status)}`
  ));
  return ["📦 ĐƠN CỦA TÔI", "", ...rows.flatMap((row, index) => index ? ["", row] : [row])].join("\n");
}
