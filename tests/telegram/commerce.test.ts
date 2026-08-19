import { describe, expect, it, vi } from "vitest";
import type { TelegramCheckout, TelegramOrderView } from "@/lib/db/telegram";
import {
  beginTelegramPurchase,
  checkTelegramPayment,
  confirmTelegramPurchase,
  getTelegramOrderView,
  getTelegramOrdersView,
  type TelegramCommerceDependencies,
} from "@/lib/telegram/commerce";
import { productDetailKeyboard } from "@/lib/telegram/keyboards";
import type { Product } from "@/types/products";

const CHECKOUT_ID = "7e22f62f-df5c-4a7c-b1a5-37d71c669d07";
const ORDER_CODE = "DH20260814112233TEST";

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: "54d69b64-c763-4aa5-942e-65f4fc9062ae",
    provider_product_id: null,
    provider_id: null,
    external_product_id: null,
    slug: "gpt-plus-1-thang",
    name: "GPT Plus 1 tháng",
    sell_price: 55000,
    compare_at_price: null,
    description: "Tài khoản số.",
    warranty_policy: "Bảo hành 24h",
    support_level: "STANDARD",
    category: "AI",
    image_url: null,
    cost_price: 0,
    stock_status: "AVAILABLE",
    fulfillment_type: "MANUAL",
    is_active: true,
    show_on_web: true,
    show_on_telegram: true,
    created_at: "2026-08-14T00:00:00.000Z",
    updated_at: "2026-08-14T00:00:00.000Z",
    ...overrides,
  };
}

function checkout(overrides: Partial<TelegramCheckout> = {}): TelegramCheckout {
  return {
    id: CHECKOUT_ID,
    telegram_user_id: "12345",
    chat_id: "12345",
    telegram_username: "accre_customer",
    shop_product_id: product().id,
    status: "PENDING",
    order_id: null,
    order_code: null,
    expires_at: "2026-08-14T01:00:00.000Z",
    created_at: "2026-08-14T00:00:00.000Z",
    updated_at: "2026-08-14T00:00:00.000Z",
    ...overrides,
  };
}

function order(overrides: Partial<TelegramOrderView> = {}): TelegramOrderView {
  return {
    id: "87c70d12-44f0-48ed-89d6-b47dc2919dc4",
    order_code: ORDER_CODE,
    product_name: "GPT Plus 1 tháng",
    sell_price: 55000,
    payment_status: "PENDING",
    status: "CHO_THANH_TOAN",
    payos_checkout_url: "https://pay.payos.vn/web/test",
    paid_at: null,
    delivered_at: null,
    created_at: "2026-08-14T00:00:00.000Z",
    updated_at: "2026-08-14T00:00:00.000Z",
    ...overrides,
  };
}

function dependencies(): Partial<TelegramCommerceDependencies> {
  const activeProduct = product();
  return {
    getActiveProducts: vi.fn<TelegramCommerceDependencies["getActiveProducts"]>()
      .mockResolvedValue([activeProduct]),
    getProductBySlug: vi.fn<TelegramCommerceDependencies["getProductBySlug"]>()
      .mockResolvedValue(activeProduct),
    createOrder: vi.fn<TelegramCommerceDependencies["createOrder"]>()
      .mockResolvedValue({
        order: { id: order().id, order_code: ORDER_CODE } as Awaited<ReturnType<TelegramCommerceDependencies["createOrder"]>>["order"],
        accessToken: "not-used-by-telegram",
      }),
    createPayment: vi.fn<TelegramCommerceDependencies["createPayment"]>()
      .mockResolvedValue({
        checkoutUrl: "https://pay.payos.vn/web/test",
        qrCode: null,
        orderCode: 123456789,
        amount: 55000,
        paymentLinkId: "payos-test",
      }),
    reconcilePayment: vi.fn<TelegramCommerceDependencies["reconcilePayment"]>()
      .mockResolvedValue({ ok: true, status: "PENDING", message: "Payment is not completed" }),
    createCheckout: vi.fn<TelegramCommerceDependencies["createCheckout"]>()
      .mockResolvedValue(checkout()),
    claimCheckout: vi.fn<TelegramCommerceDependencies["claimCheckout"]>()
      .mockResolvedValue({ state: "CLAIMED", checkout: checkout({ status: "PROCESSING" }) }),
    completeCheckout: vi.fn<TelegramCommerceDependencies["completeCheckout"]>()
      .mockResolvedValue(checkout({
        status: "ORDER_CREATED",
        order_id: order().id,
        order_code: ORDER_CODE,
      })),
    failCheckout: vi.fn<TelegramCommerceDependencies["failCheckout"]>().mockResolvedValue(undefined),
    recoverCheckoutOrder: vi.fn<TelegramCommerceDependencies["recoverCheckoutOrder"]>().mockResolvedValue(null),
    getOrderForUser: vi.fn<TelegramCommerceDependencies["getOrderForUser"]>().mockResolvedValue(order()),
    getOrdersForUser: vi.fn<TelegramCommerceDependencies["getOrdersForUser"]>().mockResolvedValue([order()]),
    consumeRateLimit: vi.fn<TelegramCommerceDependencies["consumeRateLimit"]>().mockResolvedValue({
      allowed: true,
      remaining: 7,
    }),
    appUrl: "https://accre.example",
  };
}

const user = { id: 12345, first_name: "Nguyễn", last_name: "An", username: "accre_customer" };

describe("Telegram Phase 2 commerce", () => {
  it("shows Buy only for a product the current catalog considers purchasable", () => {
    const availableButtons = productDetailKeyboard(product()).inline_keyboard.flat();
    const unavailableButtons = productDetailKeyboard(product({ stock_status: "OUT_OF_STOCK" })).inline_keyboard.flat();
    expect(availableButtons.some((button) => button.callback_data?.startsWith("buy:"))).toBe(true);
    expect(unavailableButtons.some((button) => button.callback_data?.startsWith("buy:"))).toBe(false);
    expect(unavailableButtons.some((button) => button.callback_data?.startsWith("follow:"))).toBe(false);
  });

  it("shows confirmation before creating an order", async () => {
    const deps = dependencies();
    const view = await beginTelegramPurchase({
      productIdentifier: "gpt-plus-1-thang",
      user,
      chatId: 12345,
    }, deps);

    expect(view.text).toContain("XÁC NHẬN ĐƠN HÀNG");
    expect(view.replyMarkup.inline_keyboard[0]?.[0]?.callback_data).toBe(`confirm:${CHECKOUT_ID}`);
    expect(deps.createOrder).not.toHaveBeenCalled();
  });

  it("rejects an unavailable product before checkout creation", async () => {
    const deps = dependencies();
    const unavailable = product({ stock_status: "DISABLED" });
    vi.mocked(deps.getProductBySlug!).mockResolvedValue(unavailable);
    const view = await beginTelegramPurchase({ productIdentifier: unavailable.slug, user, chatId: 12345 }, deps);
    expect(view.text).toContain("không còn khả dụng");
    expect(deps.createCheckout).not.toHaveBeenCalled();
  });

  it("confirms through the existing createOrder and PayOS helpers", async () => {
    const deps = dependencies();
    const view = await confirmTelegramPurchase({ checkoutId: CHECKOUT_ID, user }, deps);

    expect(deps.createOrder).toHaveBeenCalledOnce();
    expect(vi.mocked(deps.createOrder!).mock.calls[0]?.[3]).toEqual({ salesChannel: "TELEGRAM" });
    expect(vi.mocked(deps.createOrder!).mock.calls[0]?.[0]).toMatchObject({
      product_slug: "gpt-plus-1-thang",
      customer_name: "Nguyễn An",
      customer_contact: "telegram:12345",
      voucher_code: null,
    });
    expect(deps.completeCheckout).toHaveBeenCalledWith(expect.objectContaining({
      checkoutId: CHECKOUT_ID,
      telegramUserId: 12345,
      orderCode: ORDER_CODE,
    }));
    expect(deps.createPayment).toHaveBeenCalledWith(ORDER_CODE);
    expect(view.replyMarkup.inline_keyboard.flat().some((button) => "url" in button)).toBe(false);
  });

  it("uses a native QR photo with a formatted caption and no fallback payment button", async () => {
    const deps = dependencies();
    vi.mocked(deps.createPayment!).mockResolvedValue({
      checkoutUrl: "https://pay.payos.vn/web/test", qrCode: "PAYOS-QR-PAYLOAD",
      orderCode: 123456789, amount: 55000, paymentLinkId: "payos-test",
      bankCode: "970422", accountNumber: "123456789", accountName: "ACC RE",
      description: ORDER_CODE,
    });
    const view = await confirmTelegramPurchase({ checkoutId: CHECKOUT_ID, user }, deps);
    expect(view.photo?.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(view.parseMode).toBe("HTML");
    expect(view.text).toContain("<b>QUÉT QR ĐỂ THANH TOÁN</b>");
    expect(view.text).toContain(`<b>Mã đơn:</b> <code>${ORDER_CODE}</code>`);
    expect(view.text).toContain("<b>Số tiền:</b> <b>55.000đ</b>");
    expect(view.replyMarkup.inline_keyboard.flat().some((button) => "url" in button)).toBe(false);
    expect(view.fallbackReplyMarkup?.inline_keyboard.flat().some((button) => "url" in button)).toBe(false);
    expect(view.replyMarkup.inline_keyboard.flat().some((button) => button.callback_data === `check:${ORDER_CODE}`)).toBe(false);
  });

  it("reuses an existing linked order for duplicate confirmation", async () => {
    const deps = dependencies();
    vi.mocked(deps.claimCheckout!).mockResolvedValue({
      state: "EXISTING",
      checkout: checkout({ status: "ORDER_CREATED", order_id: order().id, order_code: ORDER_CODE }),
    });
    await confirmTelegramPurchase({ checkoutId: CHECKOUT_ID, user }, deps);
    expect(deps.createOrder).not.toHaveBeenCalled();
    expect(deps.getOrderForUser).toHaveBeenCalledWith(ORDER_CODE, 12345);
  });

  it("recovers the committed order when createOrder returns an ambiguous failure", async () => {
    const deps = dependencies();
    vi.mocked(deps.createOrder!).mockRejectedValue(new Error("CONNECTION_DESTROYED"));
    vi.mocked(deps.recoverCheckoutOrder!).mockResolvedValue({
      order_id: order().id,
      order_code: ORDER_CODE,
    });

    const view = await confirmTelegramPurchase({ checkoutId: CHECKOUT_ID, user }, deps);

    expect(deps.recoverCheckoutOrder).toHaveBeenCalledWith(CHECKOUT_ID, 12345);
    expect(deps.failCheckout).not.toHaveBeenCalled();
    expect(deps.createPayment).toHaveBeenCalledWith(ORDER_CODE);
    expect(view.text).toContain(ORDER_CODE);
  });

  it("recovers ownership when linking the newly created order returns an ambiguous failure", async () => {
    const deps = dependencies();
    vi.mocked(deps.completeCheckout!).mockRejectedValue(new Error("CONNECTION_DESTROYED"));
    vi.mocked(deps.recoverCheckoutOrder!).mockResolvedValue({
      order_id: order().id,
      order_code: ORDER_CODE,
    });

    await confirmTelegramPurchase({ checkoutId: CHECKOUT_ID, user }, deps);

    expect(deps.createOrder).toHaveBeenCalledOnce();
    expect(deps.recoverCheckoutOrder).toHaveBeenCalledWith(CHECKOUT_ID, 12345);
    expect(deps.createPayment).toHaveBeenCalledWith(ORDER_CODE);
  });

  it("does not expose payment fallback or retry buttons", async () => {
    const deps = dependencies();
    vi.mocked(deps.createPayment!).mockRejectedValue(new Error("PayOS temporarily unavailable"));
    vi.mocked(deps.getOrderForUser!).mockResolvedValue(order({
      payos_checkout_url: "http://pay.example.test/order",
    }));

    const view = await getTelegramOrderView({ orderCode: ORDER_CODE, user }, deps);

    expect(view.replyMarkup.inline_keyboard.flat().some((button) => Boolean(button.url))).toBe(false);
    expect(view.replyMarkup.inline_keyboard.flat().some((button) => button.callback_data?.startsWith("pay:"))).toBe(false);
  });

  it("uses authenticated PayOS reconciliation and never marks payment itself", async () => {
    const deps = dependencies();
    const view = await checkTelegramPayment({ orderCode: ORDER_CODE, user }, deps);
    expect(deps.reconcilePayment).toHaveBeenCalledWith(ORDER_CODE);
    expect(deps.getOrderForUser).toHaveBeenCalledWith(ORDER_CODE, 12345);
    expect(view.text).toContain("CHƯA GHI NHẬN THANH TOÁN");
  });

  it("keeps the order unchanged when PayOS reconciliation is temporarily unavailable", async () => {
    const deps = dependencies();
    vi.mocked(deps.reconcilePayment!).mockRejectedValue(new Error("PayOS unavailable"));

    const view = await checkTelegramPayment({ orderCode: ORDER_CODE, user }, deps);

    expect(view.text).toContain("vẫn được giữ nguyên");
    expect(deps.getOrderForUser).toHaveBeenCalledTimes(1);
    expect(view.replyMarkup.inline_keyboard.flat().some((button) => button.callback_data === `check:${ORDER_CODE}`)).toBe(false);
  });

  it("does not reconcile an order that is not owned by the Telegram user", async () => {
    const deps = dependencies();
    vi.mocked(deps.getOrderForUser!).mockResolvedValue(null);
    const view = await checkTelegramPayment({ orderCode: ORDER_CODE, user: { id: 99999 } }, deps);
    expect(deps.getOrderForUser).toHaveBeenCalledWith(ORDER_CODE, 99999);
    expect(deps.reconcilePayment).not.toHaveBeenCalled();
    expect(view.text).toContain("không có quyền");
  });

  it("lists and opens only orders resolved for the current Telegram user", async () => {
    const deps = dependencies();
    await getTelegramOrdersView(user, deps);
    await getTelegramOrderView({ orderCode: ORDER_CODE, user }, deps);
    expect(deps.getOrdersForUser).toHaveBeenCalledWith(12345, 10);
    expect(deps.getOrderForUser).toHaveBeenCalledWith(ORDER_CODE, 12345);
  });

  it("renders delivered credentials as protected HTML without copy callbacks", async () => {
    const deps = dependencies();
    vi.mocked(deps.getOrderForUser!).mockResolvedValue(order({
      payment_status: "PAID",
      status: "DA_GIAO_HANG",
      product_name: "GPT Plus <VIP>",
    }));
    deps.getDeliveryForUser = vi.fn<TelegramCommerceDependencies["getDeliveryForUser"]>()
      .mockResolvedValue({
        state: "DELIVERED",
        fields: {
          account: "test@gmail.com",
          password: "abc<&>123",
          twoFactor: "W6J3",
          links: [],
          note: "",
          raw: "",
          txt: "",
        },
        text: "👤 <b>Tài khoản</b>\n<code>test@gmail.com</code>",
      });

    const view = await getTelegramOrderView({ orderCode: ORDER_CODE, user }, deps);
    const buttons = view.replyMarkup.inline_keyboard.flat();

    expect(deps.getDeliveryForUser).toHaveBeenCalledWith({ orderCode: ORDER_CODE, telegramUserId: 12345 });
    expect(view.parseMode).toBe("HTML");
    expect(view.text).toContain("GPT Plus &lt;VIP&gt;");
    expect(view.text).toContain("<code>test@gmail.com</code>");
    expect(buttons.some((button) => "copy_text" in button)).toBe(false);
    expect(JSON.stringify(buttons)).not.toContain("test@gmail.com");
  });

  it("handles malformed and stale checkout callbacks without creating orders", async () => {
    const deps = dependencies();
    const view = await confirmTelegramPurchase({ checkoutId: "not-a-checkout", user }, deps);
    expect(view.text).toContain("hết hạn");
    expect(deps.claimCheckout).not.toHaveBeenCalled();
    expect(deps.createOrder).not.toHaveBeenCalled();
  });
});
