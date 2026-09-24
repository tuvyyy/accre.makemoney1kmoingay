import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Product } from "@/types/products";
import { productCallbackData } from "@/lib/telegram/keyboards";
import { handleTelegramUpdate } from "@/lib/telegram/router";
import type { InlineKeyboardMarkup, TelegramReplyMarkup } from "@/lib/telegram/types";

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: "54d69b64-c763-4aa5-942e-65f4fc9062ae",
    provider_product_id: null,
    provider_id: null,
    external_product_id: null,
    slug: "gpt-plus-1-thang",
    name: "GPT Plus 1 tháng",
    sell_price: 35000,
    compare_at_price: 45000,
    description: "Tài khoản số được giao bởi shop.",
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

function dependencies(products = [product()]) {
  type MessageOptions = { replyMarkup?: TelegramReplyMarkup };
  const sendMessage = vi.fn<(
    chatId: number,
    text: string,
    options?: MessageOptions,
  ) => Promise<{ message_id: number; chat: { id: number } }>>()
    .mockResolvedValue({ message_id: 1, chat: { id: 10 } });
  const editMessage = vi.fn<(
    chatId: number,
    messageId: number,
    text: string,
    options?: MessageOptions,
  ) => Promise<{ message_id: number; chat: { id: number } }>>()
    .mockResolvedValue({ message_id: 20, chat: { id: 10 } });
  const answerCallback = vi.fn<(callbackQueryId: string, text?: string) => Promise<true>>()
    .mockResolvedValue(true);
  const editReplyMarkup = vi.fn().mockResolvedValue({ message_id: 20, chat: { id: 10 } });

  return {
    getActiveProducts: vi.fn(async () => products),
    getProductBySlug: vi.fn(async (slug: string) => products.find((item) => item.slug === slug) ?? null),
    sendMessage,
    editMessage,
    editReplyMarkup,
    answerCallback,
    appUrl: undefined,
  };
}

function callbackUpdate(data: string) {
  return {
    update_id: 100,
    callback_query: {
      id: "callback-1",
      from: { id: 99 },
      data,
      message: { message_id: 20, chat: { id: 10 } },
    },
  };
}

describe("Telegram Phase 1 router", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("routes /start to the Vietnamese main menu", async () => {
    const deps = dependencies();
    await handleTelegramUpdate({
      update_id: 1,
      message: { message_id: 1, chat: { id: 10 }, text: "/start" },
    }, deps);

    expect(deps.sendMessage).toHaveBeenCalledTimes(2);
    expect(deps.sendMessage.mock.calls[0]?.[1]).toContain("ACC RE · DIGITAL SHOP");
    expect(deps.sendMessage.mock.calls[0]?.[2]?.replyMarkup).toMatchObject({
      keyboard: [[{ text: "🛍️ Sản phẩm" }, { text: "🧾 Đơn hàng" }], [{ text: "💬 Hỗ trợ khách hàng" }]],
      is_persistent: true,
    });
    const menu = deps.sendMessage.mock.calls[1]?.[2]?.replyMarkup as InlineKeyboardMarkup;
    expect(menu.inline_keyboard[0]?.[0]).toMatchObject({
      callback_data: "products",
    });
  });

  it("loads active products for the products callback", async () => {
    const deps = dependencies();
    await handleTelegramUpdate(callbackUpdate("products"), deps);

    expect(deps.getActiveProducts).toHaveBeenCalledOnce();
    expect(deps.editReplyMarkup).toHaveBeenCalledWith(10, 20, {
      inline_keyboard: [[{
        text: "⏳ Đang xử lý...",
        callback_data: "noop",
        style: "primary",
      }]],
    });
    expect(deps.editMessage.mock.calls[0]?.[2]).toContain("<b>1</b> sản phẩm");
    const keyboard = deps.editMessage.mock.calls[0]?.[3]?.replyMarkup as InlineKeyboardMarkup;
    expect(keyboard.inline_keyboard[0]?.[0]?.text).toContain("35.000đ");
  });

  it("loads the requested product by slug", async () => {
    const deps = dependencies();
    await handleTelegramUpdate(callbackUpdate("product:gpt-plus-1-thang"), deps);

    expect(deps.getProductBySlug).toHaveBeenCalledWith("gpt-plus-1-thang");
    expect(deps.editMessage.mock.calls[0]?.[2]).toContain(`<b>${product().name}</b>`);
    expect(deps.editMessage.mock.calls[0]?.[2]).not.toContain("cost_price");
  });

  it("handles an outdated product callback without crashing", async () => {
    const deps = dependencies([]);
    await expect(handleTelegramUpdate(callbackUpdate("product:da-xoa"), deps)).resolves.toBeUndefined();

    expect(deps.editMessage.mock.calls[0]?.[2]).toContain("không còn khả dụng");
  });

  it("acknowledges callback queries", async () => {
    const deps = dependencies();
    await handleTelegramUpdate(callbackUpdate("products"), deps);
    expect(deps.answerCallback).toHaveBeenCalledWith("callback-1", undefined);
  });

  it("ignores malformed updates without crashing", async () => {
    const deps = dependencies();
    await expect(handleTelegramUpdate({}, deps)).resolves.toBeUndefined();
    expect(deps.sendMessage).not.toHaveBeenCalled();
    expect(deps.editMessage).not.toHaveBeenCalled();
  });

  it("uses a compact identifier when a slug exceeds Telegram callback limits", () => {
    const callbackData = productCallbackData(product({ slug: "sản-phẩm-".repeat(20) }));
    expect(callbackData).toBe("product:id_54d69b64-c763-4aa5-942e-65f4fc9062ae");
    expect(Buffer.byteLength(callbackData, "utf8")).toBeLessThanOrEqual(64);
  });
});
