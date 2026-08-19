import { describe, expect, it, vi } from "vitest";
import { handleTelegramUpdate } from "@/lib/telegram/router";

function photoCallback(data: string) {
  return {
    update_id: 501,
    callback_query: {
      id: `callback-${data}`,
      from: { id: 99 },
      data,
      message: {
        message_id: 77,
        chat: { id: 10, type: "private" },
        caption: "QR thanh toán",
        photo: [{ file_id: "photo-id", width: 600, height: 600 }],
      },
    },
  };
}

function dependencies() {
  return {
    answerCallback: vi.fn().mockResolvedValue(true),
    registerUser: vi.fn().mockResolvedValue(undefined),
    editMessage: vi.fn().mockResolvedValue(undefined),
    editCaption: vi.fn().mockResolvedValue(undefined),
    editReplyMarkup: vi.fn().mockResolvedValue(undefined),
    sendMessage: vi.fn().mockResolvedValue(undefined),
    checkPayment: vi.fn().mockResolvedValue({
      text: "Đơn đang chờ PayOS xác nhận",
      replyMarkup: { inline_keyboard: [[{ text: "Xem đơn", callback_data: "order:DH123456" }]] },
    }),
    getOrder: vi.fn().mockResolvedValue({
      text: "Chi tiết đơn hàng",
      replyMarkup: { inline_keyboard: [[{ text: "Menu", callback_data: "menu" }]] },
    }),
  };
}

describe("Telegram media callback routing", () => {
  it("uses editMessageCaption instead of editMessageText for a QR photo callback", async () => {
    const deps = dependencies();
    await handleTelegramUpdate(photoCallback("check:DH123456"), deps);

    expect(deps.answerCallback).toHaveBeenCalledBefore(deps.editReplyMarkup);
    expect(deps.editReplyMarkup).toHaveBeenCalled();
    expect(deps.editCaption).toHaveBeenCalledWith(
      10,
      77,
      "Đơn đang chờ PayOS xác nhận",
      expect.any(Object),
    );
    expect(deps.editMessage).not.toHaveBeenCalled();
  });

  it.each([
    ["order:DH123456", "Chi tiết đơn hàng"],
    ["menu", "ACC RE"],
  ])("handles %s under a QR photo without editing text", async (callbackData, expected) => {
    const deps = dependencies();
    await handleTelegramUpdate(photoCallback(callbackData), deps);

    expect(deps.editCaption.mock.calls.at(-1)?.[2]).toContain(expected);
    expect(deps.editMessage).not.toHaveBeenCalled();
  });

  it("falls back to a new text message if the media error cannot be rendered", async () => {
    const deps = dependencies();
    deps.editCaption.mockRejectedValue(new Error("caption edit unavailable"));
    await handleTelegramUpdate(photoCallback("order:DH123456"), deps);

    expect(deps.sendMessage).toHaveBeenCalledWith(
      10,
      expect.stringContaining("Không thể xử lý"),
      expect.any(Object),
    );
    expect(deps.editMessage).not.toHaveBeenCalled();
  });
});
