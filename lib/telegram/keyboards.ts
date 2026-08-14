import type { Product } from "@/types/products";
import type { InlineKeyboardMarkup } from "./types";
import { formatTelegramVnd, truncateTelegramText } from "./messages";
import { isTelegramProductPurchasable, telegramProductIdentifier } from "./products";

function safeWebsiteUrl(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    const ipv4 = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)?.slice(1).map(Number);
    const privateIpv4 = ipv4 && (
      ipv4.some((part) => part > 255)
      || ipv4[0] === 0
      || ipv4[0] === 10
      || ipv4[0] === 127
      || (ipv4[0] === 169 && ipv4[1] === 254)
      || (ipv4[0] === 172 && ipv4[1] >= 16 && ipv4[1] <= 31)
      || (ipv4[0] === 192 && ipv4[1] === 168)
    );
    const privateHostname = hostname === "localhost"
      || !hostname.includes(".")
      || hostname.endsWith(".localhost")
      || hostname.endsWith(".local")
      || hostname.endsWith(".internal")
      || hostname === "::"
      || hostname === "::1"
      || /^f[cd][0-9a-f:]*$/i.test(hostname)
      || /^fe[89ab][0-9a-f:]*$/i.test(hostname);

    if (url.protocol !== "https:" || url.username || url.password || privateIpv4 || privateHostname) {
      return null;
    }
    return url.toString();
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
  showPaymentFallback?: boolean;
}): InlineKeyboardMarkup {
  const rows: InlineKeyboardMarkup["inline_keyboard"] = [];
  const paymentUrl = safePaymentUrl(input.paymentUrl);
  if (input.awaitingPayment) {
    rows.push([{ text: "🔄 Kiểm tra thanh toán", callback_data: `check:${input.orderCode}` }]);
    if (input.showPaymentFallback && paymentUrl) {
      rows.push([{ text: "Mở PayOS (dự phòng)", url: paymentUrl }]);
    }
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
