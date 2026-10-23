import "server-only";
import { createOrder, getActiveProductsForTelegram, getProductBySlugForTelegram, getProductByIdForTelegram } from "@/lib/db";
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
  requestTelegramCheckoutEmail,
  getTelegramCheckoutAwaitingEmail,
  saveTelegramCheckoutEmail,
  cancelTelegramCheckoutEmail,
  getTelegramCheckout,
  setTelegramCheckoutQuantity,
} from "@/lib/db/telegram";
import {
  createPayOSPaymentForOrder,
} from "@/lib/payments/payos-service";
import { reconcileAndDispatchPayOSPayment as reconcilePayOSPaymentForOrder } from "@/lib/services/payment-reconciliation-service";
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
  quantitySelectionKeyboard,
} from "./keyboards";
import {
  checkoutExpiredMessage,
  checkoutEmailMessage,
  checkoutProcessingMessage,
  deliveredOrderMessage,
  formatTelegramVnd,
  orderDetailMessage,
  ordersMessage,
  paymentLinkFailureMessage,
  productUnavailableMessage,
  purchaseConfirmationMessage,
  quantitySelectionMessage,
} from "./messages";
import { isTelegramProductPurchasable, resolveTelegramProduct } from "./products";
import { renderTelegramPaymentQr } from "./payment-qr";
import { escapeTelegramHtml } from "./formatting";
import { TELEGRAM_MOODS } from "./icons";
import { maxProductQuantity, validOrderQuantity } from "@/lib/order-quantity";
import type { Product } from "@/types/products";
import { telegramCardPhoto } from "./card-banner";

export type TelegramCommerceView = {
  additionalMessages?: string[];
  text: string;
  replyMarkup: InlineKeyboardMarkup;
  photo?: Buffer;
  photoKind?: "CARD";
  fallbackReplyMarkup?: InlineKeyboardMarkup;
  parseMode?: "HTML";
};

export type TelegramCommerceDependencies = {
  getActiveProducts: typeof getActiveProductsForTelegram;
  getProductBySlug: typeof getProductBySlugForTelegram;
  getProductById: typeof getProductByIdForTelegram;
  getCheckout: typeof getTelegramCheckout;
  setCheckoutQuantity: typeof setTelegramCheckoutQuantity;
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
  requestCheckoutEmail: typeof requestTelegramCheckoutEmail;
  getCheckoutAwaitingEmail: typeof getTelegramCheckoutAwaitingEmail;
  saveCheckoutEmail: typeof saveTelegramCheckoutEmail;
  cancelCheckoutEmail: typeof cancelTelegramCheckoutEmail;
};

const defaultDependencies: TelegramCommerceDependencies = {
  getActiveProducts: getActiveProductsForTelegram,
  getProductBySlug: getProductBySlugForTelegram,
  getProductById: getProductByIdForTelegram,
  getCheckout: getTelegramCheckout,
  setCheckoutQuantity: setTelegramCheckoutQuantity,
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
  requestCheckoutEmail: requestTelegramCheckoutEmail,
  getCheckoutAwaitingEmail: getTelegramCheckoutAwaitingEmail,
  saveCheckoutEmail: saveTelegramCheckoutEmail,
  cancelCheckoutEmail: cancelTelegramCheckoutEmail,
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

function requiresCheckoutEmail(product: ProductLike) {
  return product.checkout_input_mode === "EMAIL"
    || (product.checkout_input_mode == null && product.name.toLocaleLowerCase("vi").includes("gemini"));
}

type ProductLike = { name: string; checkout_input_mode?: string | null };

function emailPrompt(checkoutId: string, productName?: string): TelegramCommerceView {
  return {
    text: checkoutEmailMessage(productName), parseMode: "HTML",
    replyMarkup: { inline_keyboard: [[{ text: "‹ Hủy nhập email", callback_data: `cancel-email:${checkoutId}` }]] },
  };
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
    TELEGRAM_MOODS.confirm,
    "",
    `<b>Mã đơn:</b> <code>${escapeTelegramHtml(order.order_code)}</code>`,
    `<b>Sản phẩm:</b> ${escapeTelegramHtml(order.product_name)}`,
    `<b>Số lượng:</b> ${order.quantity ?? 1}`,
    `<b>Số tiền:</b> <b>${formatTelegramVnd(order.sell_price)}</b>`,
    order.payos_bank_code ? `<b>Ngân hàng:</b> <code>${escapeTelegramHtml(order.payos_bank_code)}</code>` : null,
    order.payos_account_number ? `<b>Số tài khoản:</b> <code>${escapeTelegramHtml(order.payos_account_number)}</code>` : null,
    `<b>Nội dung:</b> <code>${escapeTelegramHtml(order.payos_description ?? order.order_code)}</code>`,
    "",
    "⏱ Mã QR có hiệu lực trong <b>3 phút</b>.",
    "Chuyển đúng <b>số tiền</b> và <b>nội dung</b> nhé.",
    "♡ Bot sẽ tự xác nhận và gửi hàng tại đây.",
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
        showPaymentFallback: true,
      }),
    };
  }
  const current: TelegramOrderView = {
    ...order,
    payos_checkout_url: paymentInfo.checkoutUrl,
    payos_qr_code: paymentInfo.qrCode ?? order.payos_qr_code,
    payos_bank_code: paymentInfo.bankCode ?? order.payos_bank_code,
    payos_account_number: paymentInfo.accountNumber ?? order.payos_account_number,
    payos_account_name: paymentInfo.accountName ?? order.payos_account_name,
    payos_description: paymentInfo.description ?? order.payos_description,
  };
  const photo = await renderTelegramPaymentQr(current.payos_qr_code).catch(() => null);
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
  if (checkout.status === "PROCESSING") return { text: checkoutProcessingMessage(), replyMarkup: purchaseConfirmationKeyboard(checkout.id, checkout.quantity ?? 1) };
  const visibleQuantity = Math.max(1, Math.min(checkout.quantity ?? 1, maxProductQuantity(product)));
  if (visibleQuantity !== (checkout.quantity ?? 1)) await deps.setCheckoutQuantity({
    checkoutId: checkout.id, telegramUserId: input.user.id, quantity: visibleQuantity, confirmed: false,
  });
  return quantityView(product, checkout.id, checkout.quantity ?? 1);
}

function quantityView(product: Product, checkoutId: string, requested: number): TelegramCommerceView {
  const maximum = maxProductQuantity(product);
  if (maximum < 1) return { text: productUnavailableMessage(), replyMarkup: backToProductsKeyboard() };
  const quantity = Math.max(1, Math.min(requested, maximum));
  const text = quantitySelectionMessage(product, quantity, maximum);
  return {
    text, parseMode: "HTML", photo: telegramCardPhoto(text), photoKind: "CARD",
    replyMarkup: quantitySelectionKeyboard(checkoutId, quantity, maximum),
  };
}

export async function selectTelegramPurchaseQuantity(input: {
  checkoutId: string; quantity: number; confirm: boolean; user: TelegramUser;
}, overrides: Partial<TelegramCommerceDependencies> = {}): Promise<TelegramCommerceView> {
  const deps = dependencies(overrides);
  if (!/^[0-9a-f-]{36}$/i.test(input.checkoutId) || !validOrderQuantity(input.quantity)) {
    return { text: checkoutExpiredMessage(), replyMarkup: backToProductsKeyboard() };
  }
  const checkout = await deps.getCheckout(input.checkoutId, input.user.id);
  if (!checkout) return { text: checkoutExpiredMessage(), replyMarkup: backToProductsKeyboard() };
  if (checkout.awaiting_email) return emailPrompt(checkout.id);
  const product = await deps.getProductById(checkout.shop_product_id);
  if (!product || !isTelegramProductPurchasable(product)) return { text: productUnavailableMessage(), replyMarkup: backToProductsKeyboard() };
  if (input.quantity > maxProductQuantity(product)) return {
    ...quantityView(product, checkout.id, checkout.quantity ?? 1),
    text: `Kho hiện tại không đủ số lượng đã chọn. Bạn chọn lại nhé.\n\n${quantitySelectionMessage(product, Math.min(checkout.quantity ?? 1, maxProductQuantity(product)), maxProductQuantity(product))}`,
  };
  const saved = await deps.setCheckoutQuantity({
    checkoutId: checkout.id, telegramUserId: input.user.id, quantity: input.quantity, confirmed: input.confirm,
  });
  if (!saved) return { text: checkoutExpiredMessage(), replyMarkup: backToProductsKeyboard() };
  if (!input.confirm) return quantityView(product, checkout.id, input.quantity);
  if (requiresCheckoutEmail(product) && !checkout.recipient_email) {
    if (!await deps.requestCheckoutEmail(checkout.id, input.user.id)) {
      return { text: checkoutExpiredMessage(), replyMarkup: backToProductsKeyboard() };
    }
    return emailPrompt(checkout.id, product.name);
  }
  return {
    text: purchaseConfirmationMessage(product, checkout.recipient_email, saved.quantity ?? 1),
    replyMarkup: purchaseConfirmationKeyboard(checkout.id, saved.quantity ?? 1),
    parseMode: "HTML",
  };
}

export async function confirmTelegramPurchase(input: {
  checkoutId: string;
  user: TelegramUser;
  quantity?: number;
}, overrides: Partial<TelegramCommerceDependencies> = {}): Promise<TelegramCommerceView> {
  const deps = dependencies(overrides);
  if (!/^[a-f\d]{8}-[a-f\d]{4}-[1-5][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(input.checkoutId)) {
    return { text: checkoutExpiredMessage(), replyMarkup: backToProductsKeyboard() };
  }
  if (!validOrderQuantity(input.quantity ?? 1)) return { text: checkoutExpiredMessage(), replyMarkup: backToProductsKeyboard() };
  if (!await allowAction(deps, "telegram-confirm-order", input.user.id, 8, 900)) {
    return { text: "Bạn đã tạo quá nhiều yêu cầu. Vui lòng thử lại sau.", replyMarkup: mainMenuKeyboard(deps.appUrl) };
  }

  const startedAt = performance.now();
  const claim = await deps.claimCheckout(input.checkoutId, input.user.id, input.quantity ?? 1);
  if (claim.state === "QUANTITY_REQUIRED") {
    const product = await deps.getProductById(claim.checkout.shop_product_id);
    return product ? quantityView(product, input.checkoutId, claim.checkout.quantity ?? 1)
      : { text: productUnavailableMessage(), replyMarkup: backToProductsKeyboard() };
  }
  if (claim.state === "EMAIL_REQUIRED") return emailPrompt(input.checkoutId);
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

  const product = await deps.getProductById(claim.checkout.shop_product_id);
  if (!product || !isTelegramProductPurchasable(product)) {
    await deps.failCheckout(input.checkoutId, input.user.id);
    return { text: productUnavailableMessage(), replyMarkup: backToProductsKeyboard() };
  }
  const quantity = claim.checkout.quantity ?? 1;
  if (!validOrderQuantity(quantity) || quantity > maxProductQuantity(product)) {
    await deps.failCheckout(input.checkoutId, input.user.id);
    return { text: "Kho không đủ số lượng đã chọn. Bạn chọn lại sản phẩm nhé.", replyMarkup: backToProductsKeyboard() };
  }

  if (requiresCheckoutEmail(product) && !claim.checkout.recipient_email) {
    if (!await deps.requestCheckoutEmail(input.checkoutId, input.user.id)) {
      return { text: checkoutExpiredMessage(), replyMarkup: backToProductsKeyboard() };
    }
    return emailPrompt(input.checkoutId, product.name);
  }

  const validation = validateCreateOrderInput({
    product_slug: product.slug,
    customer_name: customerName(input.user),
    customer_contact: requiresCheckoutEmail(product) ? claim.checkout.recipient_email : `telegram:${input.user.id}`,
    customer_note: telegramCheckoutMarker(input.checkoutId),
    voucher_code: null,
    quantity,
  });
  if (!validation.ok) {
    await deps.failCheckout(input.checkoutId, input.user.id);
    return { text: "Không thể chuẩn bị dữ liệu đơn hàng. Vui lòng thử lại.", replyMarkup: backToProductsKeyboard() };
  }

  const orderStartedAt = performance.now();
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
  // The ownership link was just committed. Reuse the order returned from its
  // creation transaction rather than reading the same row a second time.
  const order = { ...created.order, quantity } as TelegramOrderView;
  const paymentStartedAt = performance.now();
  const view = await ensurePaymentView(order, input.user.id, deps);
  console.info("Telegram checkout timing", {
    orderCode: order.order_code,
    prepareMs: Math.round(orderStartedAt - startedAt),
    createAndLinkMs: Math.round(paymentStartedAt - orderStartedAt),
    paymentAndQrMs: Math.round(performance.now() - paymentStartedAt),
    totalMs: Math.round(performance.now() - startedAt),
  });
  return view;
}

export async function submitTelegramCheckoutEmail(input: {
  text: string; user: TelegramUser; chatId: number;
}, overrides: Partial<TelegramCommerceDependencies> = {}): Promise<TelegramCommerceView | null> {
  const deps = dependencies(overrides);
  const checkout = await deps.getCheckoutAwaitingEmail(input.user.id, input.chatId);
  if (!checkout) return null;
  const email = input.text.trim().toLowerCase();
  if (email.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    const view = emailPrompt(checkout.id);
    return { ...view, text: `Email chưa hợp lệ. Bạn gửi lại email nhé.\n\n${view.text}` };
  }
  const product = await deps.getProductById(checkout.shop_product_id);
  if (!product || !isTelegramProductPurchasable(product)) {
    await deps.cancelCheckoutEmail(checkout.id, input.user.id);
    return { text: productUnavailableMessage(), replyMarkup: backToProductsKeyboard() };
  }
  const saved = await deps.saveCheckoutEmail({
    checkoutId: checkout.id, telegramUserId: input.user.id, chatId: input.chatId, email,
  });
  if (!saved) return { text: checkoutExpiredMessage(), replyMarkup: backToProductsKeyboard() };
  return {
    text: purchaseConfirmationMessage(product, email, checkout.quantity ?? 1), parseMode: "HTML",
    replyMarkup: purchaseConfirmationKeyboard(checkout.id, checkout.quantity ?? 1),
  };
}

export async function cancelTelegramEmailCheckout(input: {
  checkoutId: string; user: TelegramUser;
}, overrides: Partial<TelegramCommerceDependencies> = {}): Promise<TelegramCommerceView> {
  if (/^[0-9a-f-]{36}$/i.test(input.checkoutId)) {
    await dependencies(overrides).cancelCheckoutEmail(input.checkoutId, input.user.id);
  }
  return { text: "Đã hủy nhập email. Bạn có thể chọn lại sản phẩm nhé ♡", replyMarkup: backToProductsKeyboard() };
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
      const text = deliveredOrderMessage({
        orderCode: order.order_code, productName: order.product_name, deliveryText: delivery.text,
        quantity: order.quantity ?? 1, unitIndex: delivery.additionalTexts?.length ? 1 : undefined,
        partCount: (delivery.additionalTexts?.length ?? 0) + 1,
      });
      return {
        text, photo: telegramCardPhoto(text), photoKind: "CARD",
        additionalMessages: delivery.additionalTexts?.map((deliveryText, index) => deliveredOrderMessage({
          orderCode: order.order_code, productName: order.product_name, deliveryText,
          quantity: order.quantity ?? 1, unitIndex: index + 2, partCount: (delivery.additionalTexts?.length ?? 0) + 1,
        })),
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
