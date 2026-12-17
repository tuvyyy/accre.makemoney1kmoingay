import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { nasteleBalance, nasteleProvider } from "@/lib/product-providers/nastele-provider";
// @ts-expect-error Standalone Node sync scripts are native ESM without declarations.
import { nasteleCatalogRows, downloadNasteleCatalog } from "../scripts/nastele-catalog.mjs";

vi.mock("@/lib/env", () => ({ env: { nasteleApiKey: "fixture-only" } }));
const input = { orderId: "local", orderCode: "DH", shopProductId: "shop", providerProductId: "source",
  providerCode: "NASTELE", externalProductId: "43", productName: "Sample", sellPrice: 50000, costPrice: 30000,
  customerName: "Customer", customerContact: "private", idempotencyKey: "internal" };
const product = { id: 43, name: "Sample", price: 30000, stock: 4, minimumOrderQuantity: 1 };
const order = { orderId: 123, totalAmount: 30000, items: [{ quantity: 1, unitPrice: 30000, accounts: ["delivery"] }] };
const api = vi.fn();
const reply = (data: unknown, status = 200) => Response.json({ success: true, data }, { status });
const pending = { success: false, pending: true, orderId: 123, requiresSupport: false };
beforeEach(() => { vi.stubGlobal("fetch", api.mockReset()); });
afterEach(() => vi.unstubAllGlobals());

it("uses one authenticated read with redirects blocked and retains zero stock", async () => {
  api.mockResolvedValueOnce(reply([{ ...product, stock: 0, extra: "discard" }]));
  const rows = await downloadNasteleCatalog("fixture-only");
  expect(api).toHaveBeenCalledWith("https://nastele.online/api/partner/products",
    expect.objectContaining({ redirect: "error", headers: expect.objectContaining({ "X-API-Key": "fixture-only" }) }));
  expect(rows[0]).toMatchObject({ external_product_id: "43", cost_price: 30000, raw_data: { stock: 0, in_stock: false } });
  expect(JSON.stringify(rows)).not.toContain("discard");
  expect(nasteleCatalogRows({ success: true, data: [{ ...product, minimumOrderQuantity: 2 }] })[0].is_active).toBe(false);
  for (const data of [[], [product, product], [product, { ...product, id: 44, stock: -1 }]]) {
    expect(() => nasteleCatalogRows({ success: true, data })).toThrow();
  }
});

it("accepts a zero VND balance and rejects other currencies", async () => {
  api.mockResolvedValueOnce(reply({ balance: 0, currency: "VND" })).mockResolvedValueOnce(reply({ balance: 2, currency: "USD" }));
  expect(await nasteleBalance()).toBe(0);
  await expect(nasteleBalance()).rejects.toThrow();
});

it("sends only quantity and product ID and keeps delivery out of reconciliation metadata", async () => {
  api.mockResolvedValueOnce(reply(product)).mockResolvedValueOnce(reply(order, 201));
  const result = await nasteleProvider.fulfillOrder(input);
  const [url, init] = api.mock.calls[1];
  expect(String(url)).toBe("https://nastele.online/api/partner/orders");
  expect(init).toMatchObject({ redirect: "error", method: "POST", headers: { "X-API-Key": "fixture-only" } });
  expect(JSON.parse(init.body)).toEqual({ productId: 43, qty: 1 });
  expect(result).toMatchObject({ success: true, providerOrderId: "123", deliveryData: { content: "delivery" } });
  expect(result.rawResponse).toEqual({ payment: { amount: 30000 } });
});

it("resumes a charged 202 with GET only, including after a polling timeout", async () => {
  api.mockResolvedValueOnce(reply(product)).mockResolvedValueOnce(Response.json(pending, { status: 202 }))
    .mockRejectedValueOnce(new Error("transport")).mockResolvedValueOnce(reply({ ...order, status: "completed" }));
  const first = await nasteleProvider.fulfillOrder(input);
  const second = await nasteleProvider.fulfillOrder({ ...input, checkpoint: first.pending?.checkpoint });
  expect(second.pending?.checkpoint).toEqual(first.pending?.checkpoint);
  expect((await nasteleProvider.fulfillOrder({ ...input, checkpoint: second.pending?.checkpoint })).success).toBe(true);
  expect(api.mock.calls.map(([url, init]) => [url.pathname, init.method])).toEqual([
    ["/api/partner/products/43", "GET"], ["/api/partner/orders", "POST"],
    ["/api/partner/orders/123", "GET"], ["/api/partner/orders/123", "GET"],
  ]);
});

it.each([{ stock: 0 }, { minimumOrderQuantity: 2 }, { price: 30001 }, { id: 99 }])("blocks a stale quote %j", async change => {
  api.mockResolvedValueOnce(reply({ ...product, ...change }));
  expect((await nasteleProvider.fulfillOrder(input)).errorCode).toBe("NASTELE_QUOTE_CHANGED");
  expect(api).toHaveBeenCalledTimes(1);
});

it("stops for reconciliation on ambiguous debits, missing items or support requests", async () => {
  for (const response of [Response.json({ ...pending, requiresSupport: true }, { status: 202 }),
    Response.json({ success: false }, { status: 500 }), reply({ ...order, items: [] }, 201), new Response("bad")]) {
    api.mockResolvedValueOnce(reply(product)).mockResolvedValueOnce(response);
    expect((await nasteleProvider.fulfillOrder(input)).errorCode).toBe("NASTELE_RECONCILE");
  }
  api.mockResolvedValueOnce(reply(product)).mockRejectedValueOnce(new Error("sensitive"));
  const result = await nasteleProvider.fulfillOrder(input);
  expect(result.errorCode).toBe("NASTELE_RECONCILE");
  expect(JSON.stringify(result)).not.toContain("sensitive");
});

it("blocks mismatched checkpoints without submitting another order", async () => {
  const result = await nasteleProvider.fulfillOrder({ ...input, checkpoint: { provider: "NASTELE", productId: 99 } });
  expect(result.errorCode).toBe("NASTELE_RECONCILE");
  expect(api).not.toHaveBeenCalled();
});

it("defers a definite wallet rejection to admin", async () => {
  api.mockResolvedValueOnce(reply(product)).mockResolvedValueOnce(Response.json({ success: false }, { status: 402 }));
  expect((await nasteleProvider.fulfillOrder(input)).errorCode).toBe("INSUFFICIENT_PROVIDER_BALANCE");
});
