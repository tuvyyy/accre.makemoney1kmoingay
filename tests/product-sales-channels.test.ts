import { describe, expect, it } from "vitest";
import { isProductVisibleOnChannel } from "@/lib/db";

describe("product sales channels", () => {
  it("keeps existing/default products on web but opt-in only on Telegram", () => {
    const product = { is_active: true, show_on_web: undefined, show_on_telegram: undefined };
    expect(isProductVisibleOnChannel(product, "WEB")).toBe(true);
    expect(isProductVisibleOnChannel(product, "TELEGRAM")).toBe(false);
  });

  it("requires the global active flag on every channel", () => {
    const product = { is_active: false, show_on_web: true, show_on_telegram: true };
    expect(isProductVisibleOnChannel(product, "WEB")).toBe(false);
    expect(isProductVisibleOnChannel(product, "TELEGRAM")).toBe(false);
  });

  it("supports independent web and Telegram visibility", () => {
    expect(isProductVisibleOnChannel({ is_active: true, show_on_web: false, show_on_telegram: true }, "WEB")).toBe(false);
    expect(isProductVisibleOnChannel({ is_active: true, show_on_web: false, show_on_telegram: true }, "TELEGRAM")).toBe(true);
  });
});
