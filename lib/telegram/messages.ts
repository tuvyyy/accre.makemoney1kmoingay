import type { TelegramOrderView } from "@/lib/db/telegram";
import type { Product } from "@/types/products";
import {
  escapeTelegramHtml,
  formatTelegramDescription,
  stripLeadingProductDescriptionHeading,
} from "./formatting";
import { TELEGRAM_DELIVERY_ICONS, TELEGRAM_ICONS, TELEGRAM_LINE_ICONS, TELEGRAM_MOODS, TELEGRAM_SECTION_MARK } from "./icons";
import { TELEGRAM_SUPPORT_URL, TELEGRAM_SUPPORT_USERNAME } from "./support";

export function formatTelegramVnd(value: number) {
  return `${Math.max(0, Math.round(value)).toLocaleString("vi-VN")}đ`;
}

export function deliveredOrderMessage(input: {
  orderCode: string;
  productName: string;
  deliveryText: string;
  replaced?: boolean;
  quantity?: number;
  unitIndex?: number;
  partCount?: number;
}) {
  const heading = input.replaced
    ? `${TELEGRAM_DELIVERY_ICONS.replacement} <b>SẢN PHẨM THAY THẾ</b>`
    : `${TELEGRAM_DELIVERY_ICONS.success} <b>GIAO HÀNG THÀNH CÔNG</b>`;
  return [
    heading,
    "ʕ ᵔᴥᵔ ʔ  Hàng của bạn đã sẵn sàng!",
    "",
    `${TELEGRAM_DELIVERY_ICONS.order} <b>Mã đơn:</b> <code>${escapeTelegramHtml(input.orderCode)}</code>`,
    "",
    `${TELEGRAM_DELIVERY_ICONS.product} <b>SẢN PHẨM</b>`,
    `<b>${escapeTelegramHtml(input.productName)}</b>`,
    ...((input.quantity ?? 1) > 1 ? [`□ <b>Số lượng:</b> ${input.quantity}${input.unitIndex ? ` · Phần ${input.unitIndex}/${input.partCount ?? input.quantity}` : ""}`] : []),
    "",
    `<blockquote><b>THÔNG TIN NHẬN HÀNG</b>\n\n${input.deliveryText}</blockquote>`,
    "",
    "Sao chép từng ô thông tin để sử dụng nhé.",
    `${TELEGRAM_DELIVERY_ICONS.thanks} Cảm ơn bạn đã tin chọn ACC RE.`,
  ].join("\n");
}

export function truncateTelegramText(value: string, maxLength: number) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, Math.max(1, maxLength - 3)).trimEnd()}...`;
}

function availabilityPresentation(stockStatus: string) {
  switch (stockStatus.toUpperCase()) {
    case "AVAILABLE": return { icon: TELEGRAM_LINE_ICONS.status, label: "Sẵn sàng" };
    case "OUT_OF_STOCK": return { icon: TELEGRAM_LINE_ICONS.status, label: "Tạm hết hàng" };
    case "CONTACT": return { icon: TELEGRAM_LINE_ICONS.status, label: "Liên hệ shop" };
    case "DISABLED": return { icon: TELEGRAM_LINE_ICONS.status, label: "Tạm ngừng" };
    default: return { icon: TELEGRAM_LINE_ICONS.status, label: "Đang cập nhật" };
  }
}

export function telegramStockLine(product: Pick<Product, "stock_known" | "stock_quantity">) {
  if (!product.stock_known || product.stock_quantity == null) return null;
  return `${TELEGRAM_LINE_ICONS.stock} <b>Kho sẵn:</b> ${Math.max(0, Math.floor(product.stock_quantity))}`;
}

export function startMessage() {
  return [
    "🌸 <b>ACC RE · DIGITAL SHOP</b>",
    TELEGRAM_MOODS.welcome,
    "",
    "Một góc nhỏ cho những tiện ích bạn cần.",
    "Xem sản phẩm, quét QR và nhận hàng ngay tại đây.",
    "",
    "♡ Chọn một mục bên dưới để bắt đầu nhé.",
  ].join("\n");
}

export function quickMenuMessage() {
  return `${TELEGRAM_SECTION_MARK} <b>MENU NHANH</b>\n\nSản phẩm, đơn hàng hay một chút trợ giúp?\nChọn bên dưới hoặc nhấn <b>Menu</b> cạnh ô nhập nhé.`;
}

export function supportMessage() {
  return [
    `${TELEGRAM_ICONS.support} <b>HỖ TRỢ KHÁCH HÀNG</b>`,
    TELEGRAM_MOODS.support,
    "",
    `Telegram: <a href="${TELEGRAM_SUPPORT_URL}">@${TELEGRAM_SUPPORT_USERNAME}</a>`,
    "Shop ở đây để giúp bạn.",
    "Gửi kèm mã đơn để mình kiểm tra nhanh hơn nhé.",
  ].join("\n");
}

export function productListMessage(productCount: number) {
  if (productCount === 0) return `🌸 <b>SẢN PHẨM</b>\n${TELEGRAM_MOODS.waiting}\n\nShop đang sắp xếp lại kệ hàng.\nBạn ghé lại sau một chút nhé.`;
  return [
    "🌸 <b>SẢN PHẨM ĐANG MỞ BÁN</b>",
    TELEGRAM_MOODS.browse,
    "",
    `<b>${productCount}</b> sản phẩm trên kệ của ACC RE.`,
    "Chạm vào món bạn thích để xem chi tiết nhé.",
    "",
    "○ Giá, kho sẵn và bảo hành có trong từng sản phẩm.",
  ].join("\n");
}

export function productUnavailableMessage() {
  return `${TELEGRAM_MOODS.empty}\nSản phẩm này hiện không còn khả dụng.\nBạn xem thêm những món khác trên kệ nhé.`;
}

function productDescriptionBlock(product: Pick<Product, "description">, maxLength = 760) {
  const descriptionSource = stripLeadingProductDescriptionHeading(product.description ?? "");
  const description = formatTelegramDescription(descriptionSource, maxLength);
  return description ? `<blockquote>${description}</blockquote>` : null;
}

export function productDetailMessage(product: Product) {
  const availability = availabilityPresentation(product.stock_status);
  const specLines = [
    `✧ <b>Giá bán:</b> <b>${formatTelegramVnd(product.sell_price)}</b>`,
    `${availability.icon} <b>Tình trạng:</b> ${availability.label}`,
  ];
  const stockLine = telegramStockLine(product);
  if (stockLine) specLines.push(stockLine);

  if (product.compare_at_price != null && product.compare_at_price > product.sell_price) {
    specLines.push(`Giá niêm yết: <s>${formatTelegramVnd(product.compare_at_price)}</s>`);
  }
  if (product.warranty_policy?.trim()) {
    specLines.push(`♡ <b>Bảo hành:</b> ${escapeTelegramHtml(truncateTelegramText(product.warranty_policy, 160))}`);
  }

  const lines = [
    `🌸 <b>ACC RE</b>  ·  ${TELEGRAM_MOODS.welcome}`,
    "",
    `<b>${escapeTelegramHtml(product.name)}</b>`,
    "",
    specLines.join("\n"),
  ];

  const description = productDescriptionBlock(product);
  if (description) {
    lines.push("", `${TELEGRAM_SECTION_MARK} <b>THÔNG TIN SẢN PHẨM</b>`, "", description);
  }
  if (product.support_level?.trim() && !/^(STANDARD|NONE)$/i.test(product.support_level.trim())) {
    lines.push("", `♡ <b>Hỗ trợ sau mua:</b> ${escapeTelegramHtml(truncateTelegramText(product.support_level, 160))}`);
  }
  lines.push("", product.stock_status === "AVAILABLE"
    ? "♡ Ưng món này? Chạm Mua ngay ở bên dưới nhé."
    : "♡ Bạn có thể xem thêm sản phẩm khác bên dưới.");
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

export function purchaseConfirmationMessage(product: Product, recipientEmail?: string | null, quantity = 1) {
  const availability = availabilityPresentation(product.stock_status);
  const specLines = [
    `✧ <b>Đơn giá:</b> ${formatTelegramVnd(product.sell_price)}`,
    `□ <b>Số lượng:</b> ${quantity}`,
    `✧ <b>Thanh toán:</b> <b>${formatTelegramVnd(product.sell_price * quantity)}</b>`,
    `${availability.icon} <b>Tình trạng:</b> ${availability.label}`,
  ];
  const stockLine = telegramStockLine(product);
  if (stockLine) specLines.push(stockLine);
  if (product.warranty_policy?.trim()) {
    specLines.push(`♡ <b>Bảo hành:</b> ${escapeTelegramHtml(truncateTelegramText(product.warranty_policy, 160))}`);
  }

  const lines = [
    "🌸 <b>XÁC NHẬN MUA HÀNG</b>",
    TELEGRAM_MOODS.confirm,
    "",
    `<b>Sản phẩm:</b> ${escapeTelegramHtml(product.name)}`,
    "",
    specLines.join("\n"),
  ];
  if (recipientEmail) lines.push("", `<b>Email nhận hàng:</b> <code>${escapeTelegramHtml(recipientEmail)}</code>`);
  const description = productDescriptionBlock(product, 900);
  if (description) {
    lines.push("", `${TELEGRAM_SECTION_MARK} <b>THÔNG TIN SẢN PHẨM</b>`, "", description);
  }
  lines.push(
    "",
    "♡ Kiểm tra thông tin rồi nhấn <b>Xác nhận mua</b> để tạo mã QR nhé.",
  );
  return lines.join("\n");
}

export function quantitySelectionMessage(product: Product, quantity: number, maximum: number) {
  return [
    "✧ <b>CHỌN SỐ LƯỢNG</b>", TELEGRAM_MOODS.browse, "",
    `<b>${escapeTelegramHtml(product.name)}</b>`, "",
    `✧ <b>Đơn giá:</b> ${formatTelegramVnd(product.sell_price)}`,
    `□ <b>Số lượng:</b> <b>${quantity}</b>`,
    `✧ <b>Tạm tính:</b> <b>${formatTelegramVnd(product.sell_price * quantity)}</b>`, "",
    `Chọn từ 1 đến ${maximum}, rồi nhấn <b>Tiếp tục</b> nhé.`,
  ].join("\n");
}

export function checkoutEmailMessage(productName?: string) {
  return [
    `${TELEGRAM_MOODS.confirm} <b>EMAIL NHẬN HÀNG</b>`,
    "",
    ...(productName ? [`<b>${escapeTelegramHtml(productName)}</b>`, ""] : []),
    "Gửi email bạn muốn dùng để nhận lời mời / nâng cấp trong cuộc trò chuyện này nhé.",
    "Ví dụ: <code>tenban@gmail.com</code>",
    "",
    "♡ Nhập email xong, bạn sẽ kiểm tra lại thông tin trước khi tạo QR.",
  ].join("\n");
}

export function checkoutProcessingMessage() {
  return `${TELEGRAM_MOODS.waiting}\nĐơn hàng đang được tạo. Chờ mình một chút nhé.`;
}

export function checkoutExpiredMessage() {
  return `${TELEGRAM_MOODS.empty}\nPhiên xác nhận đã hết hạn hoặc không còn khả dụng.\nBạn chọn lại sản phẩm nhé.`;
}

export function paymentLinkFailureMessage(order: TelegramOrderView) {
  return [
    "⚠️ <b>CHƯA TẠO ĐƯỢC THANH TOÁN</b>",
    TELEGRAM_MOODS.waiting,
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
    paid ? TELEGRAM_MOODS.success : TELEGRAM_MOODS.waiting,
    "",
    `🧾 <b>Mã đơn:</b> <code>${escapeTelegramHtml(order.order_code)}</code>`,
    `✨ <b>Sản phẩm:</b> ${escapeTelegramHtml(order.product_name)}`,
    `💰 <b>Số tiền:</b> ${formatTelegramVnd(order.sell_price)}`,
    `💳 <b>Thanh toán:</b> ${paid ? "Đã thanh toán" : "Chưa thanh toán"}`,
    `📍 <b>Trạng thái:</b> ${orderStatusLabel(order.status)}`,
    `🕒 <b>Tạo lúc:</b> ${new Date(order.created_at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`,
  ];
  if (order.status === "DA_GIAO_HANG") {
    lines.push("", "✅ Đơn đã giao.");
  } else if (paid) {
    lines.push("", "Đơn hàng đang được xử lý.");
  }
  return lines.join("\n");
}

export function ordersMessage(orders: TelegramOrderView[]) {
  if (orders.length === 0) return `${TELEGRAM_MOODS.browse}\nBạn chưa có đơn hàng Telegram nào.\nGhé kệ sản phẩm tìm món đầu tiên nhé ♡`;
  const rows = orders.map((order) => (
    `<code>${escapeTelegramHtml(order.order_code)}</code>\n<b>${escapeTelegramHtml(truncateTelegramText(order.product_name, 42))}</b>\n${orderStatusLabel(order.status)}`
  ));
  return ["୨୧ <b>ĐƠN HÀNG CỦA TÔI</b>", TELEGRAM_MOODS.browse, "", ...rows.flatMap((row, index) => index ? ["", "────── ✧ ──────", "", row] : [row])].join("\n");
}
