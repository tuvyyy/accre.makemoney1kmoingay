import { describe, expect, it } from "vitest";
import { prepareSyncUpdate, prepareSyncUpsert } from "../scripts/postgres-data-client.mjs";

describe("catalog sync visibility", () => {
  it("keeps storefront visibility out of updates and hides new products", () => {
    const prepared = prepareSyncUpsert(
      "shop_products",
      [{ is_active: true, name: "New product", slug: "new-product" }],
      "slug",
    );

    expect(prepared.rows[0].is_active).toBe(false);
    expect(prepared.updateColumns).not.toContain("is_active");
    expect(prepared.updateColumns).toContain("name");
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

  it("blocks sync scripts from hiding existing storefront products", () => {
    expect(prepareSyncUpdate("shop_products", { is_active: false })).toEqual({});
    expect(prepareSyncUpdate("provider_products", { is_active: false })).toEqual({ is_active: false });
  });
});
