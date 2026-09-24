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
import { getTelegramDeliveryForUser } from "./delivery";
import { escapeTelegramHtml } from "./formatting";
import {
  deliveredOrderMessage,
  formatTelegramVnd,
  telegramStockLine,
  truncateTelegramText,
} from "./messages";
import { deliveredOrderKeyboard } from "./keyboards";
import { TELEGRAM_ICONS } from "./icons";
import { telegramProductIdentifier } from "./products";
import type { InlineKeyboardMarkup } from "./types";

type NotificationMessage = {
  text: string;
  replyMarkup?: InlineKeyboardMarkup;
  parseMode?: "HTML";
} | null;

export type TelegramNotificationWorkerDependencies = {
  claim: typeof claimTelegramNotificationDeliveries;
  markSent: typeof markTelegramNotificationSent;
  retry: typeof retryTelegramNotification;
  block: typeof blockTelegramNotificationRecipient;
  send: typeof sendTelegramMessage;
  getProduct: typeof getTelegramNotificationProduct;
  getOrder: typeof getOrderByCode;
  getDeliveryForUser: typeof getTelegramDeliveryForUser;
};

const defaultDependencies: TelegramNotificationWorkerDependencies = {
  claim: claimTelegramNotificationDeliveries,
  markSent: markTelegramNotificationSent,
  retry: retryTelegramNotification,
  block: blockTelegramNotificationRecipient,
  send: sendTelegramMessage,
  getProduct: getTelegramNotificationProduct,
  getOrder: getOrderByCode,
  getDeliveryForUser: getTelegramDeliveryForUser,
};

function productKeyboard(
  product: NonNullable<Awaited<ReturnType<typeof getTelegramNotificationProduct>>>,
  available: boolean,
) {
  const identifier = telegramProductIdentifier(product);
  const rows: InlineKeyboardMarkup["inline_keyboard"] = [];
  if (available) rows.push([{
    text: "🛒 MUA NGAY",
    callback_data: `buy:${identifier}`,
    style: "success",
  }]);
  if (!available) rows.push([{
    text: "🛍️ Xem sản phẩm khác",
    callback_data: "products",
    style: "danger",
  }]);
  return { inline_keyboard: rows };
}

const scheduledPromotionHeadings = [
  `${TELEGRAM_ICONS.fire} <b>ĐANG ĐƯỢC QUAN TÂM</b>`,
  `${TELEGRAM_ICONS.available} <b>CÓ THỂ ĐẶT NGAY</b>`,
  `${TELEGRAM_ICONS.product} <b>GỢI Ý TỪ ACC RE</b>`,
] as const;

function scheduledPromotionHeading(seed: string) {
  const score = Array.from(seed).reduce((total, character) => total + character.charCodeAt(0), 0);
  return scheduledPromotionHeadings[score % scheduledPromotionHeadings.length];
}

function payloadStockCount(payload: Record<string, unknown>, key: string) {
  const value = payload[key];
  if (typeof value !== "number" && typeof value !== "string") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : null;
}

async function buildNotificationMessage(
  delivery: TelegramNotificationDelivery,
  deps: TelegramNotificationWorkerDependencies,
): Promise<NotificationMessage> {
  if (delivery.event_type === "ADMIN_BROADCAST") {
    if (delivery.payload.kind === "AUTO_PRODUCT_PROMOTION" && delivery.shop_product_id) {
      const product = await deps.getProduct(delivery.shop_product_id);
      if (!product || product.stock_status !== "AVAILABLE") return null;
      const stock = telegramStockLine(product);
      return {
        text: [
          scheduledPromotionHeading(delivery.event_id),
          "",
          `${TELEGRAM_ICONS.product} <b>${escapeTelegramHtml(product.name)}</b>`,
          ...(stock ? [stock.replace("<b>Kho sẵn:</b>", "<b>Kho sẵn hiện tại:</b>")] : []),
          `${TELEGRAM_ICONS.price} <b>Giá bán:</b> ${formatTelegramVnd(product.sell_price)}`,
        ].join("\n"),
        replyMarkup: productKeyboard(product, true),
        parseMode: "HTML",
      };
    }
    if (delivery.payload.kind === "PRODUCT_PUBLISHED" && delivery.shop_product_id) {
      const product = await deps.getProduct(delivery.shop_product_id);
      if (!product) return null;
      const available = product.stock_status === "AVAILABLE";
      const stock = telegramStockLine(product);
      return {
        text: [
          "🆕 <b>SẢN PHẨM MỚI</b>",
          "",
          `${TELEGRAM_ICONS.product} <b>${escapeTelegramHtml(product.name)}</b>`,
          `${TELEGRAM_ICONS.price} <b>Giá bán:</b> ${formatTelegramVnd(product.sell_price)}`,
          available
            ? `${TELEGRAM_ICONS.available} <b>Tình trạng:</b> Sẵn sàng`
            : `${TELEGRAM_ICONS.unavailable} <b>Tình trạng:</b> Tạm hết hàng`,
          ...(stock ? [stock] : []),
        ].join("\n"),
        replyMarkup: productKeyboard(product, available),
        parseMode: "HTML",
      };
    }
    const message = typeof delivery.payload.message === "string" ? delivery.payload.message.trim() : "";
    return message ? { text: truncateTelegramText(message, 3500) } : null;
  }

  if (delivery.event_type.startsWith("PRODUCT_")) {
    if (!delivery.shop_product_id) return null;
    const product = await deps.getProduct(delivery.shop_product_id);
    if (!product) return null;
    const available = product.stock_status === "AVAILABLE";
    const currentStock = payloadStockCount(delivery.payload, "current_stock")
      ?? (product.stock_known ? product.stock_quantity : null);
    const addedQuantity = payloadStockCount(delivery.payload, "added_quantity");
    if (delivery.event_type === "PRODUCT_BACK_IN_STOCK" && !available) return null;
    if (delivery.event_type === "PRODUCT_OUT_OF_STOCK" && available) return null;
    return available
      ? {
          text: [
            `${TELEGRAM_ICONS.available} <b>${escapeTelegramHtml(product.name)} đã có hàng</b>`,
            ...(addedQuantity && addedQuantity > 0
              ? [`${TELEGRAM_ICONS.stock} <b>Thêm:</b> ${addedQuantity}`]
              : []),
            ...(currentStock !== null
              ? [`${TELEGRAM_ICONS.stock} <b>Kho sẵn hiện tại:</b> ${currentStock}`]
              : []),
          ].join("\n"),
          replyMarkup: productKeyboard(product, true),
          parseMode: "HTML",
        }
      : {
          text: [
            `${TELEGRAM_ICONS.unavailable} <b>${escapeTelegramHtml(product.name)} tạm hết hàng</b>`,
            "",
            "Bot sẽ báo khi sản phẩm có hàng trở lại.",
          ].join("\n"),
          replyMarkup: productKeyboard(product, false),
          parseMode: "HTML",
        };
  }

  // Payment and processing transitions remain in the outbox for traceability,
  // but customers receive only the final delivery (or a failure notice).
  if (delivery.event_type === "PAYMENT_SUCCESS" || delivery.event_type === "ORDER_PROCESSING") {
    return null;
  }

  if (!delivery.order_code) return null;
  const order = await deps.getOrder(delivery.order_code, false);
  if (!order) return null;
  const menuKeyboard = deliveredOrderKeyboard();

  if (delivery.event_type === "ORDER_DELIVERED") {
    if (order.status !== "DA_GIAO_HANG") return null;
    const telegramUserId = Number(delivery.telegram_user_id);
    if (!Number.isSafeInteger(telegramUserId) || telegramUserId <= 0) {
      throw new Error("TELEGRAM_DELIVERY_OWNER_INVALID");
    }
    const protectedDelivery = await deps.getDeliveryForUser({
      orderCode: order.order_code,
      telegramUserId,
    });
    if (protectedDelivery.state !== "DELIVERED") {
      throw new Error("TELEGRAM_DELIVERY_NOT_READY");
    }
    return {
      text: deliveredOrderMessage({
        orderCode: order.order_code,
        productName: order.product_name,
        deliveryText: protectedDelivery.text,
      }),
      replyMarkup: menuKeyboard,
      parseMode: "HTML",
    };
  }
  if (delivery.event_type === "ORDER_REPLACED") {
    if (order.status !== "DA_GIAO_HANG") return null;
    const telegramUserId = Number(delivery.telegram_user_id);
    if (!Number.isSafeInteger(telegramUserId) || telegramUserId <= 0) {
      throw new Error("TELEGRAM_DELIVERY_OWNER_INVALID");
    }
    const protectedDelivery = await deps.getDeliveryForUser({
      orderCode: order.order_code,
      telegramUserId,
    });
    if (protectedDelivery.state !== "DELIVERED") {
      throw new Error("TELEGRAM_DELIVERY_NOT_READY");
    }
    return {
      text: deliveredOrderMessage({
        orderCode: order.order_code,
        productName: order.product_name,
        deliveryText: protectedDelivery.text,
        replaced: true,
      }),
      replyMarkup: menuKeyboard,
      parseMode: "HTML",
    };
  }
  if (delivery.event_type === "ORDER_FAILED") {
    if (order.status !== "LOI_API") return null;
    return {
      text: `⚠️ Đơn ${order.order_code} cần shop kiểm tra. Bạn không cần thanh toán thêm.`,
      replyMarkup: menuKeyboard,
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
      await deps.send(Number(delivery.chat_id), message.text, {
        replyMarkup: message.replyMarkup,
        parseMode: message.parseMode,
      });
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
