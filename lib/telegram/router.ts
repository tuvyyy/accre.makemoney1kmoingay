import "server-only";
import { getActiveProductsForTelegram, getProductBySlugForTelegram } from "@/lib/db";
import {
  getTelegramNotificationPreferences,
  isTelegramProductFollowed,
  setTelegramNotificationsEnabled,
  setTelegramProductFollow,
  upsertTelegramUser,
} from "@/lib/db/telegram-notifications";
import { answerCallbackQuery, editTelegramMessage, sendTelegramMessage, sendTelegramPhoto } from "./api";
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
  mainMenuKeyboard,
  notificationPreferencesKeyboard,
  productDetailKeyboard,
  productListKeyboard,
} from "./keyboards";
import {
  productDetailMessage,
  productListMessage,
  notificationPreferencesMessage,
  startMessage,
} from "./messages";
import { resolveTelegramProduct } from "./products";
import type { TelegramCallbackQuery, TelegramUpdate } from "./types";

type TelegramRouterDependencies = {
  getActiveProducts: typeof getActiveProductsForTelegram;
  getProductBySlug: typeof getProductBySlugForTelegram;
  sendMessage: typeof sendTelegramMessage;
  sendPhoto: typeof sendTelegramPhoto;
  editMessage: typeof editTelegramMessage;
  answerCallback: typeof answerCallbackQuery;
  beginPurchase: typeof beginTelegramPurchase;
  confirmPurchase: typeof confirmTelegramPurchase;
  listOrders: typeof getTelegramOrdersView;
  getOrder: typeof getTelegramOrderView;
  retryPayment: typeof retryTelegramPayment;
  checkPayment: typeof checkTelegramPayment;
  registerUser: typeof upsertTelegramUser;
  isProductFollowed: typeof isTelegramProductFollowed;
  setProductFollow: typeof setTelegramProductFollow;
  getPreferences: typeof getTelegramNotificationPreferences;
  setNotificationsEnabled: typeof setTelegramNotificationsEnabled;
  appUrl?: string;
};

const defaultDependencies: TelegramRouterDependencies = {
  getActiveProducts: getActiveProductsForTelegram,
  getProductBySlug: getProductBySlugForTelegram,
  sendMessage: sendTelegramMessage,
  sendPhoto: sendTelegramPhoto,
  editMessage: editTelegramMessage,
  answerCallback: answerCallbackQuery,
  beginPurchase: beginTelegramPurchase,
  confirmPurchase: confirmTelegramPurchase,
  listOrders: getTelegramOrdersView,
  getOrder: getTelegramOrderView,
  retryPayment: retryTelegramPayment,
  checkPayment: checkTelegramPayment,
  registerUser: upsertTelegramUser,
  isProductFollowed: isTelegramProductFollowed,
  setProductFollow: setTelegramProductFollow,
  getPreferences: getTelegramNotificationPreferences,
  setNotificationsEnabled: setTelegramNotificationsEnabled,
  appUrl: process.env.NEXT_PUBLIC_APP_URL,
};

function logTelegramError(context: string, update: TelegramUpdate, error: unknown) {
  console.error("Telegram bot handling failed", {
    context,
    updateId: update.update_id,
    error: error instanceof Error ? error.message : "Unknown Telegram handling error",
  });
}

async function editCallbackMessage(
  callback: TelegramCallbackQuery,
  text: string,
  replyMarkup: ReturnType<typeof mainMenuKeyboard>,
  dependencies: TelegramRouterDependencies,
) {
  if (!callback.message) return;
  await dependencies.editMessage(
    callback.message.chat.id,
    callback.message.message_id,
    text,
    { replyMarkup },
  );
}

async function displayCommerceView(
  callback: TelegramCallbackQuery,
  view: TelegramCommerceView,
  dependencies: TelegramRouterDependencies,
) {
  if (!callback.message) return;
  if (!view.photo) {
    await editCallbackMessage(callback, view.text, view.replyMarkup, dependencies);
    return;
  }

  await dependencies.editMessage(
    callback.message.chat.id,
    callback.message.message_id,
    "✅ Đã tạo đơn. Mã QR thanh toán ở tin nhắn bên dưới.",
    { replyMarkup: { inline_keyboard: [] } },
  );
  try {
    await dependencies.sendPhoto(callback.message.chat.id, view.photo, view.text, { replyMarkup: view.replyMarkup });
  } catch {
    await dependencies.editMessage(
      callback.message.chat.id,
      callback.message.message_id,
      view.text,
      { replyMarkup: view.fallbackReplyMarkup ?? view.replyMarkup },
    );
  }
}

async function handleCallback(
  update: TelegramUpdate,
  callback: TelegramCallbackQuery,
  dependencies: TelegramRouterDependencies,
) {
  const data = callback.data ?? "";
  if (!callback.message) return;

  if (data === "products") {
    const products = await dependencies.getActiveProducts();
    await dependencies.editMessage(
      callback.message.chat.id,
      callback.message.message_id,
      productListMessage(products.length),
      { replyMarkup: productListKeyboard(products) },
    );
    return;
  }

  if (data.startsWith("product:")) {
    const identifier = data.slice("product:".length);
    const product = identifier ? await resolveTelegramProduct(identifier, dependencies) : null;
    await editCallbackMessage(
      callback,
      product ? productDetailMessage(product) : "Sản phẩm này hiện không còn khả dụng.",
      product ? productDetailKeyboard(
        product,
        await dependencies.isProductFollowed(callback.from.id, product.id).catch(() => false),
      ) : backToProductsKeyboard(),
      dependencies,
    );
    return;
  }

  const followAction = /^(follow|unfollow):(.+)$/.exec(data);
  if (followAction) {
    const product = await resolveTelegramProduct(followAction[2] ?? "", dependencies);
    if (!product) {
      await editCallbackMessage(callback, "Sản phẩm này hiện không còn khả dụng.", backToProductsKeyboard(), dependencies);
      return;
    }
    const enabled = followAction[1] === "follow";
    await dependencies.setProductFollow({
      telegramUserId: callback.from.id,
      shopProductId: product.id,
      enabled,
    });
    await editCallbackMessage(
      callback,
      `${productDetailMessage(product)}\n\n${enabled ? "Đã bật theo dõi sản phẩm." : "Đã bỏ theo dõi sản phẩm."}`,
      productDetailKeyboard(product, enabled),
      dependencies,
    );
    return;
  }

  if (data === "notifications" || data === "notifications:on" || data === "notifications:off") {
    if (data !== "notifications") {
      await dependencies.setNotificationsEnabled(callback.from.id, data === "notifications:on");
    }
    const preferences = await dependencies.getPreferences(callback.from.id);
    await editCallbackMessage(
      callback,
      notificationPreferencesMessage(preferences),
      notificationPreferencesKeyboard(preferences.enabled),
      dependencies,
    );
    return;
  }

  if (data === "menu") {
    await editCallbackMessage(callback, startMessage(), mainMenuKeyboard(dependencies.appUrl), dependencies);
    return;
  }

  if (data === "orders") {
    const view = await dependencies.listOrders(callback.from);
    await displayCommerceView(callback, view, dependencies);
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

export async function handleTelegramUpdate(
  update: TelegramUpdate,
  overrides: Partial<TelegramRouterDependencies> = {},
) {
  const dependencies = { ...defaultDependencies, ...overrides };

  const chat = update.callback_query?.message?.chat ?? update.message?.chat;
  const telegramUser = update.callback_query?.from ?? update.message?.from;
  if (chat?.type && chat.type !== "private") {
    if (update.callback_query) {
      await dependencies.answerCallback(update.callback_query.id, "Vui lòng mở chat riêng với bot.").catch(() => null);
    }
    return;
  }
  if (chat?.type === "private" && telegramUser) {
    try {
      await dependencies.registerUser({ user: telegramUser, chatId: chat.id });
    } catch (error) {
      logTelegramError("user_registration", update, error);
    }
  }

  if (update.callback_query) {
    const callback = update.callback_query;
    const data = callback.data ?? "";
    try {
      await dependencies.answerCallback(
        callback.id,
        data === "products"
          || data === "orders"
          || data === "menu"
          || data === "notifications"
          || /^(product|buy|confirm|order|pay|check|follow|unfollow|notifications):/.test(data)
          ? undefined
          : "Thao tác không còn khả dụng.",
      );
    } catch (error) {
      logTelegramError("callback_acknowledgement", update, error);
    }

    try {
      await handleCallback(update, update.callback_query, dependencies);
    } catch (error) {
      logTelegramError("callback", update, error);
      if (callback.message) {
        try {
          await dependencies.editMessage(
            callback.message.chat.id,
            callback.message.message_id,
            "Không thể xử lý lúc này. Vui lòng thử lại.",
            { replyMarkup: mainMenuKeyboard(dependencies.appUrl) },
          );
        } catch (displayError) {
          logTelegramError("callback_error_display", update, displayError);
        }
      }
    }
    return;
  }

  try {
    const message = update.message;
    if (!message?.text || message.text.trim().split(/\s+/, 1)[0]?.split("@", 1)[0] !== "/start") return;

    await dependencies.sendMessage(message.chat.id, startMessage(), {
      replyMarkup: mainMenuKeyboard(dependencies.appUrl),
    });
  } catch (error) {
    logTelegramError("message", update, error);
  }
}
