import "server-only";

import fs from "node:fs";
import path from "node:path";

import {
  getActiveProductsForTelegram,
  getProductBySlugForTelegram,
} from "@/lib/db";
import { upsertTelegramUser } from "@/lib/db/telegram-notifications";
import {
  answerCallbackQuery,
  editTelegramMessageCaption,
  editTelegramMessageReplyMarkup,
  editTelegramMessageText,
  isTelegramMessageNotModifiedError,
  sendTelegramAnimation,
  sendTelegramMessage,
  sendTelegramPhoto,
  setMessageReaction,
} from "./api";
import {
  beginTelegramPurchase,
  checkTelegramPayment,
  type TelegramCommerceView,
  confirmTelegramPurchase,
  getTelegramOrderView,
  getTelegramOrdersView,
  retryTelegramPayment,
} from "./commerce";
import {
  backToProductsKeyboard,
  busyKeyboard,
  mainMenuKeyboard,
  persistentMenuKeyboard,
  productDetailKeyboard,
  productListKeyboard,
  supportKeyboard,
} from "./keyboards";
import {
  productDetailMessage,
  productListMessage,
  productUnavailableMessage,
  quickMenuMessage,
  startMessage,
  supportMessage,
} from "./messages";
import { resolveTelegramProduct } from "./products";
import type {
  InlineKeyboardMarkup,
  TelegramCallbackQuery,
  TelegramMessage,
  TelegramUpdate,
} from "./types";

type MessageOptions = {
  replyMarkup?: InlineKeyboardMarkup;
  parseMode?: "HTML";
};

let cachedBannerBuffer: Buffer | null = null;
function getLocalBannerBuffer(): Buffer | null {
  if (cachedBannerBuffer) return cachedBannerBuffer;
  try {
    const rotatingPath = path.join(process.cwd(), "public", "brand", "telegram-rotating-icon.gif");
    if (fs.existsSync(rotatingPath)) {
      cachedBannerBuffer = fs.readFileSync(rotatingPath);
      return cachedBannerBuffer;
    }
    const legacyPath = path.join(process.cwd(), "public", "brand", "telegram-banner.gif");
    if (fs.existsSync(legacyPath)) {
      cachedBannerBuffer = fs.readFileSync(legacyPath);
      return cachedBannerBuffer;
    }
  } catch {
    // ignore
  }
  return null;
}

function getAnimationMedia(dependencies?: TelegramRouterDependencies): Buffer | string | null {
  const localBuffer = getLocalBannerBuffer();
  if (localBuffer) return localBuffer;
  if (process.env.TELEGRAM_BANNER_ANIMATION_URL?.trim()) {
    return process.env.TELEGRAM_BANNER_ANIMATION_URL.trim();
  }
  const appUrl = dependencies?.appUrl ?? process.env.NEXT_PUBLIC_APP_URL;
  if (appUrl) {
    return `${appUrl.replace(/\/$/, "")}/brand/telegram-rotating-icon.gif`;
  }
  return null;
}

type TelegramRouterDependencies = {
  getActiveProducts: typeof getActiveProductsForTelegram;
  getProductBySlug: typeof getProductBySlugForTelegram;
  sendMessage: typeof sendTelegramMessage;
  sendPhoto: typeof sendTelegramPhoto;
  sendAnimation?: typeof sendTelegramAnimation;
  setMessageReaction?: typeof setMessageReaction;
  editMessage: typeof editTelegramMessageText;
  editCaption: typeof editTelegramMessageCaption;
  editReplyMarkup: typeof editTelegramMessageReplyMarkup;
  answerCallback: typeof answerCallbackQuery;
  beginPurchase: typeof beginTelegramPurchase;
  confirmPurchase: typeof confirmTelegramPurchase;
  listOrders: typeof getTelegramOrdersView;
  getOrder: typeof getTelegramOrderView;
  retryPayment: typeof retryTelegramPayment;
  checkPayment: typeof checkTelegramPayment;
  registerUser: typeof upsertTelegramUser;
  appUrl?: string;
};

const defaultDependencies: TelegramRouterDependencies = {
  getActiveProducts: getActiveProductsForTelegram,
  getProductBySlug: getProductBySlugForTelegram,
  sendMessage: sendTelegramMessage,
  sendPhoto: sendTelegramPhoto,
  sendAnimation: sendTelegramAnimation,
  setMessageReaction,
  editMessage: editTelegramMessageText,
  editCaption: editTelegramMessageCaption,
  editReplyMarkup: editTelegramMessageReplyMarkup,
  answerCallback: answerCallbackQuery,
  beginPurchase: beginTelegramPurchase,
  confirmPurchase: confirmTelegramPurchase,
  listOrders: getTelegramOrdersView,
  getOrder: getTelegramOrderView,
  retryPayment: retryTelegramPayment,
  checkPayment: checkTelegramPayment,
  registerUser: upsertTelegramUser,
  appUrl: process.env.NEXT_PUBLIC_APP_URL,
};

function logTelegramError(context: string, update: TelegramUpdate, error: unknown) {
  const detail = {
    context,
    updateId: update.update_id,
    errorName: error instanceof Error ? error.name : "UnknownError",
    error: error instanceof Error ? error.message : "Unknown Telegram handling error",
  };
  // Next's structured dev logger can collapse a second Error/object argument
  // into `{}`. A single serialized line preserves the useful, non-secret
  // diagnostic context in both local logs and production log drains.
  console.error(`Telegram bot handling failed ${JSON.stringify(detail)}`);
}

function isMediaMessage(message: TelegramMessage) {
  return Boolean(message.photo?.length || message.animation || (message.caption && !message.text));
}

async function updateCallbackMessage(
  callback: TelegramCallbackQuery,
  text: string,
  options: MessageOptions,
  dependencies: TelegramRouterDependencies,
) {
  const message = callback.message;
  if (!message) return;

  try {
    if (isMediaMessage(message)) {
      if (text.length <= 1024) {
        try {
          await dependencies.editCaption(message.chat.id, message.message_id, text, options);
          return;
        } catch (error) {
          if (isTelegramMessageNotModifiedError(error)) return;
          // If editing caption failed because Telegram received it as text, attempt editMessage
          if (dependencies.editMessage && (error as Error)?.message?.toLowerCase().includes("no caption")) {
            await dependencies.editMessage(message.chat.id, message.message_id, text, options);
            return;
          }
          throw error;
        }
      }
      await dependencies.editReplyMarkup(message.chat.id, message.message_id, { inline_keyboard: [] });
      await dependencies.sendMessage(message.chat.id, text, options);
      return;
    }

    try {
      await dependencies.editMessage(message.chat.id, message.message_id, text, options);
    } catch (error) {
      if (isTelegramMessageNotModifiedError(error)) return;
      if (dependencies.editCaption && (error as Error)?.message?.toLowerCase().includes("no text")) {
        await dependencies.editCaption(message.chat.id, message.message_id, text, options);
        return;
      }
      throw error;
    }
  } catch (error) {
    if (isTelegramMessageNotModifiedError(error)) return;
    throw error;
  }
}

async function setBusyState(
  callback: TelegramCallbackQuery,
  dependencies: TelegramRouterDependencies,
) {
  const message = callback.message;
  if (!message) return;
  try {
    await dependencies.editReplyMarkup(message.chat.id, message.message_id, busyKeyboard());
  } catch (error) {
    if (!isTelegramMessageNotModifiedError(error)) throw error;
  }
}

async function hideCallbackActions(
  callback: TelegramCallbackQuery,
  dependencies: TelegramRouterDependencies,
) {
  const message = callback.message;
  if (!message) return;
  try {
    await dependencies.editReplyMarkup(message.chat.id, message.message_id, { inline_keyboard: [] });
  } catch {
    // This is a cosmetic transition only. Navigation must still work if the
    // original message can no longer be edited by Telegram.
  }
}

async function displayCommerceView(
  callback: TelegramCallbackQuery,
  view: TelegramCommerceView,
  dependencies: TelegramRouterDependencies,
) {
  const message = callback.message;
  if (!message) return;

  if (!view.photo) {
    await updateCallbackMessage(callback, view.text, {
      replyMarkup: view.replyMarkup,
      parseMode: view.parseMode,
    }, dependencies);
    return;
  }

  if (isMediaMessage(message)) {
    await updateCallbackMessage(callback, view.text, {
      replyMarkup: view.replyMarkup,
      parseMode: view.parseMode,
    }, dependencies);
    return;
  }

  await updateCallbackMessage(callback, "Đã tạo đơn. Mã QR thanh toán ở tin nhắn bên dưới.", {
    replyMarkup: { inline_keyboard: [] },
  }, dependencies);
  try {
    await dependencies.sendPhoto(message.chat.id, view.photo, view.text, {
      replyMarkup: view.replyMarkup,
      parseMode: view.parseMode,
    });
  } catch {
    await dependencies.sendMessage(message.chat.id, view.text, {
      replyMarkup: view.fallbackReplyMarkup ?? view.replyMarkup,
      parseMode: view.parseMode,
    });
  }
}

async function handleCallback(
  update: TelegramUpdate,
  callback: TelegramCallbackQuery,
  dependencies: TelegramRouterDependencies,
) {
  const data = callback.data ?? "";
  if (!callback.message || data === "noop") return;

  try {
    const reaction = data.startsWith("confirm:")
      ? "🎉"
      : data.startsWith("buy:")
        ? "🔥"
        : data.startsWith("product:")
          ? "⚡"
          : "✨";
    void dependencies.setMessageReaction?.(callback.message.chat.id, callback.message.message_id, reaction, { isBig: true })?.catch(() => {});
  } catch {
    // Non-blocking animation
  }

  if (data === "products" || data.startsWith("product:") || /^(buy|confirm|pay|check):/.test(data)) {
    await setBusyState(callback, dependencies);
  }
  if (data === "orders" || data === "menu" || data === "support") {
    await hideCallbackActions(callback, dependencies);
  }

  if (data === "products") {
    const products = await dependencies.getActiveProducts();
    await updateCallbackMessage(callback, productListMessage(products.length), {
      replyMarkup: productListKeyboard(products),
      parseMode: "HTML",
    }, dependencies);
    return;
  }

  if (data.startsWith("product:")) {
    const identifier = data.slice("product:".length);
    const product = identifier ? await resolveTelegramProduct(identifier, dependencies) : null;
    const detailText = product ? productDetailMessage(product) : productUnavailableMessage();
    const detailMarkup = product ? productDetailKeyboard(product) : backToProductsKeyboard();

    if (callback.message && !isMediaMessage(callback.message)) {
      const anim = getAnimationMedia(dependencies);
      if (anim && dependencies.sendAnimation && process.env.TELEGRAM_BOT_TOKEN?.trim()) {
        try {
          await hideCallbackActions(callback, dependencies);
          await dependencies.sendAnimation(callback.message.chat.id, anim, detailText, {
            replyMarkup: detailMarkup,
            parseMode: product ? "HTML" : undefined,
          });
          return;
        } catch {
          // fallback to updateCallbackMessage
        }
      }
    }

    await updateCallbackMessage(
      callback,
      detailText,
      {
        replyMarkup: detailMarkup,
        parseMode: product ? "HTML" : undefined,
      },
      dependencies,
    );
    return;
  }

  if (data === "menu") {
    await updateCallbackMessage(callback, startMessage(), {
      replyMarkup: mainMenuKeyboard(dependencies.appUrl),
      parseMode: "HTML",
    }, dependencies);
    return;
  }

  if (data === "orders") {
    await displayCommerceView(callback, await dependencies.listOrders(callback.from), dependencies);
    return;
  }

  if (data === "support") {
    await updateCallbackMessage(callback, supportMessage(), {
      replyMarkup: supportKeyboard(),
      parseMode: "HTML",
    }, dependencies);
    return;
  }

  if (data.startsWith("buy:")) {
    const view = await dependencies.beginPurchase({
      productIdentifier: data.slice("buy:".length),
      user: callback.from,
      chatId: callback.message.chat.id,
    });
    await displayCommerceView(callback, view, dependencies);
    return;
  }

  if (data.startsWith("confirm:")) {
    const view = await dependencies.confirmPurchase({
      checkoutId: data.slice("confirm:".length),
      user: callback.from,
    });
    await displayCommerceView(callback, view, dependencies);
    return;
  }

  const orderAction = /^(order|pay|check):(.+)$/.exec(data);
  if (orderAction) {
    const input = { orderCode: orderAction[2] ?? "", user: callback.from };
    const view = orderAction[1] === "order"
      ? await dependencies.getOrder(input)
      : orderAction[1] === "pay"
        ? await dependencies.retryPayment(input)
        : await dependencies.checkPayment(input);
    await displayCommerceView(callback, view, dependencies);
    return;
  }

  logTelegramError("unknown_callback", update, new Error("Unsupported callback data"));
}

function isKnownCallback(data: string) {
  return data === "noop"
    || data === "products"
    || data === "orders"
    || data === "support"
    || data === "menu"
    || /^(product|buy|confirm|order|pay|check):/.test(data);
}

export async function handleTelegramUpdate(
  update: TelegramUpdate,
  overrides: Partial<TelegramRouterDependencies> = {},
) {
  const dependencies = { ...defaultDependencies, ...overrides };
  const callback = update.callback_query;
  const data = callback?.data ?? "";

  if (callback) {
    const privateChatRequired = callback.message?.chat.type
      && callback.message.chat.type !== "private";
    try {
      await dependencies.answerCallback(
        callback.id,
        privateChatRequired
          ? "Vui lòng thao tác trong chat riêng với bot."
          : isKnownCallback(data) ? undefined : "Thao tác không còn khả dụng.",
      );
    } catch (error) {
      logTelegramError("callback_acknowledgement", update, error);
    }
    if (data === "noop") return;
  }

  const chat = callback?.message?.chat ?? update.message?.chat;
  const telegramUser = callback?.from ?? update.message?.from;
  if (chat?.type && chat.type !== "private") {
    return;
  }

  if (chat?.type === "private" && telegramUser) {
    try {
      await dependencies.registerUser({ user: telegramUser, chatId: chat.id });
    } catch (error) {
      logTelegramError("user_registration", update, error);
    }
  }

  if (callback) {
    try {
      await handleCallback(update, callback, dependencies);
    } catch (error) {
      logTelegramError("callback", update, error);
      if (callback.message) {
        try {
          await updateCallbackMessage(callback, "Không thể xử lý lúc này. Vui lòng thử lại.", {
            replyMarkup: mainMenuKeyboard(dependencies.appUrl),
          }, dependencies);
        } catch (displayError) {
          logTelegramError("callback_error_display", update, displayError);
          await dependencies.sendMessage(
            callback.message.chat.id,
            "Không thể xử lý lúc này. Vui lòng thử lại.",
            { replyMarkup: mainMenuKeyboard(dependencies.appUrl) },
          ).catch((sendError) => logTelegramError("callback_error_send", update, sendError));
        }
      }
    }
    return;
  }

  try {
    const message = update.message;
    if (!message?.text) return;
    const text = message.text.trim();
    const command = text.split(/\s+/, 1)[0]?.split("@", 1)[0]?.toLowerCase();

    if (command === "/start" || command === "/menu") {
      void dependencies.setMessageReaction?.(message.chat.id, message.message_id, "⚡", { isBig: true })?.catch(() => {});

      const banner = getAnimationMedia(dependencies);
      if (banner && dependencies.sendAnimation && process.env.TELEGRAM_BOT_TOKEN?.trim()) {
        try {
          await dependencies.sendAnimation(message.chat.id, banner, startMessage(), {
            replyMarkup: mainMenuKeyboard(dependencies.appUrl),
            parseMode: "HTML",
          });
          return;
        } catch (animError) {
          logTelegramError("start_banner_animation", update, animError);
        }
      }

      await dependencies.sendMessage(message.chat.id, startMessage(), {
        replyMarkup: persistentMenuKeyboard(),
        parseMode: "HTML",
      });
      await dependencies.sendMessage(message.chat.id, quickMenuMessage(), {
        replyMarkup: mainMenuKeyboard(dependencies.appUrl),
        parseMode: "HTML",
      });
      return;
    }

    if (
      command === "/products"
      || text === "🛍 Xem sản phẩm"
      || text === "🛍 Sản phẩm"
      || text === "⚡ Xem sản phẩm"
      || text === "✨ Xem sản phẩm"
      || text.toLowerCase() === "xem sản phẩm"
      || text.toLowerCase() === "sản phẩm"
    ) {
      void dependencies.setMessageReaction?.(message.chat.id, message.message_id, "🔥", { isBig: true })?.catch(() => {});
      const products = await dependencies.getActiveProducts();
      const banner = getAnimationMedia(dependencies);
      if (banner && dependencies.sendAnimation && process.env.TELEGRAM_BOT_TOKEN?.trim()) {
        try {
          await dependencies.sendAnimation(message.chat.id, banner, productListMessage(products.length), {
            replyMarkup: productListKeyboard(products),
            parseMode: "HTML",
          });
          return;
        } catch (animError) {
          logTelegramError("products_banner_animation", update, animError);
        }
      }
      await dependencies.sendMessage(message.chat.id, productListMessage(products.length), {
        replyMarkup: productListKeyboard(products),
        parseMode: "HTML",
      });
      return;
    }

    if (command === "/support" || text === "💬 Hỗ trợ" || text.toLowerCase().includes("hỗ trợ")) {
      void dependencies.setMessageReaction?.(message.chat.id, message.message_id, "🤝", { isBig: true })?.catch(() => {});
      await dependencies.sendMessage(message.chat.id, supportMessage(), {
        replyMarkup: supportKeyboard(),
        parseMode: "HTML",
      });
      return;
    }

    if (
      command === "/orders"
      || text === "📦 Đơn của tui"
      || text === "📦 Đơn của tôi"
      || text === "📋 Đơn của tui"
      || text.toLowerCase().includes("đơn của")
    ) {
      void dependencies.setMessageReaction?.(message.chat.id, message.message_id, "📋", { isBig: true })?.catch(() => {});
      const view = await dependencies.listOrders(message.from ?? { id: 0 });
      await dependencies.sendMessage(message.chat.id, view.text, {
        replyMarkup: view.replyMarkup,
        parseMode: view.parseMode,
      });
      return;
    }

    if (command === "/wallet" || text === "👛 Ví" || text.toLowerCase() === "ví") {
      await dependencies.sendMessage(message.chat.id, quickMenuMessage(), {
        replyMarkup: persistentMenuKeyboard(),
        parseMode: "HTML",
      });
      return;
    }
  } catch (error) {
    logTelegramError("message", update, error);
  }
}
