import { describe, expect, it } from "vitest";
import {
  productDetailKeyboard,
  productListButtonLabel,
  productListKeyboard,
} from "@/lib/telegram/keyboards";
import {
  productDetailMessage,
  productListMessage,
  purchaseConfirmationMessage,
  startMessage,
} from "@/lib/telegram/messages";
import type { Product } from "@/types/products";
import { TELEGRAM_CUSTOM_EMOJI_IDS } from "@/lib/telegram/icons";

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: "54d69b64-c763-4aa5-942e-65f4fc9062ae",
    provider_product_id: null,
    provider_id: null,
    external_product_id: null,
    slug: "gpt-plus",
    name: "GPT Plus & Cloud <VIP>",
    sell_price: 45_000,
    compare_at_price: null,
    description: "**THÔNG TIN SẢN PHẨM****\n- Hàng **full quota**\n1. Đăng nhập bằng *email*",
    warranty_policy: "Bảo hành 24h",
    support_level: "STANDARD",
    category: "AI",
    image_url: null,
    cost_price: 0,
    stock_status: "AVAILABLE",
    stock_quantity: 9,
    stock_known: true,
    fulfillment_type: "MANUAL",
    is_active: true,
    show_on_web: true,
    show_on_telegram: true,
    created_at: "2026-08-15T00:00:00.000Z",
    updated_at: "2026-08-15T00:00:00.000Z",
    ...overrides,
  };
}

describe("Telegram shop presentation", () => {
  it("uses concise safe HTML for start and catalog headers", () => {
    expect(startMessage()).toContain("<b>ACC RE · DIGITAL SHOP</b>");
    expect(productListMessage(2)).toContain("<b>SẢN PHẨM ĐANG MỞ BÁN</b>");
    expect(productListMessage(2)).toContain("<b>2</b> sản phẩm");
  });

  it("distinguishes available and sold-out product buttons", () => {
    expect(productListButtonLabel(product())).toMatch(/^🟢 .* · 45\.000đ • còn 9$/);
    expect(productListButtonLabel(product({ stock_status: "OUT_OF_STOCK" })))
      .toMatch(/^🔴 .* · 45\.000đ \(Hết hàng\)$/);

    const buttons = productListKeyboard([
      product(),
      product({ id: "sold-out", slug: "sold-out", stock_status: "OUT_OF_STOCK" }),
    ]).inline_keyboard.flat();
    expect(buttons[0]).toMatchObject({ style: "success" });
    expect(buttons[1]).toMatchObject({ style: "danger" });
    expect(buttons[0]).not.toHaveProperty("icon_custom_emoji_id");
    expect(buttons[1]).not.toHaveProperty("icon_custom_emoji_id");
    expect(buttons.at(-2)).toMatchObject({ text: "🔄 Cập nhật danh sách", style: "primary" });
    expect(buttons.at(-1)).toMatchObject({ text: "🏠 Trang chính", style: "danger" });
  });

  it("uses the full safe Telegram button width for long product names", () => {
    const longName = "GPT Plus Date 10-15d Quota 90-100% KBH chính chủ";
    const label = productListButtonLabel(product({ name: longName, stock_quantity: 4 }));

    expect(label).toContain("GPT Plus Date 10-15d Quota 90-100% KBH");
    expect(label).toContain("45.000đ • còn 4");
    expect(Array.from(label).length).toBeLessThanOrEqual(64);
  });

  it("renders one description heading and escapes dynamic product text", () => {
    const message = productDetailMessage(product());

    expect(message).toContain("GPT Plus &amp; Cloud &lt;VIP&gt;");
    expect(message.match(/THÔNG TIN SẢN PHẨM/g)).toHaveLength(1);
    expect(message).toContain("&#8226; Hàng <b>full quota</b>");
    expect(message).toContain(`<tg-emoji emoji-id="${TELEGRAM_CUSTOM_EMOJI_IDS.available}">✅</tg-emoji>`);
    expect(message).toContain("<b>Tình trạng:</b> Sẵn sàng");
    expect(message).toContain("<b>Kho sẵn:</b> 9");
    expect(message).toContain("<b>Bảo hành:</b> Bảo hành 24h");
    expect(message).toContain("<blockquote>");
    expect(message).not.toContain("<blockquote expandable>");
    expect(message).toContain("</blockquote>");
  });

  it("shows full product context when Buy is opened from a promotion", () => {
    const message = purchaseConfirmationMessage(product());

    expect(message).toContain("<b>Kho sẵn:</b> 9");
    expect(message).toContain("<b>Bảo hành:</b> Bảo hành 24h");
    expect(message).toContain("<b>THÔNG TIN SẢN PHẨM</b>");
    expect(message).toContain("<blockquote>");
    expect(message).not.toContain("<blockquote expandable>");
  });

  it("blocks Buy for unavailable products without product-follow controls", () => {
    const unavailable = product({ stock_status: "OUT_OF_STOCK" });
    const buttons = productDetailKeyboard(unavailable).inline_keyboard.flat();

    expect(buttons.some((button) => button.callback_data?.startsWith("buy:"))).toBe(false);
    expect(buttons.some((button) => button.callback_data?.startsWith("follow:"))).toBe(false);
    expect(buttons.some((button) => button.callback_data?.startsWith("unfollow:"))).toBe(false);
    expect(productDetailMessage(unavailable)).toContain(`<tg-emoji emoji-id="${TELEGRAM_CUSTOM_EMOJI_IDS.unavailable}">⛔️</tg-emoji>`);
    expect(productDetailMessage(unavailable)).toContain("<b>Tình trạng:</b> Tạm hết hàng");
  });
});
