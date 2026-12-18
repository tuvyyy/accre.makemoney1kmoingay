import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadStock, listingIds, parseStock, robotBatch } from "@/lib/product-providers/stock-snapshot";
import { validProviderSyncWorkerSignature } from "@/lib/security/provider-sync-worker-auth";

vi.mock("@/lib/env", () => ({ env: {
  canbosoApiKey: "test", canbosoApiBaseUrl: "https://canboso.com", nasteleApiKey: "test",
} }));

describe("stock snapshots", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("accepts zero and excludes bulk-only Nastele products", () => {
    const data = [24, 0, 8].map((stock, i) => ({ id: i + 1, stock, minimumOrderQuantity: i === 2 ? 3 : 1 }));
    expect(parseStock("NASTELE", { success: true, data }).map(r => r.stock)).toEqual([24, 0, 0]);
  });

  it.each(["SUNNYCAPCUT", "CANBOSO"] as const)("uses %s availability before fallback values", code => {
    const products = [{ productId: "a", availability: { available: 0 }, stock: 3 }, { productId: 5, stats: { available: 7 } }];
    expect(parseStock(code, { success: true, products })).toEqual([
      { external_id: "a", stock: 0 }, { external_id: "5", stock: 7 },
    ]);
  });

  it.each([undefined, null, -2, 1.5, "0", true])("rejects invalid quantities instead of zeroing stock (%s)", stock => {
    expect(() => parseStock("CANBOSO", { success: true, data: [{ productId: 1, stock }] })).toThrow();
  });

  it.each([undefined, null, -2, "0"])("skips one invalid quantity (%s) and keeps the other rows", stock => {
    const data = [{ productId: "new", stock }, { productId: "link", stock: 4 }];
    expect(parseStock("CANBOSO", { success: true, data })).toEqual([{ external_id: "link", stock: 4 }]);
  });

  it("rejects duplicates, errors and empty supplier replies", () => {
    const product = { id: 12, stock: 11, minimumOrderQuantity: 1 };
    expect(() => parseStock("NASTELE", { success: true, data: [product, product] })).toThrow();
    expect(() => parseStock("NASTELE", { success: false, data: [product] })).toThrow();
    expect(() => parseStock("CANBOSO", { success: true, products: [] })).toThrow();
  });

  it("checks RoboticVN product identity and uses composite variant IDs", () => {
    const data = { id: "p1", variants: [{ id: "v", available_quantity: 5, in_stock: false }] };
    expect(parseStock("ROBOTICVN", { data }, "p1")).toEqual([{ external_id: "p1:v", stock: 0 }]);
    expect(() => parseStock("ROBOTICVN", { data }, "p2")).toThrow();
  });

  it.each([0, 1, 4, 10, 65])("rotates all 65 products, prioritizing %i live ones", live => {
    const products = Array.from({ length: 65 }, (_, n) => ({ id: String(n), selling: n < live }));
    const ticks = products.map((_, tick) => robotBatch(products, tick));
    for (const batch of ticks) {
      expect(new Set(batch).size).toBe(6);
      expect(batch.filter(id => Number(id) < live).length).toBeGreaterThanOrEqual(Math.min(4, live));
    }
    expect(new Set(ticks.flat()).size).toBe(65);
  });

  it("honors extended Retry-After without repeating the request", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 429, headers: { "retry-after": "21600" } }));
    vi.stubGlobal("fetch", fetcher);
    await expect(downloadStock("CANBOSO", [])).rejects.toMatchObject({ seconds: 21600 });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("lists every package ID, including ones without a count yet", () => {
    const products = [{ productId: "new" }, { productId: "link", stock: 4 }, { name: "no id" }];
    expect(listingIds("CANBOSO", { success: true, products })).toEqual(["new", "link"]);
  });

  it("returns the supplier listing with the stock rows", async () => {
    const body = { success: true, products: [{ productId: "new" }, { productId: "link", stock: 4 }] };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(body)));
    await expect(downloadStock("CANBOSO", [])).resolves.toEqual({
      rows: [{ external_id: "link", stock: 4 }], listing: ["new", "link"],
    });
  });

  it("pauses only briefly after a rejected key", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 403 })));
    await expect(downloadStock("CANBOSO", [])).rejects.toMatchObject({ seconds: 120 });
  });

  it("cannot reuse a stock signature for the full catalog or vice versa", () => {
    const time = Math.floor(Date.now() / 1000);
    const secret = "test-provider-sync-worker-key";
    for (const purpose of ["provider-stock", "provider-sync"] as const) {
      const signature = createHmac("sha256", secret).update("accre:" + purpose + ":v1:" + time).digest("hex");
      const request = new Request("https://example.com", { headers: {
        "x-provider-sync-timestamp": String(time), "x-provider-sync-signature": signature,
      } });
      expect(validProviderSyncWorkerSignature(request, secret, Date.now(), "provider-stock")).toBe(purpose === "provider-stock");
      expect(validProviderSyncWorkerSignature(request, secret)).toBe(purpose === "provider-sync");
    }
  });
});
