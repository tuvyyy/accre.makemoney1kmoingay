import { describe, expect, it } from "vitest";
import {
  deliveredOrderKeyboard,
  mainMenuKeyboard,
  orderActionsKeyboard,
  persistentMenuKeyboard,
  quantitySelectionKeyboard,
  supportKeyboard,
} from "@/lib/telegram/keyboards";
import { supportMessage } from "@/lib/telegram/messages";

describe("Telegram main menu", () => {
  it("contains only products, orders and support", () => {
    expect(mainMenuKeyboard("https://example.com/products").inline_keyboard.flat()).toEqual([
      { text: "🛍️ Sản phẩm", callback_data: "products" },
      { text: "🧾 Đơn hàng", callback_data: "orders" },
      { text: "💬 Hỗ trợ khách hàng", callback_data: "support" },
    ]);
  });
});

describe("Telegram persistent quick menu", () => {
  it("matches the three actions from the inline main menu", () => {
    expect(persistentMenuKeyboard()).toMatchObject({
      keyboard: [[{ text: "🛍️ Sản phẩm" }, { text: "🧾 Đơn hàng" }], [{ text: "💬 Hỗ trợ khách hàng" }]],
      resize_keyboard: true,
      is_persistent: true,
    });
  });
});

describe("Telegram support", () => {
  it("links directly to the configured Telegram admin and contains no Zalo contact", () => {
    expect(supportKeyboard().inline_keyboard[0]?.[0]).toMatchObject({
      text: "💬 Chat với @tiuvvv",
      url: "https://t.me/tiuvvv",
    });
    expect(supportMessage()).toContain("@tiuvvv");
    expect(supportMessage()).not.toContain("Zalo");
  });
});

describe("Telegram delivered order navigation", () => {
  it("offers every available number directly without plus/minus or a count button", () => {
    const rows = quantitySelectionKeyboard("checkout", 3, 8).inline_keyboard;
    const buttons = rows.flat();
    const quantityButtons = buttons.filter((button) => button.callback_data?.startsWith("qty:"));
    expect(quantityButtons.map((button) => button.text)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"]);
    expect(quantityButtons[2].style).toBe("success");
    expect(buttons.some((button) => button.text === "−" || button.text === "+" || button.text.startsWith("Số lượng:"))).toBe(false);
    expect(buttons.some((button) => button.callback_data === "qty-ok:checkout:3")).toBe(true);
  });
  it("contains only the main menu and no manual order-view step", () => {
    const keyboard = deliveredOrderKeyboard();
    const buttons = keyboard.inline_keyboard.flat();

    expect(buttons).toHaveLength(1);
    expect(buttons.some((button) => "copy_text" in button)).toBe(false);
    expect(buttons.map((button) => button.text)).toEqual(["⌂ Trang chính"]);
    expect(buttons.map((button) => button.callback_data)).toEqual(["menu"]);
  });
});

describe("Telegram payment navigation", () => {
  it("does not ask customers to check a paid transaction manually", () => {
    const keyboard = orderActionsKeyboard({
      awaitingPayment: true,
      orderCode: "DH202608150001",
      paymentUrl: "https://pay.payos.vn/web/test",
    });
    const callbacks = keyboard.inline_keyboard.flat()
      .map((button) => button.callback_data)
      .filter((value): value is string => Boolean(value));

    expect(callbacks).not.toContain("check:DH202608150001");
    expect(callbacks).toEqual(["menu"]);
    expect(keyboard.inline_keyboard.flat().some((button) => "url" in button)).toBe(false);
  });
});
