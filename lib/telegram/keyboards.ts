import type { Product } from "@/types/products";
import type { InlineKeyboardMarkup } from "./types";
import { formatTelegramVnd, truncateTelegramText } from "./messages";
import { isTelegramProductPurchasable, telegramProductIdentifier } from "./products";

function safeWebsiteUrl(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function productCallbackData(product: Pick<Product, "id" | "slug">) {
  return `product:${telegramProductIdentifier(product)}`;
}

export function mainMenuKeyboard(appUrl?: string): InlineKeyboardMarkup {
  const rows: InlineKeyboardMarkup["inline_keyboard"] = [
    [{ text: "🛍 Xem sản phẩm", callback_data: "products" }],
    [{ text: "📦 Đơn của tôi", callback_data: "orders" }],
    [{ text: "🔔 Thông báo", callback_data: "notifications" }],
  ];
  const websiteUrl = safeWebsiteUrl(appUrl);
  if (websiteUrl) rows.push([{ text: "🌐 Mở website", url: websiteUrl }]);
  return { inline_keyboard: rows };
}

export function productListKeyboard(products: Product[]): InlineKeyboardMarkup {
  return {
    inline_keyboard: products.map((product) => [{
      text: `${truncateTelegramText(product.name, 44)} • ${formatTelegramVnd(product.sell_price)}`,
      callback_data: productCallbackData(product),
    }]),
  };
}

export function backToProductsKeyboard(): InlineKeyboardMarkup {
  return {
    inline_keyboard: [[{ text: "← Danh sách sản phẩm", callback_data: "products" }]],
  };
}

export function productDetailKeyboard(product: Product, following = false): InlineKeyboardMarkup {
  const rows: InlineKeyboardMarkup["inline_keyboard"] = [];
  if (isTelegramProductPurchasable(product)) {
    rows.push([{
      text: "🛒 Mua ngay",
      callback_data: `buy:${telegramProductIdentifier(product)}`,
    }]);
  }
  rows.push([{
    text: following ? "🔕 Bỏ theo dõi" : "🔔 Theo dõi sản phẩm",
    callback_data: `${following ? "unfollow" : "follow"}:${telegramProductIdentifier(product)}`,
  }]);
  rows.push([{ text: "← Danh sách sản phẩm", callback_data: "products" }]);
  return { inline_keyboard: rows };
}

export function notificationPreferencesKeyboard(enabled: boolean): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [{
        text: enabled ? "🔕 Tắt tất cả" : "🔔 Bật tất cả",
        callback_data: enabled ? "notifications:off" : "notifications:on",
      }],
      [{ text: "← Menu", callback_data: "menu" }],
    ],
  };
}

export function purchaseConfirmationKeyboard(checkoutId: string): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [{ text: "✅ Xác nhận mua", callback_data: `confirm:${checkoutId}` }],
      [{ text: "❌ Hủy", callback_data: "products" }],
    ],
  };
}

function safePaymentUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function orderActionsKeyboard(input: {
  orderCode: string;
  paymentUrl?: string | null;
  awaitingPayment: boolean;
}): InlineKeyboardMarkup {
  const rows: InlineKeyboardMarkup["inline_keyboard"] = [];
  const paymentUrl = safePaymentUrl(input.paymentUrl);
  if (input.awaitingPayment && paymentUrl) {
    rows.push([{ text: "💳 Thanh toán PayOS", url: paymentUrl }]);
  }
  if (input.awaitingPayment) {
    rows.push([{ text: "✅ Tôi đã thanh toán", callback_data: `check:${input.orderCode}` }]);
    if (!paymentUrl) rows.push([{ text: "🔄 Tạo lại link thanh toán", callback_data: `pay:${input.orderCode}` }]);
  }
  rows.push([{ text: "📦 Xem đơn", callback_data: `order:${input.orderCode}` }]);
  rows.push([{ text: "🏠 Menu chính", callback_data: "menu" }]);
  return { inline_keyboard: rows };
}

export function ordersKeyboard(orders: Array<{ order_code: string; product_name: string }>): InlineKeyboardMarkup {
  const rows = orders.map((order) => [{
    text: `${truncateTelegramText(order.product_name, 38)} • ${order.order_code}`,
    callback_data: `order:${order.order_code}`,
  }]);
  rows.push([{ text: "🏠 Menu chính", callback_data: "menu" }]);
  return { inline_keyboard: rows };
}
