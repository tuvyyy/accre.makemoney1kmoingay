import type { Product } from "@/types/products";
import type { InlineKeyboardButton, InlineKeyboardMarkup, ReplyKeyboardMarkup } from "./types";
import { formatTelegramVnd, truncateTelegramText } from "./messages";
import { isTelegramProductPurchasable, telegramProductIdentifier } from "./products";
import { TELEGRAM_SUPPORT_URL, TELEGRAM_SUPPORT_USERNAME } from "./support";

export function productCallbackData(product: Pick<Product, "id" | "slug">) {
  return `product:${telegramProductIdentifier(product)}`;
}

export function mainMenuKeyboard(appUrl?: string): InlineKeyboardMarkup {
  const rows: InlineKeyboardMarkup["inline_keyboard"] = [
    [
      { text: "🛍 Xem sản phẩm", callback_data: "products" },
      { text: "📦 Đơn của tui", callback_data: "orders" },
    ],
    [{ text: "💬 Hỗ trợ", callback_data: "support" }],
  ];
  void appUrl;
  return { inline_keyboard: rows };
}

export function persistentMenuKeyboard(): ReplyKeyboardMarkup {
  return {
    keyboard: [
      [{ text: "🛍 Xem sản phẩm" }, { text: "📦 Đơn của tui" }],
      [{ text: "💬 Hỗ trợ" }],
    ],
    resize_keyboard: true,
    is_persistent: true,
    input_field_placeholder: "Chọn menu nhanh...",
  };
}

export function supportKeyboard(): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [{ text: `💬 Nhắn @${TELEGRAM_SUPPORT_USERNAME}`, url: TELEGRAM_SUPPORT_URL, style: "primary" }],
      [{ text: "🏠 Menu chính", callback_data: "menu" }],
    ],
  };
}

export function productListKeyboard(products: Product[]): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      ...products.map((product) => [{
        text: productListButtonLabel(product),
        callback_data: productCallbackData(product),
        style: isTelegramProductPurchasable(product) ? "success" as const : "danger" as const,
      }]),
      [refreshProductsButton()],
      [{ text: "✕ Đóng", callback_data: "menu", style: "danger" }],
    ],
  };
}

function refreshProductsButton(): InlineKeyboardButton {
  const configuredEmojiId = process.env.TELEGRAM_REFRESH_ICON_CUSTOM_EMOJI_ID?.trim();
  const customEmojiId = configuredEmojiId && /^\d+$/.test(configuredEmojiId)
    ? configuredEmojiId
    : null;
  return {
    text: customEmojiId ? "Làm mới" : "🔄 Làm mới",
    callback_data: "products",
    style: "primary",
    ...(customEmojiId && /^\d+$/.test(customEmojiId)
      ? { icon_custom_emoji_id: customEmojiId }
      : {}),
  };
}

export function productListButtonLabel(product: Product) {
  const status = product.stock_status.toUpperCase();
  const presentation = status === "AVAILABLE"
    ? { icon: "🟢", suffix: "" }
    : status === "CONTACT"
      ? { icon: "🟠", suffix: " (Liên hệ)" }
      : status === "DISABLED"
        ? { icon: "🔴", suffix: " (Tạm ngừng)" }
        : status === "OUT_OF_STOCK"
          ? { icon: "🔴", suffix: " (Hết hàng)" }
          : { icon: "⚪", suffix: " (Đang cập nhật)" };
  const stock = status === "AVAILABLE" && product.stock_known && product.stock_quantity != null
    ? ` • còn ${Math.max(0, Math.floor(product.stock_quantity))}`
    : "";
  const trailingText = ` - ${formatTelegramVnd(product.sell_price)}${stock}${presentation.suffix}`;
  const fixedLength = Array.from(`${presentation.icon} ${trailingText}`).length;
  const productNameLimit = Math.max(12, 64 - fixedLength);

  return `${presentation.icon} ${truncateTelegramText(product.name, productNameLimit)}${trailingText}`;
}

export function backToProductsKeyboard(): InlineKeyboardMarkup {
  return {
    inline_keyboard: [[{ text: "← Danh sách sản phẩm", callback_data: "products" }]],
  };
}

export function productDetailKeyboard(product: Product): InlineKeyboardMarkup {
  const rows: InlineKeyboardMarkup["inline_keyboard"] = [];
  if (isTelegramProductPurchasable(product)) {
    rows.push([{
      text: "🛒 Mua ngay",
      callback_data: `buy:${telegramProductIdentifier(product)}`,
      style: "success",
    }]);
  }
  rows.push([{ text: "← Danh sách sản phẩm", callback_data: "products" }]);
  return { inline_keyboard: rows };
}

export function purchaseConfirmationKeyboard(checkoutId: string): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [{ text: "✅ Xác nhận mua", callback_data: `confirm:${checkoutId}`, style: "success" }],
      [{ text: "❌ Hủy", callback_data: "products", style: "danger" }],
    ],
  };
}

export function busyKeyboard(): InlineKeyboardMarkup {
  return {
    inline_keyboard: [[{ text: "🔄 Đang tải...", callback_data: "noop", style: "primary" }]],
  };
}

export function orderActionsKeyboard(input: {
  orderCode: string;
  paymentUrl?: string | null;
  awaitingPayment: boolean;
  showPaymentFallback?: boolean;
}): InlineKeyboardMarkup {
  const rows: InlineKeyboardMarkup["inline_keyboard"] = [];
  void input;
  rows.push([{ text: "🏠 Menu chính", callback_data: "menu" }]);
  return { inline_keyboard: rows };
}

export function deliveredOrderKeyboard(): InlineKeyboardMarkup {
  return {
    inline_keyboard: [[{ text: "🏠 Menu chính", callback_data: "menu" }]],
  };
}

export function ordersKeyboard(orders: Array<{ order_code: string; product_name: string }>): InlineKeyboardMarkup {
  const rows = orders.map((order) => [{
    text: `${truncateTelegramText(order.product_name, 38)} • ${order.order_code}`,
    callback_data: `order:${order.order_code}`,
  }]);
  rows.push([{ text: "🏠 Menu chính", callback_data: "menu" }]);
  return { inline_keyboard: rows };
}
