import { describe, expect, it, vi } from "vitest";
import { handleTelegramUpdate } from "@/lib/telegram/router";
import type { Product } from "@/types/products";
import { telegramCardPhoto } from "@/lib/telegram/card-banner";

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
    editReplyMarkup: vi.fn().mockResolvedValue(undefined),
    submitEmail: vi.fn().mockResolvedValue(null),
    cancelEmail: vi.fn().mockResolvedValue({ text: "Đã hủy", replyMarkup: { inline_keyboard: [] } }),
  };
}

describe("Telegram Phase 3 router", () => {
  it("sends the actual QR image when confirming from a banner card", async () => {
    const deps = dependencies();
    const qr = Buffer.from("actual-qr");
    const sendPhoto = vi.fn().mockResolvedValue({ message_id: 3, chat: { id: 10 } });
    const confirmPurchase = vi.fn().mockResolvedValue({ text: "Payment QR", photo: qr, replyMarkup: { inline_keyboard: [] } });
    await handleTelegramUpdate({ callback_query: {
      id: "confirm-banner", from: { id: 99 }, data: "confirm:7e22f62f-df5c-4a7c-b1a5-37d71c669d07",
      message: { message_id: 2, caption: "Quantity", chat: { id: 10, type: "private" },
        photo: [{ file_id: "banner", file_unique_id: "banner", width: 1024, height: 160 }] },
    } }, { ...deps, sendPhoto, confirmPurchase, editCaption: vi.fn().mockResolvedValue({ message_id: 2, chat: { id: 10 } }), setMessageReaction: vi.fn().mockResolvedValue(true) });
    expect(sendPhoto).toHaveBeenCalledWith(10, qr, "Payment QR", expect.any(Object));
  });

  it("updates a quantity card caption without uploading a second banner", async () => {
    const deps = dependencies();
    const editCaption = vi.fn().mockResolvedValue({ message_id: 2, chat: { id: 10 } });
    const sendPhoto = vi.fn();
    const selectQuantity = vi.fn().mockResolvedValue({ text: "Quantity 3", photo: telegramCardPhoto("Quantity 3"), photoKind: "CARD", replyMarkup: { inline_keyboard: [] } });
    await handleTelegramUpdate({ callback_query: {
      id: "select-card", from: { id: 99 }, data: "qty:7e22f62f-df5c-4a7c-b1a5-37d71c669d07:3",
      message: { message_id: 2, caption: "Quantity 2", chat: { id: 10, type: "private" },
        photo: [{ file_id: "banner", file_unique_id: "banner", width: 1024, height: 160 }] },
    } }, { ...deps, editCaption, sendPhoto, selectQuantity, setMessageReaction: vi.fn().mockResolvedValue(true) });
    expect(editCaption).toHaveBeenCalledWith(10, 2, "Quantity 3", expect.any(Object));
    expect(sendPhoto).not.toHaveBeenCalled();
  });
  it("creates and sends the QR while Telegram acknowledgement and cosmetic UI edits are still pending", async () => {
    const deps = dependencies();
    let release!: () => void;
    let releaseBusy!: () => void;
    let releaseEdit!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const busyGate = new Promise<void>((resolve) => { releaseBusy = resolve; });
    const editGate = new Promise<void>((resolve) => { releaseEdit = resolve; });
    deps.answerCallback.mockImplementation(() => gate.then(() => true));
    deps.editReplyMarkup.mockImplementation(() => busyGate);
    deps.editMessage.mockImplementation(() => editGate.then(() => ({ message_id: 2, chat: { id: 10 } })));
    const confirmPurchase = vi.fn().mockResolvedValue({ text: "QR", photo: Buffer.from("fake-photo"), replyMarkup: { inline_keyboard: [] } });
    const sendPhoto = vi.fn().mockResolvedValue({ message_id: 3, chat: { id: 10 } });
    const running = handleTelegramUpdate({ callback_query: {
      id: "confirm", from: { id: 99 }, data: "confirm:7e22f62f-df5c-4a7c-b1a5-37d71c669d07:3",
      message: { message_id: 2, chat: { id: 10, type: "private" } },
    } }, { ...deps, confirmPurchase, sendPhoto, setMessageReaction: vi.fn().mockResolvedValue(true) });
    await vi.waitFor(() => expect(confirmPurchase).toHaveBeenCalledWith({ checkoutId: "7e22f62f-df5c-4a7c-b1a5-37d71c669d07", quantity: 3, user: { id: 99 } }));
    await vi.waitFor(() => expect(sendPhoto).toHaveBeenCalledOnce());
    releaseBusy(); releaseEdit(); release(); await running;
  });

  it("routes quantity callbacks to the owning user's selection flow", async () => {
    const deps = dependencies();
    const selectQuantity = vi.fn().mockResolvedValue({ text: "Quantity", replyMarkup: { inline_keyboard: [] } });
    await handleTelegramUpdate({ callback_query: {
      id: "quantity", from: { id: 99 }, data: "qty-ok:7e22f62f-df5c-4a7c-b1a5-37d71c669d07:3",
      message: { message_id: 2, chat: { id: 10, type: "private" } },
    } }, { ...deps, selectQuantity, setMessageReaction: vi.fn().mockResolvedValue(true) });
    expect(selectQuantity).toHaveBeenCalledWith({ checkoutId: "7e22f62f-df5c-4a7c-b1a5-37d71c669d07", quantity: 3, confirm: true, user: { id: 99 } });
  });
  it("routes a recipient email in private chat to the owned pending checkout", async () => {
    const deps = dependencies();
    deps.submitEmail.mockResolvedValue({ text: "XÁC NHẬN MUA HÀNG", parseMode: "HTML", replyMarkup: { inline_keyboard: [] } });
    await handleTelegramUpdate({
      message: { message_id: 1, chat: { id: 10, type: "private" }, from: { id: 99 }, text: "buyer@gmail.com" },
    }, deps);
    expect(deps.submitEmail).toHaveBeenCalledWith({ text: "buyer@gmail.com", user: { id: 99 }, chatId: 10 });
    expect(deps.sendMessage).toHaveBeenCalledWith(10, "XÁC NHẬN MUA HÀNG", expect.objectContaining({ parseMode: "HTML" }));
  });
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
    expect(deps.answerCallback).toHaveBeenCalledWith("callback-group", expect.stringMatching(/chat.*ri/i));
  });

  it("does not expose the removed product-follow action", async () => {
    const deps = dependencies();
    await handleTelegramUpdate({
      update_id: 3,
      callback_query: {
        id: "product",
        data: "product:gpt-plus",
        from: { id: 99 },
        message: { message_id: 2, chat: { id: 10, type: "private" } },
      },
    }, deps);
    const markup = deps.editMessage.mock.calls[0]?.[3]?.replyMarkup;
    expect(JSON.stringify(markup)).not.toContain("follow:");
    expect(JSON.stringify(markup)).not.toContain("unfollow:");
  });
});
