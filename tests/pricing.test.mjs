import { describe, expect, it } from "vitest";
import { selectCanonicalShopProduct, shopSellPrice, usdCostToVnd } from "../scripts/pricing.mjs";

describe("provider pricing", () => {
  it("preserves the exact converted BlackHatWorld cost", () => {
    expect(usdCostToVnd(0.63, 25_000)).toBe(15_750);
    expect(usdCostToVnd(0.74, 25_000)).toBe(18_500);
  });

  it("adds the configured shop markup after conversion", () => {
    expect(shopSellPrice(15_750)).toBe(35_750);
  });

  it("selects the visible storefront row when old provider duplicates exist", () => {
    const selected = selectCanonicalShopProduct([
      { id: "old-hidden", is_active: false, updated_at: "2026-07-19T10:00:00Z" },
      { id: "current-visible", is_active: true, updated_at: "2026-07-18T10:00:00Z" },
    ]);

    expect(selected?.id).toBe("current-visible");
  });
});
