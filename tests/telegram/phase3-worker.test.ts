import { describe, expect, it, vi } from "vitest";
import type {
  TelegramNotificationDelivery,
  TelegramNotificationProduct,
} from "@/lib/db/telegram-notifications";
import { TelegramApiError } from "@/lib/telegram/api";
import {
  processTelegramNotificationBatch,
  type TelegramNotificationWorkerDependencies,
} from "@/lib/telegram/notifications";

function delivery(overrides: Partial<TelegramNotificationDelivery> = {}): TelegramNotificationDelivery {
  return {
    id: "5d16a1f8-f2ab-4b7e-a7a7-85b4509144bb",
    event_id: "28782c37-397d-4389-b4be-7b7f255c792e",
    telegram_user_id: "12345",
    chat_id: "12345",
    status: "PROCESSING",
    attempts: 1,
    event_type: "PRODUCT_BACK_IN_STOCK",
    shop_product_id: "54d69b64-c763-4aa5-942e-65f4fc9062ae",
    order_code: null,
    payload: {},
    ...overrides,
  };
}

function product(overrides: Partial<TelegramNotificationProduct> = {}): TelegramNotificationProduct {
  return {
    id: delivery().shop_product_id!,
    name: "GPT Plus",
    slug: "gpt-plus",
    sell_price: 55_000,
    stock_status: "AVAILABLE",
    stock_quantity: 12,
    stock_known: true,
    ...overrides,
  };
}

function dependencies(item = delivery()): TelegramNotificationWorkerDependencies {
  return {
    claim: vi.fn(async (): Promise<TelegramNotificationDelivery[]> => [item]),
    markSent: vi.fn<TelegramNotificationWorkerDependencies["markSent"]>().mockResolvedValue(undefined),
    retry: vi.fn<TelegramNotificationWorkerDependencies["retry"]>().mockResolvedValue(undefined),
    block: vi.fn<TelegramNotificationWorkerDependencies["block"]>().mockResolvedValue(undefined),
    send: vi.fn<TelegramNotificationWorkerDependencies["send"]>().mockResolvedValue({
      message_id: 1,
      chat: { id: 12345 },
    }),
    sendPhoto: vi.fn<TelegramNotificationWorkerDependencies["sendPhoto"]>().mockResolvedValue({ message_id: 1, chat: { id: 12345 } }),
    getProduct: vi.fn<TelegramNotificationWorkerDependencies["getProduct"]>().mockResolvedValue(product()),
    getSale: vi.fn<TelegramNotificationWorkerDependencies["getSale"]>().mockResolvedValue(null),
    getOrder: vi.fn<TelegramNotificationWorkerDependencies["getOrder"]>().mockResolvedValue(null),
    getDeliveryForUser: vi.fn<TelegramNotificationWorkerDependencies["getDeliveryForUser"]>()
      .mockResolvedValue({ state: "NOT_DELIVERED" }),
  };
}

describe("Telegram Phase 3 notification worker", () => {
  it("notifies the buyer of an expired unpaid QR with a buy-again action", async () => {
    const item = delivery({ event_type: "ORDER_EXPIRED", order_code: "DH_EXPIRED" });
    const deps = dependencies(item);
    vi.mocked(deps.getOrder).mockResolvedValue({
      order_code: item.order_code, product_name: "GPT <Plus>", status: "DA_HUY", payment_status: "CANCELLED",
    } as Awaited<ReturnType<TelegramNotificationWorkerDependencies["getOrder"]>>);
    expect((await processTelegramNotificationBatch(10, deps)).sent).toBe(1);
    expect(deps.send).toHaveBeenCalledWith(12345,
      expect.stringMatching(/QR HẾT HẠN[\s\S]*DH_EXPIRED[\s\S]*GPT &lt;Plus&gt;/),
      expect.objectContaining({ replyMarkup: { inline_keyboard: [[{
        text: "♡ Chọn mua lại", callback_data: "products", style: "success",
      }]] } }),
    );
    expect(deps.getDeliveryForUser).not.toHaveBeenCalled();
  });
  it.each([
    { status: "DA_THANH_TOAN", payment_status: "PAID" },
    { status: "DA_GIAO_HANG", payment_status: "PAID" },
    { status: "CHO_THANH_TOAN", payment_status: "PENDING" },
    { status: "DA_HUY", payment_status: "CANCELLED", payment_review_required: true },
  ])("suppresses an obsolete QR expiry notice for $status / $payment_status", async (state) => {
    const deps = dependencies(delivery({ event_type: "ORDER_EXPIRED", order_code: "DH_RACE" }));
    vi.mocked(deps.getOrder).mockResolvedValue({ order_code: "DH_RACE", product_name: "GPT", ...state } as
      Awaited<ReturnType<TelegramNotificationWorkerDependencies["getOrder"]>>);
    expect((await processTelegramNotificationBatch(10, deps)).skipped).toBe(1);
    expect(deps.send).not.toHaveBeenCalled();
  });
  it("can claim only a specific order so delivery is not delayed by broadcasts", async () => {
    const deps = dependencies();
    vi.mocked(deps.claim).mockResolvedValue([]);
    await processTelegramNotificationBatch(10, deps, "DH20261017045614R46R");
    expect(deps.claim).toHaveBeenCalledWith(10, "DH20261017045614R46R");
    expect(deps.send).not.toHaveBeenCalled();
  });
  it("marks a successful send as SENT", async () => {
    const deps = dependencies();
    vi.mocked(deps.getProduct).mockResolvedValue(product({ name: "GPT <Plus> & Pro" }));
    const result = await processTelegramNotificationBatch(10, deps);
    expect(deps.send).toHaveBeenCalledOnce();
    expect(deps.send).toHaveBeenCalledWith(
      12345,
      expect.stringContaining("GPT &lt;Plus&gt; &amp; Pro"),
      expect.objectContaining({ parseMode: "HTML" }),
    );
    expect(deps.markSent).toHaveBeenCalledWith(delivery().id);
    expect(result.sent).toBe(1);
  });

  it("renders the added quantity from its event and current stock from the live product", async () => {
    const item = delivery({
      payload: { previous_stock: 8, current_stock: 10, added_quantity: 2 },
    });
    const deps = dependencies(item);

    await processTelegramNotificationBatch(10, deps);

    const message = vi.mocked(deps.send).mock.calls[0]?.[1] ?? "";
    expect(message).toContain("<b>GPT Plus đã có hàng</b>");
    expect(message).toMatch(/^<b>GPT Plus đã có hàng<\/b>/);
    expect(message).toContain("<b>Thêm:</b> 2");
    expect(message).toContain("<b>Kho sẵn hiện tại:</b> 12");
  });

  it("retries transient Telegram errors", async () => {
    const deps = dependencies();
    vi.mocked(deps.send).mockRejectedValue(new TelegramApiError("HTTP 500", 500, 500, "Internal Server Error"));
    const result = await processTelegramNotificationBatch(10, deps);
    expect(deps.retry).toHaveBeenCalledWith(delivery().id, 1, expect.stringContaining("HTTP 500"));
    expect(deps.block).not.toHaveBeenCalled();
    expect(result.retried).toBe(1);
  });

  it("marks blocked recipients permanently and does not retry", async () => {
    const deps = dependencies();
    vi.mocked(deps.send).mockRejectedValue(new TelegramApiError("blocked", 403, 403, "bot was blocked by the user"));
    const result = await processTelegramNotificationBatch(10, deps);
    expect(deps.block).toHaveBeenCalledWith(expect.objectContaining({ telegramUserId: "12345" }));
    expect(deps.retry).not.toHaveBeenCalled();
    expect(result.blocked).toBe(1);
  });

  it("suppresses a stale back-in-stock message", async () => {
    const deps = dependencies();
    vi.mocked(deps.getProduct).mockResolvedValue(product({ stock_status: "OUT_OF_STOCK" }));
    const result = await processTelegramNotificationBatch(10, deps);
    expect(deps.send).not.toHaveBeenCalled();
    expect(deps.markSent).toHaveBeenCalledOnce();
    expect(result.skipped).toBe(1);
  });

  it("skips an older restock event after a newer stock change", async () => {
    const deps = dependencies();
    vi.mocked(deps.getProduct).mockResolvedValue(product({ latest_stock_event_id: "newer-event" }));
    const result = await processTelegramNotificationBatch(10, deps);
    expect(deps.send).not.toHaveBeenCalled();
    expect(deps.markSent).toHaveBeenCalledWith(delivery().id);
    expect(result.skipped).toBe(1);
  });

  it.each(["PAYMENT_SUCCESS", "ORDER_PROCESSING"] as const)(
    "keeps %s silent so customers receive one final message",
    async (eventType) => {
      const item = delivery({
        event_type: eventType,
        order_code: "DH202608150000",
        shop_product_id: null,
      });
      const deps = dependencies(item);

      const result = await processTelegramNotificationBatch(10, deps);

      expect(deps.getOrder).not.toHaveBeenCalled();
      expect(deps.send).not.toHaveBeenCalled();
      expect(deps.markSent).toHaveBeenCalledWith(item.id);
      expect(result.skipped).toBe(1);
    },
  );

  it("announces a newly published product once without a fake follow state", async () => {
    const item = delivery({
      event_type: "ADMIN_BROADCAST",
      payload: { kind: "PRODUCT_PUBLISHED" },
    });
    const deps = dependencies(item);

    await processTelegramNotificationBatch(10, deps);

    expect(deps.send).toHaveBeenCalledWith(
      12345,
      expect.stringContaining("SẢN PHẨM MỚI"),
      expect.objectContaining({
        parseMode: "HTML",
        replyMarkup: {
          inline_keyboard: [
            [{ text: "♡ Mua ngay", callback_data: "buy:gpt-plus", style: "success" }],
          ],
        },
      }),
    );
    expect(JSON.stringify(vi.mocked(deps.send).mock.calls[0]?.[2])).not.toContain("unfollow:");
  });

  it("renders a scheduled product promotion with real stock and a direct buy action", async () => {
    const item = delivery({
      event_type: "ADMIN_BROADCAST",
      payload: { kind: "AUTO_PRODUCT_PROMOTION" },
    });
    const deps = dependencies(item);

    await processTelegramNotificationBatch(10, deps);

    expect(deps.send).toHaveBeenCalledWith(
      12345,
      expect.stringMatching(/(ĐANG ĐƯỢC QUAN TÂM|CÓ THỂ ĐẶT NGAY|GỢI Ý TỪ ACC RE)[\s\S]*Kho sẵn hiện tại:<\/b> 12[\s\S]*55\.000đ/),
      expect.objectContaining({
        parseMode: "HTML",
        replyMarkup: {
          inline_keyboard: [
            [{ text: "♡ Mua ngay", callback_data: "buy:gpt-plus", style: "success" }],
          ],
        },
      }),
    );
  });

  it.each([
    ["API", "DANG_XU_LY", "đang giao tự động"],
    ["LOCAL_INVENTORY", "DANG_XU_LY", "đang giao tự động"],
    ["MANUAL", "CHO_XU_LY_THU_CONG", "Shop đang chuẩn bị giao hàng"],
    ["API", "CHO_XU_LY_THU_CONG", "Shop đang chuẩn bị giao hàng"],
    ["API", "DA_GIAO_HANG", "được giao thành công"],
  ])("announces a real %s sale at %s without exposing private order data", async (fulfillmentType, status, expected) => {
    const item = delivery({ event_type: "SALE_CONFIRMED", order_code: "PRIVATE_ORDER_CODE" });
    const deps = dependencies(item);
    vi.mocked(deps.getSale).mockResolvedValue({
      product_name: "GPT <Plus> & Cloud", fulfillment_type: fulfillmentType, status,
    });

    const result = await processTelegramNotificationBatch(25, deps);

    expect(deps.getSale).toHaveBeenCalledWith({
      orderCode: item.order_code, shopProductId: item.shop_product_id,
      telegramUserId: item.telegram_user_id, chatId: item.chat_id,
    });
    const message = vi.mocked(deps.send).mock.calls[0]?.[1] ?? "";
    expect(message).toContain("VỪA CÓ KHÁCH MUA THÀNH CÔNG");
    expect(message).toContain("GPT &lt;Plus&gt; &amp; Cloud");
    expect(message).toContain("<b>Số lượng:</b> 1");
    expect(message).toContain(expected);
    expect(message).not.toContain(item.order_code);
    if (fulfillmentType === "MANUAL" || status === "CHO_XU_LY_THU_CONG") {
      expect(message).not.toContain("giao tự động");
    }
    expect(deps.getOrder).not.toHaveBeenCalled();
    expect(deps.getDeliveryForUser).not.toHaveBeenCalled();
    expect(vi.mocked(deps.send).mock.calls[0]?.[2]).toMatchObject({
      parseMode: "HTML",
      replyMarkup: { inline_keyboard: [[{
        text: "♡ Xem & mua sản phẩm", callback_data: "product:gpt-plus", style: "success",
      }]] },
    });
    expect(result.sent).toBe(1);
  });

  it("skips sales rejected by live payment, freshness, visibility or recipient checks", async () => {
    const item = delivery({ event_type: "SALE_CONFIRMED", order_code: "DH202610190001" });
    const deps = dependencies(item);
    const result = await processTelegramNotificationBatch(25, deps);
    expect(deps.send).not.toHaveBeenCalled();
    expect(deps.getProduct).not.toHaveBeenCalled();
    expect(deps.markSent).toHaveBeenCalledWith(item.id);
    expect(result.skipped).toBe(1);
  });

  it("skips a sale when the product has been removed from the Telegram catalog", async () => {
    const deps = dependencies(delivery({ event_type: "SALE_CONFIRMED", order_code: "DH202610190001" }));
    vi.mocked(deps.getSale).mockResolvedValue({ product_name: "GPT", fulfillment_type: "API", status: "DA_GIAO_HANG" });
    vi.mocked(deps.getProduct).mockResolvedValue(null);
    expect((await processTelegramNotificationBatch(25, deps)).skipped).toBe(1);
    expect(deps.send).not.toHaveBeenCalled();
  });

  it("pushes delivered credentials directly without an order-view button", async () => {
    const item = delivery({
      event_type: "ORDER_DELIVERED",
      order_code: "DH202608150001",
      shop_product_id: null,
    });
    const deps = dependencies(item);
    vi.mocked(deps.getOrder).mockResolvedValue({
      order_code: item.order_code,
      product_name: "GPT Plus <VIP>",
      status: "DA_GIAO_HANG",
    } as Awaited<ReturnType<TelegramNotificationWorkerDependencies["getOrder"]>>);
    vi.mocked(deps.getDeliveryForUser).mockResolvedValue({
      state: "DELIVERED",
      fields: {
        account: "buyer@example.com",
        password: "secret",
        twoFactor: "W6J3",
        links: [],
        note: "",
        raw: "",
        txt: "",
      },
      text: "👤 <b>Tài khoản</b>\n<code>buyer@example.com</code>",
    });

    const result = await processTelegramNotificationBatch(10, deps);

    expect(deps.getDeliveryForUser).toHaveBeenCalledWith({
      orderCode: item.order_code,
      telegramUserId: 12345,
    });
    expect(deps.sendPhoto).toHaveBeenCalledWith(
      12345,
      expect.any(Buffer),
      expect.stringMatching(/DH202608150001[\s\S]*<code>buyer@example\.com<\/code>/),
      expect.objectContaining({
        parseMode: "HTML",
        replyMarkup: { inline_keyboard: [[{ text: "⌂ Trang chính", callback_data: "menu" }]] },
      }),
    );
    expect(JSON.stringify(vi.mocked(deps.sendPhoto).mock.calls[0]?.[3])).not.toContain("order:");
    expect(result.sent).toBe(1);
  });

  it("retries instead of hiding a delivered notification whose protected data is not ready", async () => {
    const item = delivery({
      event_type: "ORDER_DELIVERED",
      order_code: "DH202608150002",
      shop_product_id: null,
    });
    const deps = dependencies(item);
    vi.mocked(deps.getOrder).mockResolvedValue({
      order_code: item.order_code,
      product_name: "GPT Plus",
      status: "DA_GIAO_HANG",
    } as Awaited<ReturnType<TelegramNotificationWorkerDependencies["getOrder"]>>);

    const result = await processTelegramNotificationBatch(10, deps);

    expect(deps.send).not.toHaveBeenCalled();
    expect(deps.markSent).not.toHaveBeenCalled();
    expect(deps.retry).toHaveBeenCalledWith(item.id, item.attempts, "TELEGRAM_DELIVERY_NOT_READY");
    expect(result.retried).toBe(1);
  });

  it("sends every account in a bundle before marking its outbox delivery sent", async () => {
    const item = delivery({ event_type: "ORDER_DELIVERED", order_code: "DH202610190003" });
    const deps = dependencies(item);
    vi.mocked(deps.getOrder).mockResolvedValue({ order_code: item.order_code, product_name: "Product", status: "DA_GIAO_HANG", quantity: 3 } as Awaited<ReturnType<TelegramNotificationWorkerDependencies["getOrder"]>>);
    vi.mocked(deps.getDeliveryForUser).mockResolvedValue({ state: "DELIVERED", fields: { account: "", password: "", twoFactor: "", raw: "", txt: "", links: [], note: "" },
      text: "<pre>first</pre>", additionalTexts: ["<pre>second</pre>", "<pre>third</pre>"],
    });
    await processTelegramNotificationBatch(25, deps);
    const calls = vi.mocked(deps.sendPhoto).mock.calls;
    expect(calls).toHaveLength(3);
    expect(calls[0][2]).toContain("Phần 1/3");
    expect(calls[2][2]).toContain("<pre>third</pre>");
    expect(calls[2][2]).toContain("Phần 3/3");
    expect(vi.mocked(deps.markSent).mock.invocationCallOrder[0]).toBeGreaterThan(vi.mocked(deps.sendPhoto).mock.invocationCallOrder[2]);
  });
});
