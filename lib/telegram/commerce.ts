import "server-only";
import { createOrder, getActiveProductsForTelegram, getProductBySlugForTelegram } from "@/lib/db";
import {
  claimTelegramCheckout,
  completeTelegramCheckout,
  createOrReuseTelegramCheckout,
  failTelegramCheckout,
  getTelegramOrderForUser,
  getTelegramOrdersForUser,
  recoverTelegramCheckoutOrder,
  telegramCheckoutMarker,
  type TelegramOrderView,
} from "@/lib/db/telegram";
import {
  createPayOSPaymentForOrder,
  reconcilePayOSPaymentForOrder,
} from "@/lib/payments/payos-service";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { validateCreateOrderInput } from "@/lib/validations/order";
import { getTelegramDeliveryForUser } from "./delivery";
import type { InlineKeyboardMarkup, TelegramUser } from "./types";
import {
  backToProductsKeyboard,
  deliveredOrderKeyboard,
  mainMenuKeyboard,
  orderActionsKeyboard,
  ordersKeyboard,
  purchaseConfirmationKeyboard,
} from "./keyboards";
import {
  checkoutExpiredMessage,
  checkoutProcessingMessage,
  deliveredOrderMessage,
  formatTelegramVnd,
  orderDetailMessage,
  ordersMessage,
  paymentLinkFailureMessage,
  productUnavailableMessage,
  purchaseConfirmationMessage,
} from "./messages";
import { isTelegramProductPurchasable, resolveTelegramProduct } from "./products";
import { renderTelegramPaymentQr } from "./payment-qr";
import { escapeTelegramHtml } from "./formatting";

export type TelegramCommerceView = {
  text: string;
  replyMarkup: InlineKeyboardMarkup;
  photo?: Buffer;
  fallbackReplyMarkup?: InlineKeyboardMarkup;
  parseMode?: "HTML";
};

export type TelegramCommerceDependencies = {
  getActiveProducts: typeof getActiveProductsForTelegram;
  getProductBySlug: typeof getProductBySlugForTelegram;
  createOrder: typeof createOrder;
  createPayment: typeof createPayOSPaymentForOrder;
  reconcilePayment: typeof reconcilePayOSPaymentForOrder;
  createCheckout: typeof createOrReuseTelegramCheckout;
  claimCheckout: typeof claimTelegramCheckout;
  completeCheckout: typeof completeTelegramCheckout;
  failCheckout: typeof failTelegramCheckout;
  recoverCheckoutOrder: typeof recoverTelegramCheckoutOrder;
  getOrderForUser: typeof getTelegramOrderForUser;
  getOrdersForUser: typeof getTelegramOrdersForUser;
  getDeliveryForUser: typeof getTelegramDeliveryForUser;
  consumeRateLimit: typeof consumeRateLimit;
  appUrl?: string;
};

const defaultDependencies: TelegramCommerceDependencies = {
  getActiveProducts: getActiveProductsForTelegram,
  getProductBySlug: getProductBySlugForTelegram,
  createOrder,
  createPayment: createPayOSPaymentForOrder,
  reconcilePayment: reconcilePayOSPaymentForOrder,
  createCheckout: createOrReuseTelegramCheckout,
  claimCheckout: claimTelegramCheckout,
  completeCheckout: completeTelegramCheckout,
  failCheckout: failTelegramCheckout,
  recoverCheckoutOrder: recoverTelegramCheckoutOrder,
  getOrderForUser: getTelegramOrderForUser,
  getOrdersForUser: getTelegramOrdersForUser,
  getDeliveryForUser: getTelegramDeliveryForUser,
  consumeRateLimit,
  appUrl: process.env.NEXT_PUBLIC_APP_URL,
};

function dependencies(overrides: Partial<TelegramCommerceDependencies>) {
  return { ...defaultDependencies, ...overrides };
}

function customerName(user: TelegramUser) {
  const name = [user.first_name, user.last_name]
    .filter((value): value is string => Boolean(value?.trim()))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  return name.length >= 2 ? name : "Khách Telegram";
}

function awaitingPayment(order: TelegramOrderView) {
  return order.status === "CHO_THANH_TOAN" && order.payment_status !== "PAID";
}

function orderView(order: TelegramOrderView, paymentChecked = false): TelegramCommerceView {
  return {
    text: orderDetailMessage(order, paymentChecked),
    parseMode: "HTML",
    replyMarkup: orderActionsKeyboard({
      orderCode: order.order_code,
      paymentUrl: order.payos_checkout_url,
      awaitingPayment: awaitingPayment(order),
    }),
  };
}

function paymentInstructionMessage(order: TelegramOrderView) {
  return [
    "💳 <b>QUÉT QR ĐỂ THANH TOÁN</b>",
    "",
    `<b>Mã đơn:</b> <code>${escapeTelegramHtml(order.order_code)}</code>`,
    `<b>Sản phẩm:</b> ${escapeTelegramHtml(order.product_name)}`,
    `<b>Số tiền:</b> <b>${formatTelegramVnd(order.sell_price)}</b>`,
    order.payos_bank_code ? `<b>Ngân hàng:</b> <code>${escapeTelegramHtml(order.payos_bank_code)}</code>` : null,
    order.payos_account_number ? `<b>Số tài khoản:</b> <code>${escapeTelegramHtml(order.payos_account_number)}</code>` : null,
    order.payos_account_name ? `<b>Chủ tài khoản:</b> ${escapeTelegramHtml(order.payos_account_name)}` : null,
    `<b>Nội dung:</b> <code>${escapeTelegramHtml(order.payos_description ?? order.order_code)}</code>`,
    "",
    "⏱ Mã QR có hiệu lực trong <b>3 phút</b>.",
    "Vui lòng chuyển đúng <b>số tiền</b> và <b>nội dung</b>. Bot sẽ tự động xác nhận giao dịch.",
  ].filter((line): line is string => line !== null).join("\n");
}

async function allowAction(
  deps: TelegramCommerceDependencies,
  scope: string,
  telegramUserId: number,
  limit: number,
  windowSeconds: number,
) {
  const decision = await deps.consumeRateLimit({
    scope,
    subject: `telegram:${telegramUserId}`,
    limit,
    windowSeconds,
  });
  return decision.allowed;
}

async function loadOwnedOrder(
  orderCode: string,
  telegramUserId: number,
  deps: TelegramCommerceDependencies,
) {
  if (!/^[A-Z0-9_-]{6,40}$/i.test(orderCode)) return null;
  return deps.getOrderForUser(orderCode, telegramUserId);
}

async function ensurePaymentView(
  order: TelegramOrderView,
  telegramUserId: number,
  deps: TelegramCommerceDependencies,
): Promise<TelegramCommerceView> {
  if (!awaitingPayment(order)) return orderView(order);
  let paymentInfo: Awaited<ReturnType<typeof createPayOSPaymentForOrder>> | null = null;
  try {
    paymentInfo = await deps.createPayment(order.order_code);
  } catch {
    const current = await deps.getOrderForUser(order.order_code, telegramUserId) ?? order;
    if (current.payos_qr_code || current.payos_checkout_url) {
      const photo = await renderTelegramPaymentQr(current.payos_qr_code).catch(() => null);
      if (photo) return {
        text: paymentInstructionMessage(current), photo, parseMode: "HTML",
        replyMarkup: orderActionsKeyboard({ orderCode: current.order_code, paymentUrl: current.payos_checkout_url, awaitingPayment: true }),
        fallbackReplyMarkup: orderActionsKeyboard({ orderCode: current.order_code, paymentUrl: current.payos_checkout_url, awaitingPayment: true, showPaymentFallback: true }),
      };
      return { ...orderView(current), replyMarkup: orderActionsKeyboard({ orderCode: current.order_code, paymentUrl: current.payos_checkout_url, awaitingPayment: true, showPaymentFallback: true }) };
    }
    return {
      text: paymentLinkFailureMessage(current),
      parseMode: "HTML",
      replyMarkup: orderActionsKeyboard({
        orderCode: current.order_code,
        paymentUrl: current.payos_checkout_url,
        awaitingPayment: awaitingPayment(current),
      }),
    };
  }
  const current = await deps.getOrderForUser(order.order_code, telegramUserId) ?? order;
  const photo = await renderTelegramPaymentQr(paymentInfo.qrCode ?? current.payos_qr_code).catch(() => null);
  if (!photo) {
    return {
      ...orderView(current),
      replyMarkup: orderActionsKeyboard({ orderCode: current.order_code, paymentUrl: paymentInfo.checkoutUrl, awaitingPayment: true, showPaymentFallback: true }),
    };
  }
  return {
    text: paymentInstructionMessage(current), photo, parseMode: "HTML",
    replyMarkup: orderActionsKeyboard({ orderCode: current.order_code, paymentUrl: paymentInfo.checkoutUrl, awaitingPayment: true }),
    fallbackReplyMarkup: orderActionsKeyboard({ orderCode: current.order_code, paymentUrl: paymentInfo.checkoutUrl, awaitingPayment: true, showPaymentFallback: true }),
  };
}

export async function beginTelegramPurchase(input: {
  productIdentifier: string;
  user: TelegramUser;
  chatId: number;
}, overrides: Partial<TelegramCommerceDependencies> = {}): Promise<TelegramCommerceView> {
  const deps = dependencies(overrides);
  const product = await resolveTelegramProduct(input.productIdentifier, deps);
  if (!product || !isTelegramProductPurchasable(product)) {
    return { text: productUnavailableMessage(), replyMarkup: backToProductsKeyboard() };
  }
  if (!await allowAction(deps, "telegram-buy", input.user.id, 30, 300)) {
    return { text: "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.", replyMarkup: backToProductsKeyboard() };
  }

  const checkout = await deps.createCheckout({
    telegramUserId: input.user.id,
    chatId: input.chatId,
    telegramUsername: input.user.username,
    shopProductId: product.id,
  });
  return {
    text: purchaseConfirmationMessage(product),
    replyMarkup: purchaseConfirmationKeyboard(checkout.id),
    parseMode: "HTML",
  };
}

export async function confirmTelegramPurchase(input: {
  checkoutId: string;
  user: TelegramUser;
}, overrides: Partial<TelegramCommerceDependencies> = {}): Promise<TelegramCommerceView> {
  const deps = dependencies(overrides);
  if (!/^[a-f\d]{8}-[a-f\d]{4}-[1-5][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(input.checkoutId)) {
    return { text: checkoutExpiredMessage(), replyMarkup: backToProductsKeyboard() };
  }
  if (!await allowAction(deps, "telegram-confirm-order", input.user.id, 8, 900)) {
    return { text: "Bạn đã tạo quá nhiều yêu cầu. Vui lòng thử lại sau.", replyMarkup: mainMenuKeyboard(deps.appUrl) };
  }

  const claim = await deps.claimCheckout(input.checkoutId, input.user.id);
  if (claim.state === "PROCESSING") {
    const recovered = await deps.recoverCheckoutOrder(input.checkoutId, input.user.id);
    if (recovered) {
      const recoveredOrder = await deps.getOrderForUser(recovered.order_code, input.user.id);
      if (recoveredOrder) return ensurePaymentView(recoveredOrder, input.user.id, deps);
    }
    return {
      text: checkoutProcessingMessage(),
      replyMarkup: purchaseConfirmationKeyboard(input.checkoutId),
    };
  }
  if (claim.state === "EXISTING" && claim.checkout.order_code) {
    const existing = await deps.getOrderForUser(claim.checkout.order_code, input.user.id);
    if (existing) return ensurePaymentView(existing, input.user.id, deps);
  }
  if (claim.state !== "CLAIMED") {
    return { text: checkoutExpiredMessage(), replyMarkup: backToProductsKeyboard() };
  }

  const products = await deps.getActiveProducts();
  const productMatch = products.find((product) => product.id === claim.checkout.shop_product_id);
  const product = productMatch
    ? await deps.getProductBySlug(productMatch.slug)
    : null;
  if (!product || !isTelegramProductPurchasable(product)) {
    await deps.failCheckout(input.checkoutId, input.user.id);
    return { text: productUnavailableMessage(), replyMarkup: backToProductsKeyboard() };
  }

  const validation = validateCreateOrderInput({
    product_slug: product.slug,
    customer_name: customerName(input.user),
    customer_contact: `telegram:${input.user.id}`,
    customer_note: telegramCheckoutMarker(input.checkoutId),
    voucher_code: null,
  });
  if (!validation.ok) {
    await deps.failCheckout(input.checkoutId, input.user.id);
    return { text: "Không thể chuẩn bị dữ liệu đơn hàng. Vui lòng thử lại.", replyMarkup: backToProductsKeyboard() };
  }

  let created: Awaited<ReturnType<typeof createOrder>>;
  try {
    created = await deps.createOrder(validation.data, null, null, { salesChannel: "TELEGRAM" });
  } catch {
    const recovered = await deps.recoverCheckoutOrder(input.checkoutId, input.user.id);
    if (recovered) {
      const recoveredOrder = await deps.getOrderForUser(recovered.order_code, input.user.id);
      if (recoveredOrder) return ensurePaymentView(recoveredOrder, input.user.id, deps);
    }
    await deps.failCheckout(input.checkoutId, input.user.id);
    return { text: "Không thể tạo đơn hàng lúc này. Vui lòng chọn lại sản phẩm.", replyMarkup: backToProductsKeyboard() };
  }

  try {
    await deps.completeCheckout({
      checkoutId: input.checkoutId,
      telegramUserId: input.user.id,
      orderId: created.order.id,
      orderCode: created.order.order_code,
    });
  } catch {
    const recovered = await deps.recoverCheckoutOrder(input.checkoutId, input.user.id);
    if (!recovered) throw new Error("Telegram order ownership link could not be persisted");
  }
  const order = await deps.getOrderForUser(created.order.order_code, input.user.id);
  if (!order) throw new Error("Telegram order link could not be read after creation");
  return ensurePaymentView(order, input.user.id, deps);
}

export async function getTelegramOrdersView(
  user: TelegramUser,
  overrides: Partial<TelegramCommerceDependencies> = {},
): Promise<TelegramCommerceView> {
  const deps = dependencies(overrides);
  const orders = await deps.getOrdersForUser(user.id, 10);
  return { text: ordersMessage(orders), replyMarkup: ordersKeyboard(orders), parseMode: "HTML" };
}

export async function getTelegramOrderView(input: {
  orderCode: string;
  user: TelegramUser;
}, overrides: Partial<TelegramCommerceDependencies> = {}): Promise<TelegramCommerceView> {
  const deps = dependencies(overrides);
  const order = await loadOwnedOrder(input.orderCode, input.user.id, deps);
  if (!order) {
    return { text: "Không tìm thấy đơn hàng hoặc bạn không có quyền xem đơn này.", replyMarkup: mainMenuKeyboard(deps.appUrl) };
  }
  if (order.status === "DA_GIAO_HANG") {
    const delivery = await deps.getDeliveryForUser({
      orderCode: order.order_code,
      telegramUserId: input.user.id,
    });
    if (delivery.state === "DELIVERED") {
      return {
        text: deliveredOrderMessage({
          orderCode: order.order_code,
          productName: order.product_name,
          deliveryText: delivery.text,
        }),
        replyMarkup: deliveredOrderKeyboard(),
        parseMode: "HTML",
      };
    }
  }
  return awaitingPayment(order) ? ensurePaymentView(order, input.user.id, deps) : orderView(order);
}

export async function retryTelegramPayment(input: {
  orderCode: string;
  user: TelegramUser;
}, overrides: Partial<TelegramCommerceDependencies> = {}): Promise<TelegramCommerceView> {
  const deps = dependencies(overrides);
  const order = await loadOwnedOrder(input.orderCode, input.user.id, deps);
  if (!order) {
    return { text: "Không tìm thấy đơn hàng hoặc bạn không có quyền xem đơn này.", replyMarkup: mainMenuKeyboard(deps.appUrl) };
  }
  return ensurePaymentView(order, input.user.id, deps);
}

export async function checkTelegramPayment(input: {
  orderCode: string;
  user: TelegramUser;
}, overrides: Partial<TelegramCommerceDependencies> = {}): Promise<TelegramCommerceView> {
  const deps = dependencies(overrides);
  const order = await loadOwnedOrder(input.orderCode, input.user.id, deps);
  if (!order) {
    return { text: "Không tìm thấy đơn hàng hoặc bạn không có quyền xem đơn này.", replyMarkup: mainMenuKeyboard(deps.appUrl) };
  }
  if (!await allowAction(deps, "telegram-payment-check", input.user.id, 20, 300)) {
    return { text: "Bạn kiểm tra quá nhanh. Vui lòng chờ một chút.", replyMarkup: orderActionsKeyboard({
      orderCode: order.order_code,
      paymentUrl: order.payos_checkout_url,
      awaitingPayment: awaitingPayment(order),
    }) };
  }
  if (awaitingPayment(order)) {
    try {
      await deps.reconcilePayment(order.order_code);
    } catch {
      return {
        text: `Chưa thể kiểm tra PayOS lúc này. Đơn ${order.order_code} vẫn được giữ nguyên, vui lòng thử lại sau.`,
        replyMarkup: orderActionsKeyboard({
          orderCode: order.order_code,
          paymentUrl: order.payos_checkout_url,
          awaitingPayment: true,
        }),
      };
    }
  }
  const current = await deps.getOrderForUser(order.order_code, input.user.id) ?? order;
  return orderView(current, true);
}
