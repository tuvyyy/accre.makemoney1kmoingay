import "server-only";

import { getOrderByCode } from "@/lib/db/orders";
import {
  blockTelegramNotificationRecipient,
  claimTelegramNotificationDeliveries,
  getTelegramNotificationProduct,
  getTelegramConfirmedSale,
  markTelegramNotificationSent,
  retryTelegramNotification,
  type TelegramNotificationDelivery,
} from "@/lib/db/telegram-notifications";
import { TelegramApiError, sendTelegramMessage, sendTelegramPhoto } from "./api";
import { telegramCardPhoto } from "./card-banner";
import { getTelegramDeliveryForUser } from "./delivery";
import { escapeTelegramHtml } from "./formatting";
import {
  deliveredOrderMessage,
  formatTelegramVnd,
  telegramStockLine,
  truncateTelegramText,
} from "./messages";
import { deliveredOrderKeyboard } from "./keyboards";
import { TELEGRAM_ICONS, TELEGRAM_MOODS } from "./icons";
import { telegramProductIdentifier } from "./products";
import type { InlineKeyboardMarkup } from "./types";

type NotificationMessage = {
  text: string;
  replyMarkup?: InlineKeyboardMarkup;
  parseMode?: "HTML";
  additionalTexts?: string[];
  card?: boolean;
} | null;

export type TelegramNotificationWorkerDependencies = {
  claim: typeof claimTelegramNotificationDeliveries;
  markSent: typeof markTelegramNotificationSent;
  retry: typeof retryTelegramNotification;
  block: typeof blockTelegramNotificationRecipient;
  send: typeof sendTelegramMessage;
  sendPhoto: typeof sendTelegramPhoto;
  getProduct: typeof getTelegramNotificationProduct;
  getSale: typeof getTelegramConfirmedSale;
  getOrder: typeof getOrderByCode;
  getDeliveryForUser: typeof getTelegramDeliveryForUser;
};

const defaultDependencies: TelegramNotificationWorkerDependencies = {
  claim: claimTelegramNotificationDeliveries,
  markSent: markTelegramNotificationSent,
  retry: retryTelegramNotification,
  block: blockTelegramNotificationRecipient,
  send: sendTelegramMessage,
  sendPhoto: sendTelegramPhoto,
  getProduct: getTelegramNotificationProduct,
  getSale: getTelegramConfirmedSale,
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
    text: "♡ Mua ngay",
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
  if (delivery.event_type === "SALE_CONFIRMED") {
    if (!delivery.order_code || !delivery.shop_product_id) return null;
    const sale = await deps.getSale({
      orderCode: delivery.order_code,
      shopProductId: delivery.shop_product_id,
      telegramUserId: delivery.telegram_user_id,
      chatId: delivery.chat_id,
    });
    if (!sale) return null;
    const product = await deps.getProduct(delivery.shop_product_id);
    if (!product) return null;
    const status = sale.status === "DA_GIAO_HANG"
      ? "Đơn đã được giao thành công."
      : sale.fulfillment_type === "MANUAL" || sale.status === "CHO_XU_LY_THU_CONG"
        ? "Đơn đã được xác nhận. Shop đang chuẩn bị giao hàng."
        : "Đơn đã được xác nhận và đang giao tự động.";
    return {
      text: [
        "✦ <b>VỪA CÓ KHÁCH MUA THÀNH CÔNG</b>",
        TELEGRAM_MOODS.confirm,
        "",
        `<b>${escapeTelegramHtml(truncateTelegramText(sale.product_name, 300))}</b>`,
        `□ <b>Số lượng:</b> ${sale.quantity ?? 1}`,
        `✓ ${status}`,
      ].join("\n"),
      replyMarkup: { inline_keyboard: [[{
        text: "♡ Xem & mua sản phẩm",
        callback_data: `product:${telegramProductIdentifier(product)}`,
        style: "success",
      }]] },
      parseMode: "HTML",
    };
  }
  if (delivery.event_type === "ADMIN_BROADCAST") {
    if (delivery.payload.kind === "AUTO_PRODUCT_PROMOTION" && delivery.shop_product_id) {
      const product = await deps.getProduct(delivery.shop_product_id);
      if (!product || product.stock_status !== "AVAILABLE") return null;
      const stock = telegramStockLine(product)?.replace(/^□ /, "");
      return {
        text: [
          scheduledPromotionHeading(delivery.event_id),
          TELEGRAM_MOODS.browse,
          "",
          `<b>${escapeTelegramHtml(product.name)}</b>`,
          ...(stock ? [stock.replace("<b>Kho sẵn:</b>", "<b>Kho sẵn hiện tại:</b>")] : []),
          `<b>Giá bán:</b> ${formatTelegramVnd(product.sell_price)}`,
        ].join("\n"),
        replyMarkup: productKeyboard(product, true),
        parseMode: "HTML",
      };
    }
    if (delivery.payload.kind === "PRODUCT_PUBLISHED" && delivery.shop_product_id) {
      const product = await deps.getProduct(delivery.shop_product_id);
      if (!product) return null;
      const available = product.stock_status === "AVAILABLE";
      const stock = telegramStockLine(product)?.replace(/^□ /, "");
      return {
        text: [
          "🆕 <b>SẢN PHẨM MỚI</b>",
          TELEGRAM_MOODS.welcome,
          "",
          `<b>${escapeTelegramHtml(product.name)}</b>`,
          `<b>Giá bán:</b> ${formatTelegramVnd(product.sell_price)}`,
          available
            ? "<b>Tình trạng:</b> Sẵn sàng"
            : "<b>Tình trạng:</b> Tạm hết hàng",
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
    if (product.latest_stock_event_id !== undefined && product.latest_stock_event_id !== delivery.event_id) return null;
    const available = product.stock_status === "AVAILABLE";
    const currentStock = (product.stock_known ? product.stock_quantity : null)
      ?? payloadStockCount(delivery.payload, "current_stock");
    const addedQuantity = payloadStockCount(delivery.payload, "added_quantity");
    if (delivery.event_type === "PRODUCT_BACK_IN_STOCK" && !available) return null;
    if (delivery.event_type === "PRODUCT_OUT_OF_STOCK" && available) return null;
    return available
      ? {
          text: [
            `<b>${escapeTelegramHtml(product.name)} đã có hàng</b>`,
            TELEGRAM_MOODS.success,
            "",
            ...(addedQuantity && addedQuantity > 0
              ? [`<b>Thêm:</b> ${addedQuantity}`]
              : []),
            ...(currentStock !== null
              ? [`<b>Kho sẵn hiện tại:</b> ${currentStock}`]
              : []),
            `<b>Giá bán:</b> ${formatTelegramVnd(product.sell_price)}`,
          ].join("\n"),
          replyMarkup: productKeyboard(product, true),
          parseMode: "HTML",
        }
      : {
          text: [
            `<b>${escapeTelegramHtml(product.name)} tạm hết hàng</b>`,
            TELEGRAM_MOODS.empty,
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

  if (delivery.event_type === "ORDER_EXPIRED") {
    // A late payment may have moved the order into review since it expired.
    if (order.status !== "DA_HUY" || order.payment_status !== "CANCELLED" || order.payment_review_required) return null;
    return {
      text: [
        "◷ <b>QR HẾT HẠN</b>",
        "ʕ ᵔᴥᵔ ʔ",
        "",
        `⌗ <b>Mã đơn:</b> <code>${escapeTelegramHtml(order.order_code)}</code>`,
        `<b>${escapeTelegramHtml(order.product_name)}</b>`,
        "",
        "Đã hết 3 phút thanh toán. Đơn chưa thanh toán đã được hủy.",
        "Bạn chọn mua lại để tạo QR mới nhé ♡",
      ].join("\n"),
      parseMode: "HTML",
      replyMarkup: { inline_keyboard: [[{ text: "♡ Chọn mua lại", callback_data: "products", style: "success" }]] },
    };
  }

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
      card: true,
      text: deliveredOrderMessage({
        orderCode: order.order_code,
        productName: order.product_name,
        deliveryText: protectedDelivery.text,
        quantity: order.quantity ?? 1,
        unitIndex: protectedDelivery.additionalTexts?.length ? 1 : undefined,
        partCount: (protectedDelivery.additionalTexts?.length ?? 0) + 1,
      }),
      additionalTexts: protectedDelivery.additionalTexts?.map((deliveryText, index) => deliveredOrderMessage({
        orderCode: order.order_code, productName: order.product_name, deliveryText,
        quantity: order.quantity ?? 1, unitIndex: index + 2, partCount: (protectedDelivery.additionalTexts?.length ?? 0) + 1,
      })),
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
      card: true,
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
  orderCode?: string,
) {
  const deps = { ...defaultDependencies, ...overrides };
  const deliveries = orderCode ? await deps.claim(limit, orderCode) : await deps.claim(limit);
  const result = { claimed: deliveries.length, sent: 0, retried: 0, blocked: 0, skipped: 0 };

  for (const delivery of deliveries) {
    try {
      const message = await buildNotificationMessage(delivery, deps);
      if (!message) {
        await deps.markSent(delivery.id);
        result.skipped += 1;
        continue;
      }
      for (const text of [message.text, ...message.additionalTexts ?? []]) {
        const options = { replyMarkup: message.replyMarkup, parseMode: message.parseMode };
        const photo = message.card ? telegramCardPhoto(text) : undefined;
        if (photo) {
          try { await deps.sendPhoto(Number(delivery.chat_id), photo, text, options); continue; }
          catch (error) { if (isPermanentTelegramError(error)) throw error; }
        }
        await deps.send(Number(delivery.chat_id), text, options);
      }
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

export function processTelegramNotificationEvent(eventId: string, limit = 25) {
  return processTelegramNotificationBatch(limit, {
    claim: (batchLimit) => claimTelegramNotificationDeliveries(batchLimit, undefined, eventId),
  });
}

export function processTelegramExpirationNotifications(limit = 25) {
  return processTelegramNotificationBatch(limit, {
    claim: (batchLimit) => claimTelegramNotificationDeliveries(batchLimit, undefined, undefined, "ORDER_EXPIRED"),
  });
}
