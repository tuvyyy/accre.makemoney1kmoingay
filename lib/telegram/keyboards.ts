import type { Product } from "@/types/products";
import type { InlineKeyboardButton, InlineKeyboardMarkup, ReplyKeyboardMarkup } from "./types";
import { formatTelegramVnd, truncateTelegramText } from "./messages";
import { isTelegramProductPurchasable, telegramProductIdentifier } from "./products";
import { TELEGRAM_SUPPORT_URL, TELEGRAM_SUPPORT_USERNAME } from "./support";
import { TELEGRAM_DELIVERY_ICONS } from "./icons";

export function productCallbackData(product: Pick<Product, "id" | "slug">) {
  return `product:${telegramProductIdentifier(product)}`;
}

export function mainMenuKeyboard(appUrl?: string): InlineKeyboardMarkup {
  const rows: InlineKeyboardMarkup["inline_keyboard"] = [
    [
      { text: "🛍️ Sản phẩm", callback_data: "products" },
      { text: "🧾 Đơn hàng", callback_data: "orders" },
    ],
    [{ text: "💬 Hỗ trợ khách hàng", callback_data: "support" }],
  ];
  void appUrl;
  return { inline_keyboard: rows };
}

export function persistentMenuKeyboard(): ReplyKeyboardMarkup {
  return {
    keyboard: [
      [{ text: "🛍️ Sản phẩm" }, { text: "🧾 Đơn hàng" }],
      [{ text: "💬 Hỗ trợ khách hàng" }],
    ],
    resize_keyboard: true,
    is_persistent: true,
    input_field_placeholder: "Chọn menu nhanh...",
  };
}

export function supportKeyboard(): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [{ text: `💬 Chat với @${TELEGRAM_SUPPORT_USERNAME}`, url: TELEGRAM_SUPPORT_URL, style: "primary" }],
      [{ text: "🏠 Trang chính", callback_data: "menu" }],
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
      [{ text: "🏠 Trang chính", callback_data: "menu" }],
    ],
  };
}

function refreshProductsButton(): InlineKeyboardButton {
  return {
    text: "🔄 Cập nhật danh sách",
    callback_data: "products",
    style: "primary",
  };
}

export function productListButtonLabel(product: Product) {
  const status = product.stock_status.toUpperCase();
  const presentation = status === "AVAILABLE"
    ? { icon: "🟢", suffix: "" }
    : status === "CONTACT"
      ? { icon: "🟡", suffix: " (Liên hệ)" }
      : status === "DISABLED"
        ? { icon: "⚫", suffix: " (Tạm ngừng)" }
        : status === "OUT_OF_STOCK"
          ? { icon: "🔴", suffix: " (Hết hàng)" }
          : { icon: "🔵", suffix: " (Đang cập nhật)" };
  const stock = status === "AVAILABLE" && product.stock_known && product.stock_quantity != null
    ? ` • còn ${Math.max(0, Math.floor(product.stock_quantity))}`
    : "";
  const iconPrefix = `${presentation.icon} `;
  const trailingText = ` · ${formatTelegramVnd(product.sell_price)}${stock}${presentation.suffix}`;
  const fixedLength = Array.from(`${iconPrefix}${trailingText}`).length;
  const productNameLimit = Math.max(12, 64 - fixedLength);

  return `${iconPrefix}${truncateTelegramText(product.name, productNameLimit)}${trailingText}`;
}

export function backToProductsKeyboard(): InlineKeyboardMarkup {
  return {
    inline_keyboard: [[{ text: "⬅️ Danh sách sản phẩm", callback_data: "products" }]],
  };
}

export function productDetailKeyboard(product: Product): InlineKeyboardMarkup {
  const rows: InlineKeyboardMarkup["inline_keyboard"] = [];
  if (isTelegramProductPurchasable(product)) {
    rows.push([{
      text: "♡ Mua ngay",
      callback_data: `buy:${telegramProductIdentifier(product)}`,
      style: "success",
    }]);
  }
  rows.push([{ text: "⬅️ Danh sách sản phẩm", callback_data: "products" }]);
  return { inline_keyboard: rows };
}

export function purchaseConfirmationKeyboard(checkoutId: string, quantity = 1): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [{ text: "♡ Xác nhận mua", callback_data: `confirm:${checkoutId}${quantity > 1 ? `:${quantity}` : ""}`, style: "success" }],
      [{ text: "◇ Đổi số lượng", callback_data: `qty:${checkoutId}:${quantity}` }],
      [{ text: "‹ Quay lại sản phẩm", callback_data: "products" }],
    ],
  };
}

export function quantitySelectionKeyboard(checkoutId: string, quantity: number, maximum: number): InlineKeyboardMarkup {
  const quantities = Array.from({ length: maximum }, (_, index) => index + 1);
  return { inline_keyboard: [
    ...Array.from({ length: Math.ceil(quantities.length / 5) }, (_, row) => quantities.slice(row * 5, row * 5 + 5).map((value) => ({
      text: String(value), callback_data: `qty:${checkoutId}:${value}`,
      ...(value === quantity ? { style: "success" as const } : {}),
    }))),
    [{ text: "♡ Tiếp tục", callback_data: `qty-ok:${checkoutId}:${quantity}`, style: "success" }],
    [{ text: "‹ Danh sách sản phẩm", callback_data: "products" }],
  ] };
}

export function busyKeyboard(): InlineKeyboardMarkup {
  return {
    inline_keyboard: [[{ text: "(｡•́‿•̀｡) Đợi một chút nhé…", callback_data: "noop" }]],
  };
}

export function orderActionsKeyboard(input: {
  orderCode: string;
  paymentUrl?: string | null;
  awaitingPayment: boolean;
  showPaymentFallback?: boolean;
}): InlineKeyboardMarkup {
  const rows: InlineKeyboardMarkup["inline_keyboard"] = [];
  if (input.awaitingPayment && input.showPaymentFallback) {
    if (input.paymentUrl) rows.push([{ text: "↗ Mở trang thanh toán", url: input.paymentUrl }]);
    rows.push([{ text: "↻ Tạo lại QR", callback_data: `pay:${input.orderCode}`, style: "primary" }]);
  }
  rows.push([{ text: "🏠 Trang chính", callback_data: "menu" }]);
  return { inline_keyboard: rows };
}

export function deliveredOrderKeyboard(): InlineKeyboardMarkup {
  return {
    inline_keyboard: [[{ text: `${TELEGRAM_DELIVERY_ICONS.home} Trang chính`, callback_data: "menu" }]],
  };
}

export function ordersKeyboard(orders: Array<{ order_code: string; product_name: string }>): InlineKeyboardMarkup {
  const rows = orders.map((order) => [{
    text: `${truncateTelegramText(order.product_name, 38)} • ${order.order_code}`,
    callback_data: `order:${order.order_code}`,
  }]);
  rows.push([{ text: "🏠 Trang chính", callback_data: "menu" }]);
  return { inline_keyboard: rows };
}
