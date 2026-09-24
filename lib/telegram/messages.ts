import type { TelegramOrderView } from "@/lib/db/telegram";
import type { Product } from "@/types/products";
import {
  escapeTelegramHtml,
  formatTelegramDescription,
  stripLeadingProductDescriptionHeading,
} from "./formatting";
import { TELEGRAM_ICONS } from "./icons";
import { TELEGRAM_SUPPORT_URL, TELEGRAM_SUPPORT_USERNAME } from "./support";

export function formatTelegramVnd(value: number) {
  return `${Math.max(0, Math.round(value)).toLocaleString("vi-VN")}đ`;
}

export function deliveredOrderMessage(input: {
  orderCode: string;
  productName: string;
  deliveryText: string;
  replaced?: boolean;
}) {
  const heading = input.replaced
    ? `${TELEGRAM_ICONS.updating} <b>SẢN PHẨM THAY THẾ</b>`
    : `${TELEGRAM_ICONS.celebrate} <b>GIAO HÀNG THÀNH CÔNG</b>`;
  return [
    heading,
    "",
    `🧾 <b>Mã đơn:</b> <code>${escapeTelegramHtml(input.orderCode)}</code>`,
    `${TELEGRAM_ICONS.product} <b>${escapeTelegramHtml(input.productName)}</b>`,
    "",
    input.deliveryText,
  ].join("\n");
}

export function truncateTelegramText(value: string, maxLength: number) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, Math.max(1, maxLength - 3)).trimEnd()}...`;
}

function availabilityPresentation(stockStatus: string) {
  switch (stockStatus.toUpperCase()) {
    case "AVAILABLE": return { icon: TELEGRAM_ICONS.available, label: "Sẵn sàng" };
    case "OUT_OF_STOCK": return { icon: TELEGRAM_ICONS.unavailable, label: "Tạm hết hàng" };
    case "CONTACT": return { icon: TELEGRAM_ICONS.contact, label: "Liên hệ shop" };
    case "DISABLED": return { icon: TELEGRAM_ICONS.disabled, label: "Tạm ngừng" };
    default: return { icon: TELEGRAM_ICONS.updating, label: "Đang cập nhật" };
  }
}

export function telegramStockLine(product: Pick<Product, "stock_known" | "stock_quantity">) {
  if (!product.stock_known || product.stock_quantity == null) return null;
  return `${TELEGRAM_ICONS.stock} <b>Kho sẵn:</b> ${Math.max(0, Math.floor(product.stock_quantity))}`;
}

export function startMessage() {
  return [
    `${TELEGRAM_ICONS.product} <b>ACC RE · DIGITAL SHOP</b>`,
    "",
    `${TELEGRAM_ICONS.greeting} Chào bạn, rất vui được phục vụ.`,
    "Sản phẩm số được đặt, thanh toán và nhận ngay trong cuộc trò chuyện này.",
  ].join("\n");
}

export function quickMenuMessage() {
  return "🧭 <b>MENU NHANH</b>\nChọn chức năng bên dưới hoặc nhấn <b>Menu</b> cạnh ô nhập bất cứ lúc nào.";
}

export function supportMessage() {
  return [
    `${TELEGRAM_ICONS.support} <b>HỖ TRỢ KHÁCH HÀNG</b>`,
    "",
    `Telegram: <a href="${TELEGRAM_SUPPORT_URL}">@${TELEGRAM_SUPPORT_USERNAME}</a>`,
    "Khi cần hỗ trợ đơn hàng, hãy gửi kèm mã đơn để shop kiểm tra nhanh.",
  ].join("\n");
}

export function productListMessage(productCount: number) {
  if (productCount === 0) return `${TELEGRAM_ICONS.product} <b>SẢN PHẨM</b>\n\nDanh mục đang được cập nhật. Vui lòng quay lại sau.`;
  return [
    `${TELEGRAM_ICONS.product} <b>SẢN PHẨM ĐANG MỞ BÁN</b>`,
    "",
    `<b>${productCount}</b> sản phẩm đang hiển thị. Chạm để xem giá, tồn kho và chính sách bảo hành.`,
  ].join("\n");
}

export function productUnavailableMessage() {
  return "⛔ Sản phẩm này hiện không còn khả dụng.";
}

function productDescriptionBlock(product: Pick<Product, "description">, maxLength = 760) {
  const descriptionSource = stripLeadingProductDescriptionHeading(product.description ?? "");
  const description = formatTelegramDescription(descriptionSource, maxLength);
  return description ? `<blockquote>${description}</blockquote>` : null;
}

export function productDetailMessage(product: Product) {
  const availability = availabilityPresentation(product.stock_status);
  const specLines = [
    `${TELEGRAM_ICONS.price} <b>Giá bán:</b> ${formatTelegramVnd(product.sell_price)}`,
    `${availability.icon} <b>Tình trạng:</b> ${availability.label}`,
  ];
  const stockLine = telegramStockLine(product);
  if (stockLine) specLines.push(stockLine);

  if (product.compare_at_price != null && product.compare_at_price > product.sell_price) {
    specLines.push(`🏷️ <b>Giá niêm yết:</b> ${formatTelegramVnd(product.compare_at_price)}`);
  }
  if (product.warranty_policy?.trim()) {
    specLines.push(`${TELEGRAM_ICONS.warranty} <b>Bảo hành:</b> ${escapeTelegramHtml(truncateTelegramText(product.warranty_policy, 160))}`);
  }

  const lines = [
    `${TELEGRAM_ICONS.product} <b>${escapeTelegramHtml(product.name)}</b>`,
    "",
    `<blockquote>${specLines.join("\n")}</blockquote>`,
  ];

  const description = productDescriptionBlock(product);
  if (description) {
    lines.push("", "━━━━━━━━━━━━━━", `${TELEGRAM_ICONS.details} <b>THÔNG TIN SẢN PHẨM</b>`, "", description);
  }
  if (product.support_level?.trim()) {
    lines.push("", `${TELEGRAM_ICONS.support} <b>Hỗ trợ sau mua:</b> ${escapeTelegramHtml(truncateTelegramText(product.support_level, 160))}`);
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
    case "DA_GIAO_HANG": return "✨ Đã giao";
    case "LOI_API": return "⚠️ Cần admin xử lý";
    case "DA_HUY": return "❌ Đã hủy";
    case "DA_HOAN_TIEN": return "↩️ Đã hoàn tiền";
    default: return "Đang cập nhật";
  }
}

export function purchaseConfirmationMessage(product: Product) {
  const availability = availabilityPresentation(product.stock_status);
  const specLines = [
    `${TELEGRAM_ICONS.price} <b>Thanh toán:</b> ${formatTelegramVnd(product.sell_price)}`,
    `${availability.icon} <b>Tình trạng:</b> ${availability.label}`,
  ];
  const stockLine = telegramStockLine(product);
  if (stockLine) specLines.push(stockLine);
  if (product.warranty_policy?.trim()) {
    specLines.push(`${TELEGRAM_ICONS.warranty} <b>Bảo hành:</b> ${escapeTelegramHtml(truncateTelegramText(product.warranty_policy, 160))}`);
  }

  const lines = [
    `${TELEGRAM_ICONS.fire} <b>XÁC NHẬN MUA HÀNG</b>`,
    "",
    `${TELEGRAM_ICONS.product} <b>Sản phẩm:</b> ${escapeTelegramHtml(product.name)}`,
    "",
    `<blockquote>${specLines.join("\n")}</blockquote>`,
  ];
  const description = productDescriptionBlock(product, 900);
  if (description) {
    lines.push("", "━━━━━━━━━━━━━━", `${TELEGRAM_ICONS.details} <b>THÔNG TIN SẢN PHẨM</b>`, "", description);
  }
  lines.push(
    "",
    "Kiểm tra thông tin rồi nhấn <b>Xác nhận mua</b> để tạo mã QR.",
  );
  return lines.join("\n");
}

export function checkoutProcessingMessage() {
  return "⏳ Đơn hàng đang được tạo. Vui lòng chờ vài giây rồi kiểm tra lại.";
}

export function checkoutExpiredMessage() {
  return "Phiên xác nhận đã hết hạn hoặc không còn khả dụng. Vui lòng chọn lại sản phẩm.";
}

export function paymentLinkFailureMessage(order: TelegramOrderView) {
  return [
    "⚠️ <b>CHƯA TẠO ĐƯỢC THANH TOÁN</b>",
    "",
    `🧾 <b>Mã đơn:</b> <code>${escapeTelegramHtml(order.order_code)}</code>`,
    `✨ <b>Sản phẩm:</b> ${escapeTelegramHtml(order.product_name)}`,
    `💰 <b>Số tiền:</b> ${formatTelegramVnd(order.sell_price)}`,
    "",
    "Đơn vẫn được giữ nguyên. Vui lòng thử lại sau hoặc liên hệ hỗ trợ kèm mã đơn.",
  ].join("\n");
}

export function orderDetailMessage(order: TelegramOrderView, paymentChecked = false) {
  const paid = order.payment_status === "PAID";
  const heading = paid
    ? "✅ <b>THANH TOÁN THÀNH CÔNG</b>"
    : paymentChecked
      ? "⏳ <b>CHƯA GHI NHẬN THANH TOÁN</b>"
      : order.status === "CHO_THANH_TOAN"
        ? "💳 <b>THANH TOÁN ĐƠN HÀNG</b>"
        : "🧾 <b>CHI TIẾT ĐƠN HÀNG</b>";
  const lines = [
    heading,
    "",
    `🧾 <b>Mã đơn:</b> <code>${escapeTelegramHtml(order.order_code)}</code>`,
    `✨ <b>Sản phẩm:</b> ${escapeTelegramHtml(order.product_name)}`,
    `💰 <b>Số tiền:</b> ${formatTelegramVnd(order.sell_price)}`,
    `💳 <b>Thanh toán:</b> ${paid ? "Đã thanh toán" : "Chưa thanh toán"}`,
    `📍 <b>Trạng thái:</b> ${orderStatusLabel(order.status)}`,
    `🕒 <b>Tạo lúc:</b> ${new Date(order.created_at).toLocaleString("vi-VN")}`,
  ];
  if (order.status === "DA_GIAO_HANG") {
    lines.push("", "✅ Đơn đã giao.");
  } else if (paid) {
    lines.push("", "Đơn hàng đang được xử lý.");
  }
  return lines.join("\n");
}

export function ordersMessage(orders: TelegramOrderView[]) {
  if (orders.length === 0) return "🧾 Bạn chưa có đơn hàng Telegram nào.";
  const rows = orders.map((order) => (
    `<code>${escapeTelegramHtml(order.order_code)}</code>\n<b>${escapeTelegramHtml(truncateTelegramText(order.product_name, 42))}</b>\n${orderStatusLabel(order.status)}`
  ));
  return ["🧾 <b>ĐƠN HÀNG CỦA TÔI</b>", "", ...rows.flatMap((row, index) => index ? ["────────", row] : [row])].join("\n");
}
