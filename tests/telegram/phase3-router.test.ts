import { describe, expect, it, vi } from "vitest";
import { handleTelegramUpdate } from "@/lib/telegram/router";
import type { Product } from "@/types/products";

function product(): Product {
  return {
    id: "54d69b64-c763-4aa5-942e-65f4fc9062ae",
    provider_product_id: null,
    provider_id: null,
    external_product_id: null,
    slug: "gpt-plus",
    name: "GPT Plus",
    sell_price: 55_000,
    compare_at_price: null,
    description: "Tài khoản số",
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
  };
}

function dependencies() {
  return {
    registerUser: vi.fn().mockResolvedValue({ telegram_user_id: "99" }),
    sendMessage: vi.fn().mockResolvedValue({ message_id: 1, chat: { id: 10 } }),
    editMessage: vi.fn().mockResolvedValue({ message_id: 2, chat: { id: 10 } }),
    answerCallback: vi.fn().mockResolvedValue(true),
    getActiveProducts: vi.fn().mockResolvedValue([product()]),
    getProductBySlug: vi.fn().mockResolvedValue(product()),
    isProductFollowed: vi.fn().mockResolvedValue(false),
    setProductFollow: vi.fn().mockResolvedValue(undefined),
    getPreferences: vi.fn().mockResolvedValue({ enabled: true, products: [] }),
    setNotificationsEnabled: vi.fn().mockResolvedValue(undefined),
  };
}

describe("Telegram Phase 3 router", () => {
  it("upserts a legitimate private-chat Telegram user", async () => {
    const deps = dependencies();
    await handleTelegramUpdate({
      update_id: 1,
      message: {
        message_id: 1,
        chat: { id: 10, type: "private" },
        from: { id: 99, first_name: "An", username: "accre_user" },
        text: "/start",
      },
    }, deps);
    expect(deps.registerUser).toHaveBeenCalledWith({
      chatId: 10,
      user: expect.objectContaining({ id: 99, username: "accre_user" }),
    });
  });

  it("ignores group purchasing interactions", async () => {
    const deps = dependencies();
    await handleTelegramUpdate({
      update_id: 2,
      callback_query: {
        id: "callback-group",
        from: { id: 99 },
        data: "buy:gpt-plus",
        message: { message_id: 2, chat: { id: -1001, type: "group" } },
      },
    }, deps);
    expect(deps.registerUser).not.toHaveBeenCalled();
    expect(deps.editMessage).not.toHaveBeenCalled();
    expect(deps.answerCallback).toHaveBeenCalledWith("callback-group", expect.stringContaining("chat riêng"));
  });

  it("follows and unfollows the resolved product", async () => {
    const deps = dependencies();
    const base = {
      from: { id: 99 },
      message: { message_id: 2, chat: { id: 10, type: "private" } },
    };
    await handleTelegramUpdate({
      update_id: 3,
      callback_query: { id: "follow", data: "follow:gpt-plus", ...base },
    }, deps);
    await handleTelegramUpdate({
      update_id: 4,
      callback_query: { id: "unfollow", data: "unfollow:gpt-plus", ...base },
    }, deps);
    expect(deps.setProductFollow).toHaveBeenNthCalledWith(1, {
      enabled: true,
      shopProductId: product().id,
      telegramUserId: 99,
    });
    expect(deps.setProductFollow).toHaveBeenNthCalledWith(2, {
      enabled: false,
      shopProductId: product().id,
      telegramUserId: 99,
    });
  });
});
