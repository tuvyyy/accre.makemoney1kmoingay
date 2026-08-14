import "server-only";

import { getOrderByCode } from "@/lib/db/orders";
import {
  blockTelegramNotificationRecipient,
  claimTelegramNotificationDeliveries,
  getTelegramNotificationProduct,
  markTelegramNotificationSent,
  retryTelegramNotification,
  type TelegramNotificationDelivery,
} from "@/lib/db/telegram-notifications";
import { TelegramApiError, sendTelegramMessage } from "./api";
import { formatTelegramVnd, truncateTelegramText } from "./messages";
import { telegramProductIdentifier } from "./products";
import type { InlineKeyboardMarkup } from "./types";

type NotificationMessage = { text: string; replyMarkup?: InlineKeyboardMarkup } | null;

export type TelegramNotificationWorkerDependencies = {
  claim: typeof claimTelegramNotificationDeliveries;
  markSent: typeof markTelegramNotificationSent;
  retry: typeof retryTelegramNotification;
  block: typeof blockTelegramNotificationRecipient;
  send: typeof sendTelegramMessage;
  getProduct: typeof getTelegramNotificationProduct;
  getOrder: typeof getOrderByCode;
};

const defaultDependencies: TelegramNotificationWorkerDependencies = {
  claim: claimTelegramNotificationDeliveries,
  markSent: markTelegramNotificationSent,
  retry: retryTelegramNotification,
  block: blockTelegramNotificationRecipient,
  send: sendTelegramMessage,
  getProduct: getTelegramNotificationProduct,
  getOrder: getOrderByCode,
};

function productKeyboard(product: NonNullable<Awaited<ReturnType<typeof getTelegramNotificationProduct>>>, available: boolean) {
  const identifier = telegramProductIdentifier(product);
  const rows: InlineKeyboardMarkup["inline_keyboard"] = [];
  if (available) rows.push([{ text: "🛒 Mua ngay", callback_data: `buy:${identifier}` }]);
  rows.push([{ text: "🔕 Bỏ theo dõi", callback_data: `unfollow:${identifier}` }]);
  if (!available) rows.push([{ text: "🛍 Xem sản phẩm khác", callback_data: "products" }]);
  return { inline_keyboard: rows };
}

async function buildNotificationMessage(
  delivery: TelegramNotificationDelivery,
  deps: TelegramNotificationWorkerDependencies,
): Promise<NotificationMessage> {
  if (delivery.event_type === "ADMIN_BROADCAST") {
    const message = typeof delivery.payload.message === "string" ? delivery.payload.message.trim() : "";
    return message ? { text: truncateTelegramText(message, 3500) } : null;
  }

  if (delivery.event_type.startsWith("PRODUCT_")) {
    if (!delivery.shop_product_id) return null;
    const product = await deps.getProduct(delivery.shop_product_id);
    if (!product) return null;
    const available = product.stock_status === "AVAILABLE";
    if (delivery.event_type === "PRODUCT_BACK_IN_STOCK" && !available) return null;
    if (delivery.event_type === "PRODUCT_OUT_OF_STOCK" && available) return null;
    return available
      ? {
          text: [
            `🟢 ${product.name} đã có hàng`,
            "",
            "📦 Tình trạng: Còn hàng",
            `💵 Giá: ${formatTelegramVnd(product.sell_price)}`,
          ].join("\n"),
          replyMarkup: productKeyboard(product, true),
        }
      : {
          text: [
            `⚠️ ${product.name.toUpperCase()} TẠM HẾT HÀNG`,
            "",
            "Bot sẽ báo khi sản phẩm có hàng trở lại.",
          ].join("\n"),
          replyMarkup: productKeyboard(product, false),
        };
  }

  if (!delivery.order_code) return null;
  const order = await deps.getOrder(delivery.order_code, false);
  if (!order) return null;
  const orderButton = {
    inline_keyboard: [[{ text: "🔐 Xem đơn hàng", callback_data: `order:${order.order_code}` }]],
  } satisfies InlineKeyboardMarkup;

  if (delivery.event_type === "PAYMENT_SUCCESS") {
    if (order.payment_status !== "PAID") return null;
    return {
      text: `✅ Đã nhận thanh toán\nĐơn ${order.order_code} đang được chuẩn bị xử lý.`,
      replyMarkup: orderButton,
    };
  }
  if (delivery.event_type === "ORDER_PROCESSING") {
    if (!["DANG_XU_LY", "DANG_GOI_API", "CHO_XU_LY_THU_CONG"].includes(order.status)) return null;
    return {
      text: `⚙️ Đơn ${order.order_code} đang được xử lý.`,
      replyMarkup: orderButton,
    };
  }
  if (delivery.event_type === "ORDER_DELIVERED") {
    if (order.status !== "DA_GIAO_HANG") return null;
    return {
      text: `📦 Đơn ${order.order_code} đã giao\nMở đơn hàng để xem nội dung nhận hàng.`,
      replyMarkup: orderButton,
    };
  }
  if (delivery.event_type === "ORDER_FAILED") {
    if (order.status !== "LOI_API") return null;
    return {
      text: `⚠️ Đơn ${order.order_code} cần shop kiểm tra. Bạn không cần thanh toán thêm.`,
      replyMarkup: orderButton,
    };
  }
  return null;
}

function isPermanentTelegramError(error: unknown) {
  if (!(error instanceof TelegramApiError)) return false;
  const description = error.telegramDescription?.toLowerCase() ?? "";
  return error.telegramCode === 403
    || description.includes("bot was blocked")
    || description.includes("chat not found")
    || description.includes("user is deactivated");
}

export async function processTelegramNotificationBatch(
  limit = 25,
  overrides: Partial<TelegramNotificationWorkerDependencies> = {},
) {
  const deps = { ...defaultDependencies, ...overrides };
  const deliveries = await deps.claim(limit);
  const result = { claimed: deliveries.length, sent: 0, retried: 0, blocked: 0, skipped: 0 };

  for (const delivery of deliveries) {
    try {
      const message = await buildNotificationMessage(delivery, deps);
      if (!message) {
        await deps.markSent(delivery.id);
        result.skipped += 1;
        continue;
      }
      await deps.send(Number(delivery.chat_id), message.text, { replyMarkup: message.replyMarkup });
      await deps.markSent(delivery.id);
      result.sent += 1;
    } catch (error) {
      const safeError = error instanceof Error ? error.message : "Telegram delivery failed";
      if (isPermanentTelegramError(error)) {
        await deps.block({
          deliveryId: delivery.id,
          telegramUserId: delivery.telegram_user_id,
          error: safeError,
        });
        result.blocked += 1;
      } else {
        await deps.retry(delivery.id, delivery.attempts, safeError);
        result.retried += 1;
      }
    }
  }
  return result;
}
