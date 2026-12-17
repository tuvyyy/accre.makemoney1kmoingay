import { describe, expect, it } from "vitest";
import { filterAdminProducts } from "@/lib/admin-product-search";
import type { AdminProductListQuery, Product } from "@/types/products";

const products = Array.from({length: 251}, (_, index) => ({
  id: String(index), provider: { code: "ROBOTICVN", is_active: true },
  name: index === 247 ? "O365 Family" : "Gói " + index,
  slug: index === 248 ? "o365-family" : "goi-" + index,
  external_product_id: index === 249 ? "code-o365" : "code-" + index,
  provider_product: { is_active: true, name: index === 250 ? "Nguồn O365" : "Nguồn" },
  is_active: index === 247, stock_status: index === 247 ? "OUT_OF_STOCK" : "AVAILABLE",
})) as Product[];
const query: AdminProductListQuery = {
  query: " o365 ", pageSize: 40, page: 1, providerCode: "ROBOTICVN", view: "SHOP", status: "ALL",
};

describe("admin catalog search", () => {
  it("searches names, source names, slugs and IDs across all pages in the original order", () => {
    const result = filterAdminProducts(products, query);
    expect(result.items.map(product => product.id)).toEqual(["247", "248", "249", "250"]);
    expect(result.counts).toEqual({ all: 4, active: 1, hidden: 3, attention: 1, outOfStock: 1 });
  });

  it("applies status after counting and keeps page boundaries", () => {
    const result = filterAdminProducts(products, { ...query, status: "HIDDEN" });
    expect(result.total).toBe(3);
    expect(result.counts.all).toBe(4);
    expect(filterAdminProducts(products, { ...query, query: "", page: 7 }).items).toHaveLength(11);
    expect(filterAdminProducts(products, { ...query, status: "ATTENTION" }).items[0].id).toBe("247");
  });

  it("keeps own stock separate and treats SQL wildcard characters literally", () => {
    const own = { ...products[0], name: "O365 50%_off", provider: { ...products[0].provider!, code: "OWN_STORE" } };
    const all = [own, ...products];
    expect(filterAdminProducts(all, { ...query, providerCode: "API_ONLY" }).total).toBe(4);
    expect(filterAdminProducts(all, { ...query, providerCode: null }).total).toBe(5);
    expect(filterAdminProducts(all, { ...query, providerCode: "OWN_STORE", query: "%_" }).items).toEqual([own]);
    expect(filterAdminProducts(all, { ...query, providerCode: "NASTELE" }).total).toBe(0);
  });
});
