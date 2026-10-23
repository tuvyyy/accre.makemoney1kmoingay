import "server-only";

import {
  getActiveProductsForTelegram,
  getProductBySlugForTelegram,
  getProductByIdForTelegram,
} from "@/lib/db";
import { upsertTelegramUser } from "@/lib/db/telegram-notifications";
import {
  answerCallbackQuery,
  editTelegramMessageCaption,
  editTelegramMessageReplyMarkup,
  editTelegramMessageText,
  isTelegramMessageNotModifiedError,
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
  submitTelegramCheckoutEmail,
  cancelTelegramEmailCheckout,
  selectTelegramPurchaseQuantity,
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
import { telegramCardPhoto } from "./card-banner";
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

type TelegramRouterDependencies = {
  registrationReady?: Promise<unknown>;
  getActiveProducts: typeof getActiveProductsForTelegram;
  getProductBySlug: typeof getProductBySlugForTelegram;
  getProductById: typeof getProductByIdForTelegram;
  sendMessage: typeof sendTelegramMessage;
  sendPhoto: typeof sendTelegramPhoto;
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
  submitEmail: typeof submitTelegramCheckoutEmail;
  cancelEmail: typeof cancelTelegramEmailCheckout;
  selectQuantity: typeof selectTelegramPurchaseQuantity;
};

const defaultDependencies: TelegramRouterDependencies = {
  getActiveProducts: getActiveProductsForTelegram,
  getProductBySlug: getProductBySlugForTelegram,
  getProductById: getProductByIdForTelegram,
  sendMessage: sendTelegramMessage,
  sendPhoto: sendTelegramPhoto,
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
  submitEmail: submitTelegramCheckoutEmail,
  cancelEmail: cancelTelegramEmailCheckout,
  selectQuantity: selectTelegramPurchaseQuantity,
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

  await dependencies.registrationReady;
  if (!view.photo) {
    await updateCallbackMessage(callback, view.text, {
      replyMarkup: view.replyMarkup,
      parseMode: view.parseMode,
    }, dependencies);
    await displayAdditionalMessages(message.chat.id, view, dependencies);
    return;
  }

  const hasCardBanner = message.photo?.some((photo) => photo.width && photo.height && photo.width / photo.height > 5);
  if (view.photoKind === "CARD" && hasCardBanner) {
    await updateCallbackMessage(callback, view.text, {
      replyMarkup: view.replyMarkup,
      parseMode: view.parseMode,
    }, dependencies);
    await displayAdditionalMessages(message.chat.id, view, dependencies);
    return;
  }

  const transition = view.photoKind === "CARD"
    ? hideCallbackActions(callback, dependencies)
    : updateCallbackMessage(callback, "Đã tạo đơn. Mã QR thanh toán ở tin nhắn bên dưới.", { replyMarkup: { inline_keyboard: [] } }, dependencies).catch(() => {});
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
  } finally {
    await transition;
  }
  await displayAdditionalMessages(message.chat.id, view, dependencies);
}

async function displayAdditionalMessages(chatId: number, view: TelegramCommerceView, dependencies: TelegramRouterDependencies) {
  for (const text of view.additionalMessages ?? []) {
    const photo = telegramCardPhoto(text);
    const options = { replyMarkup: view.replyMarkup, parseMode: view.parseMode };
    if (photo) {
      try { await dependencies.sendPhoto(chatId, photo, text, options); continue; } catch { /* text fallback below */ }
    }
    await dependencies.sendMessage(chatId, text, options);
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
          ? "✨"
          : "✨";
    void dependencies.setMessageReaction?.(callback.message.chat.id, callback.message.message_id, reaction, { isBig: true })?.catch(() => {});
  } catch {
    // Non-blocking animation
  }

  if (data.startsWith("confirm:")) {
    const [, checkoutId, rawQuantity] = data.split(":");
    const busy = setBusyState(callback, dependencies).catch(() => {});
    const view = await dependencies.confirmPurchase({ checkoutId: checkoutId ?? "", user: callback.from, ...(rawQuantity !== undefined ? { quantity: Number(rawQuantity) } : {}) });
    await displayCommerceView(callback, view, dependencies);
    await busy;
    if (!view.photo) await dependencies.editReplyMarkup(callback.message.chat.id, callback.message.message_id, view.replyMarkup).catch(() => {});
    return;
  }
  if (data === "products" || data.startsWith("product:") || /^(buy|pay|check):/.test(data)) {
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

  if (/^qty(?:-ok)?:/.test(data)) {
    const [action, checkoutId, quantity] = data.split(":");
    const view = await dependencies.selectQuantity({
      checkoutId: checkoutId ?? "", quantity: Number(quantity), confirm: action === "qty-ok", user: callback.from,
    });
    await displayCommerceView(callback, view, dependencies);
    return;
  }

  if (data.startsWith("cancel-email:")) {
    const view = await dependencies.cancelEmail({
      checkoutId: data.slice("cancel-email:".length), user: callback.from,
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
    || /^(product|buy|confirm|order|pay|check|cancel-email|qty|qty-ok):/.test(data);
}

async function routeTelegramUpdate(
  update: TelegramUpdate,
  overrides: Partial<TelegramRouterDependencies> = {},
) {
  const dependencies = { ...defaultDependencies, ...overrides };
  const callback = update.callback_query;
  const data = callback?.data ?? "";

  if (data === "noop") return;

  const chat = callback?.message?.chat ?? update.message?.chat;
  if (chat?.type && chat.type !== "private") {
    return;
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
      void dependencies.setMessageReaction?.(message.chat.id, message.message_id, "👋", { isBig: true })?.catch(() => {});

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
      || text === "🛍️ Sản phẩm"
      || text === "🛍 Xem sản phẩm"
      || text === "🛍 Sản phẩm"
      || text === "⚡ Xem sản phẩm"
      || text === "✨ Xem sản phẩm"
      || text.toLowerCase() === "xem sản phẩm"
      || text.toLowerCase() === "sản phẩm"
    ) {
      void dependencies.setMessageReaction?.(message.chat.id, message.message_id, "🛍", { isBig: true })?.catch(() => {});
      const products = await dependencies.getActiveProducts();
      await dependencies.sendMessage(message.chat.id, productListMessage(products.length), {
        replyMarkup: productListKeyboard(products),
        parseMode: "HTML",
      });
      return;
    }

    if (command === "/support" || text === "🤝 Hỗ trợ khách hàng" || text === "💬 Hỗ trợ" || text.toLowerCase().includes("hỗ trợ")) {
      void dependencies.setMessageReaction?.(message.chat.id, message.message_id, "🤝", { isBig: true })?.catch(() => {});
      await dependencies.sendMessage(message.chat.id, supportMessage(), {
        replyMarkup: supportKeyboard(),
        parseMode: "HTML",
      });
      return;
    }

    if (
      command === "/orders"
      || text === "Đơn hàng"
      || text === "🧾 Đơn hàng"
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
    if (message.from && message.chat.type === "private" && !text.startsWith("/")) {
      const view = await dependencies.submitEmail({ text, user: message.from, chatId: message.chat.id });
      if (view) await dependencies.sendMessage(message.chat.id, view.text, {
        replyMarkup: view.replyMarkup, parseMode: view.parseMode,
      });
    }
  } catch (error) {
    logTelegramError("message", update, error);
  }
}

export async function handleTelegramUpdate(update: TelegramUpdate, overrides: Partial<TelegramRouterDependencies> = {}) {
  const dependencies = { ...defaultDependencies, ...overrides };
  const callback = update.callback_query;
  const chat = callback?.message?.chat ?? update.message?.chat;
  const user = callback?.from ?? update.message?.from;
  // Acknowledgement, registration and checkout are independent. Keep them alive
  // for the full request without adding each network round trip to QR latency.
  const acknowledge = callback ? dependencies.answerCallback(callback.id,
    chat?.type && chat.type !== "private" ? "Vui lòng thao tác trong chat riêng với bot."
      : isKnownCallback(callback.data ?? "") ? undefined : "Thao tác không còn khả dụng.",
  ).catch((error) => logTelegramError("callback_acknowledgement", update, error)) : Promise.resolve();
  const register = chat?.type === "private" && user && callback?.data !== "noop"
    ? dependencies.registerUser({ user, chatId: chat.id }).catch((error) => logTelegramError("user_registration", update, error))
    : Promise.resolve();
  await Promise.all([acknowledge, register, routeTelegramUpdate(update, { ...dependencies, registrationReady: register })]);
}
