import { describe, expect, it, vi } from "vitest";
// @ts-expect-error The CLI helper is intentionally native ESM for standalone Node.
import { downloadRoboticvnCatalog, roboticvnCatalogRows } from "../scripts/roboticvn-catalog.mjs";

const product = { id: "prod_1", title: "GPT", description: "Group", variants: [
  { id: "variant_1", title: "1 month", prices: { vnd: 10000, usd: 1 }, in_stock: true, available_quantity: 5 },
  { id: "variant_2", title: "3 months", prices: { vnd: 25000, usd: 2 }, in_stock: false, available_quantity: 0 },
] };
describe("RoboticVN complete catalog snapshots", () => {
  it("creates one stable row per variant with VND price and stock", () => {
    const rows = roboticvnCatalogRows([product]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ external_product_id: "prod_1:variant_1", cost_price: 10000, name: "GPT · 1 month", raw_data: { stock: 5 } });
    expect(rows[1].raw_data.stock).toBe(0);
  });
  it("fetches product detail because list summaries have no prices", async () => {
    const request = vi.fn().mockResolvedValueOnce({ data: [{ id: "prod_1", title: "GPT" }], meta: { count: 1, limit: 100, offset: 0 } }).mockResolvedValueOnce({ data: product });
    expect(await downloadRoboticvnCatalog(request)).toHaveLength(2);
    expect(request).toHaveBeenLastCalledWith("/api/v2/products/prod_1");
  });
  it("follows pagination rather than truncating the catalog at 100", async () => {
    const products = Array.from({ length: 101 }, (_, i) => ({ ...product, id: `prod_${i}`, variants: [{ ...product.variants[0], id: `variant_${i}` }] }));
    const request = vi.fn(async (path: string) => {
      if (path.includes("?")) { const offset = Number(new URL(path, "https://example.test").searchParams.get("offset")); return { data: products.slice(offset, offset + 100).map(({ id }) => ({ id })), meta: { count: 101, limit: 100, offset } }; }
      return { data: products.find(p => path.endsWith(`/${p.id}`)) };
    });
    expect(await downloadRoboticvnCatalog(request)).toHaveLength(101);
    expect(request).toHaveBeenCalledWith("/api/v2/products?limit=100&offset=100");
  });
  it("rejects a partial snapshot instead of using it to disable unseen products", async () => {
    const request = vi.fn().mockResolvedValueOnce({ data: [{ id: "prod_1" }], meta: { count: 101, limit: 100, offset: 0 } }).mockRejectedValueOnce(new Error("timeout"));
    await expect(downloadRoboticvnCatalog(request)).rejects.toThrow();
  });
  it("rejects missing VND prices instead of importing a zero-cost item", () => {
    expect(() => roboticvnCatalogRows([{ ...product, variants: [{ ...product.variants[0], prices: { usd: 2 } }] }])).toThrow();
  });
  it("rejects empty snapshots and duplicate identities", () => {
    expect(() => roboticvnCatalogRows([])).toThrow();
    expect(() => roboticvnCatalogRows([product, product])).toThrow();
  });
});
