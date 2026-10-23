import { describe, expect, it, vi } from "vitest";
import type { TelegramOrderView } from "@/lib/db/telegram";
import {
  formatTelegramDeliveryContent,
  getTelegramDeliveryForUser,
  type TelegramDeliveryDependencies,
} from "@/lib/telegram/delivery";
import type { Order } from "@/types";

const ORDER_CODE = "DH202608140001TEST";

function ownedOrder(overrides: Partial<TelegramOrderView> = {}): TelegramOrderView {
  return {
    id: "87c70d12-44f0-48ed-89d6-b47dc2919dc4",
    order_code: ORDER_CODE,
    product_name: "GPT Plus",
    sell_price: 55_000,
    payment_status: "PAID",
    status: "DA_GIAO_HANG",
    payos_checkout_url: null,
    paid_at: "2026-08-14T00:00:00.000Z",
    delivered_at: "2026-08-14T00:01:00.000Z",
    created_at: "2026-08-14T00:00:00.000Z",
    updated_at: "2026-08-14T00:01:00.000Z",
    ...overrides,
  };
}

function deliveredOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: ownedOrder().id,
    order_code: ORDER_CODE,
    status: "DA_GIAO_HANG",
    delivery_data: { content: "email@example.com|secret-pass|ABCDEF123456\nGhi chú: Đổi mật khẩu sau khi nhận" },
    ...overrides,
  } as Order;
}

function dependencies(overrides: Partial<TelegramDeliveryDependencies> = {}) {
  return {
    getOwnedOrder: vi.fn<TelegramDeliveryDependencies["getOwnedOrder"]>().mockResolvedValue(ownedOrder()),
    getOrder: vi.fn<TelegramDeliveryDependencies["getOrder"]>().mockResolvedValue(deliveredOrder()),
    ...overrides,
  };
}

describe("Telegram Phase 3 secure delivery", () => {
  it("keeps all accounts in a multi-item delivery as separate safe messages", async () => {
    const deps = dependencies({ getOrder: vi.fn<TelegramDeliveryDependencies["getOrder"]>().mockResolvedValue(deliveredOrder({
      quantity: 3, delivery_data: { content: "Bundle", items: [
        { content: "first@example.com|first-password|FIRST2FA" },
        { content: "second@example.com|second-password|SECOND2FA" },
        { content: "third@example.com|third-password|THIRD2FA" },
      ] },
    })) });
    const result = await getTelegramDeliveryForUser({ orderCode: ORDER_CODE, telegramUserId: 1 }, deps);
    expect(result.state).toBe("DELIVERED");
    if (result.state !== "DELIVERED") return;
    expect(result.text).toContain("first@example.com");
    expect(result.additionalTexts).toHaveLength(2);
    expect(result.additionalTexts?.[0]).toContain("second-password");
    expect(result.additionalTexts?.[1]).toContain("THIRD2FA");
  });

  it("preserves every line of a long manually supplied bulk delivery", async () => {
    const content = "<example>&".repeat(900) + "LAST_ACCOUNT";
    const deps = dependencies({ getOrder: vi.fn<TelegramDeliveryDependencies["getOrder"]>().mockResolvedValue(deliveredOrder({ quantity: 3, delivery_data: { content } })) });
    const result = await getTelegramDeliveryForUser({ orderCode: ORDER_CODE, telegramUserId: 1 }, deps);
    if (result.state !== "DELIVERED") throw new Error("Expected delivered");
    const texts = [result.text, ...result.additionalTexts ?? []];
    expect(texts.every((text) => text.length < 3500)).toBe(true);
    expect(texts.join("")).toContain("LAST_ACCOUNT");
    expect(texts.join("").replaceAll("<pre>", "").replaceAll("</pre>", "").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&")).toBe(content);
  });
  it("requires the Telegram ownership link", async () => {
    const deps = dependencies({
      getOwnedOrder: vi.fn<TelegramDeliveryDependencies["getOwnedOrder"]>().mockResolvedValue(null),
    });
    const result = await getTelegramDeliveryForUser({ orderCode: ORDER_CODE, telegramUserId: 1 }, deps);
    expect(result.state).toBe("NOT_FOUND");
    expect(deps.getOrder).not.toHaveBeenCalled();
  });

  it("does not decrypt a non-delivered order", async () => {
    const deps = dependencies({
      getOwnedOrder: vi.fn<TelegramDeliveryDependencies["getOwnedOrder"]>()
        .mockResolvedValue(ownedOrder({ status: "DANG_XU_LY" })),
    });
    const result = await getTelegramDeliveryForUser({ orderCode: ORDER_CODE, telegramUserId: 1 }, deps);
    expect(result.state).toBe("NOT_DELIVERED");
    expect(deps.getOrder).not.toHaveBeenCalled();
  });

  it("requests decryption only after ownership and delivered status are verified", async () => {
    const deps = dependencies();
    const result = await getTelegramDeliveryForUser({ orderCode: ORDER_CODE, telegramUserId: 1 }, deps);
    expect(deps.getOwnedOrder).toHaveBeenCalledWith(ORDER_CODE, 1);
    expect(deps.getOrder).toHaveBeenCalledWith(ORDER_CODE, true);
    expect(result).toMatchObject({ state: "DELIVERED" });
    if (result.state === "DELIVERED") {
      expect(result.text).toContain("<pre>email@example.com</pre>");
      expect(result.text).toContain("<b>Mật khẩu</b>");
      expect(result.text).not.toContain("delivery_ciphertext");
    }
  });

  it("formats expected delivery fields without dumping JSON", () => {
    const text = formatTelegramDeliveryContent("Tài khoản: user@test.vn\nMật khẩu: pass-123\nhttps://example.com/activate");
    expect(text).toContain("Tài khoản");
    expect(text).toContain("<pre>user@test.vn</pre>");
    expect(text).toContain("Mật khẩu");
    expect(text).toContain("<pre>pass-123</pre>");
    expect(text).toContain("Liên kết");
    expect(text).toContain("<pre>https://example.com/activate</pre>");
    expect(text).not.toContain("{");
  });

  it("escapes special characters inside credential code blocks", () => {
    const text = formatTelegramDeliveryContent([
      "Tài khoản: test@gmail.com",
      "Mật khẩu: abc<&>\"123",
      "Mã 2FA: W6J3IEMIEKMMQSPXV32G",
    ].join("\n"));

    expect(text).toContain("<pre>test@gmail.com</pre>");
    expect(text).toContain("<pre>abc&lt;&amp;&gt;\"123</pre>");
    expect(text).toContain("<pre>W6J3IEMIEKMMQSPXV32G</pre>");
    expect(text).not.toContain("abc<&>");
  });
});
