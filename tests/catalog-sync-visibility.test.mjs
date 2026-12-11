import { describe, expect, it } from "vitest";
import { prepareSyncUpdate, prepareSyncUpsert } from "../scripts/postgres-data-client.mjs";

describe("catalog sync visibility and local curation protection", () => {
  it("keeps storefront visibility and admin-curated fields out of updates and hides new products", () => {
    const prepared = prepareSyncUpsert(
      "shop_products",
      [{
        is_active: true,
        name: "New product",
        slug: "new-product",
        sell_price: 99_000,
        description: "Supplier description",
        warranty_policy: "Default policy",
        fulfillment_mode: "API",
        checkout_input_mode: "NONE",
      }],
      "slug",
    );

    expect(prepared.rows[0].is_active).toBe(false);
    expect(prepared.rows[0].name).toBe("New product");
    expect(prepared.rows[0].sell_price).toBe(99_000);
    for (const protectedCol of [
      "is_active",
      "name",
      "sell_price",
      "description",
      "warranty_policy",
      "fulfillment_mode",
      "checkout_input_mode",
    ]) {
      expect(prepared.updateColumns).not.toContain(protectedCol);
    }
  });

  it("still updates provider availability", () => {
    const prepared = prepareSyncUpsert(
      "provider_products",
      [{ external_product_id: "P1", is_active: true }],
      "external_product_id",
    );

    expect(prepared.rows[0].is_active).toBe(true);
    expect(prepared.updateColumns).toContain("is_active");
  });

  it("blocks sync scripts from overwriting admin-edited storefront fields", () => {
    expect(prepareSyncUpdate("shop_products", {
      is_active: false,
      show_on_web: false,
      show_on_telegram: true,
      name: "Supplier rename",
      sell_price: 50_000,
      description: "Supplier desc",
      warranty_policy: "Supplier policy",
      updated_at: "2026-12-11T00:00:00Z",
    })).toEqual({ updated_at: "2026-12-11T00:00:00Z" });
    expect(prepareSyncUpdate("provider_products", { is_active: false })).toEqual({ is_active: false });
  });

  it("never overwrites local sales-channel flags during provider upsert", () => {
    const prepared = prepareSyncUpsert("shop_products", [{
      slug: "existing",
      name: "Existing",
      show_on_web: false,
      show_on_telegram: true,
    }], "slug");
    expect(prepared.updateColumns).not.toContain("show_on_web");
    expect(prepared.updateColumns).not.toContain("show_on_telegram");
    expect(prepared.rows[0]).not.toHaveProperty("show_on_web");
    expect(prepared.rows[0]).not.toHaveProperty("show_on_telegram");
  });
});
