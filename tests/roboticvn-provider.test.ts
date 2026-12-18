import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoboticvnProvider, orderMismatch } from "@/lib/product-providers/roboticvn-provider";
import { createRoboticvnClient, roboticvnBalance, roboticvnUrl } from "@/lib/product-providers/roboticvn-client";

const input = { orderId: "local-order", orderCode: "DH-TEST", shopProductId: "shop-id", providerProductId: "provider-id", providerCode: "ROBOTICVN", externalProductId: "prod_123:variant_123", productName: "Test", sellPrice: 50000, costPrice: 30000, customerName: "Customer", customerContact: "test@example.com", idempotencyKey: "local-key" };
const quote = { product_id: "prod_123", variant_id: "variant_123", quantity: 1, currency_code: "vnd", unit_price: 30000, total: 30000, can_purchase: true, available_quantity: 2 };
const checkpoint = { provider: "ROBOTICVN", orderId: "order_123", productId: "prod_123", variantId: "variant_123", quantity: 1, total: 30000, startedAt: Date.now() };
const order = { id: "order_123", currency_code: "vnd", status: "completed", items: [{ id: "item_123", variant_id: "variant_123", product_id: "prod_123", quantity: 1 }] };
const reply = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
afterEach(() => vi.unstubAllGlobals());

describe("RoboticVN purchase and delivery", () => {
  it("quotes VND then purchases the selected variant with x-api-key and persists a checkpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(reply({ data: quote })).mockResolvedValueOnce(reply({ data: { order_id: "order_123" } }, 201));
    vi.stubGlobal("fetch", fetchMock);
    const result = await createRoboticvnProvider("fixture-key").fulfillOrder(input);
    expect(result.pending?.checkpoint).toMatchObject(checkpointWithoutTime());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[1];
    expect(String(url)).toBe("https://api.roboticvn.com/api/v2/orders");
    expect(init.headers["x-api-key"]).toBe("fixture-key");
    expect(JSON.parse(init.body)).toEqual({ items: [{ variant_id: "variant_123", quantity: 1 }], currency_code: "vnd", payment_method: "wallet" });
    expect(String(url)).not.toContain("fixture-key");
  });
  it("resumes by GET only, reading delivery aliases once", async () => {
    const delivery = [{ item_id: "item_123", account: "account@example.com", password: "fixture-password", quantity: 1, additional_info: "Recovery\nInstructions" }];
    const fetchMock = vi.fn().mockResolvedValueOnce(reply({ data: order })).mockResolvedValueOnce(reply({ deliveredAccount: delivery, delivered_accounts: delivery }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await createRoboticvnProvider("fixture-key").fulfillOrder({ ...input, checkpoint });
    expect(result.deliveryData?.content).toBe("account@example.com | fixture-password | Recovery / Instructions");
    expect(fetchMock.mock.calls.every(([, init]) => init.method === "GET")).toBe(true);
  });
  it("keeps the same source order while delivery is incomplete", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reply({ data: order })).mockResolvedValueOnce(reply({ delivered_accounts: [] })));
    const result = await createRoboticvnProvider("fixture-key").fulfillOrder({ ...input, checkpoint });
    expect(result.pending?.checkpoint).toEqual(checkpoint);
    expect(result.deliveryData).toBeUndefined();
  });
  it("polls the existing order after a read timeout instead of purchasing again", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("connection reset"));
    vi.stubGlobal("fetch", fetchMock);
    expect((await createRoboticvnProvider("fixture-key").fulfillOrder({ ...input, checkpoint })).pending?.checkpoint).toEqual(checkpoint);
    expect(fetchMock.mock.calls[0][1].method).toBe("GET");
  });
  it("requires manual review after delivery deadline without making another request", async () => {
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    const result = await createRoboticvnProvider("fixture-key").fulfillOrder({ ...input, checkpoint: { ...checkpoint, startedAt: Date.now() - 16 * 60000 } });
    expect(result.errorCode).toBe("ROBOTICVN_DELIVERY_DELAY");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each([500, 502])("never automatically retries an ambiguous purchase HTTP %s", async status => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reply({ data: quote })).mockResolvedValueOnce(reply({ error: { message: "sensitive response" } }, status)));
    await expect(createRoboticvnProvider("fixture-key").fulfillOrder(input)).rejects.toThrow("đối soát");
  });
  it("treats a purchase timeout as ambiguous", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reply({ data: quote })).mockRejectedValueOnce(new Error("fixture-key timeout")));
    await expect(createRoboticvnProvider("fixture-key").fulfillOrder(input)).rejects.toThrow("đối soát");
  });
  it("does not lose purchase ambiguity on malformed success", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reply({ data: quote })).mockResolvedValueOnce(reply({ data: {} })));
    await expect(createRoboticvnProvider("fixture-key").fulfillOrder(input)).rejects.toThrow("thiếu mã đơn");
  });
  it.each([{ ...quote, unit_price: 31000, total: 31000 }, { ...quote, currency_code: "usd" }, { ...quote, can_purchase: false }, { ...quote, total: "30000" }])("does not spend on an invalid or increased quote", async changed => {
    const fetchMock = vi.fn().mockResolvedValue(reply({ data: changed })); vi.stubGlobal("fetch", fetchMock);
    expect((await createRoboticvnProvider("fixture-key").fulfillOrder(input)).success).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("honors rate-limit backoff for a rejected purchase without logging the response", async () => {
    const limited = new Response(JSON.stringify({ error: { message: "fixture-key" } }), { status: 429, headers: { "retry-after": "60" } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reply({ data: quote })).mockResolvedValueOnce(limited));
    const result = await createRoboticvnProvider("fixture-key").fulfillOrder(input);
    expect(result.retryAfterSeconds).toBe(60);
    expect(JSON.stringify(result)).not.toContain("fixture-key");
  });
  it("rejects a checkpoint belonging to another product before requesting", async () => {
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    await expect(createRoboticvnProvider("fixture-key").fulfillOrder({ ...input, checkpoint: { ...checkpoint, variantId: "variant_wrong" } })).rejects.toThrow("CHECKPOINT_MISMATCH");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("does not deliver credentials from an unrelated order", async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply({ data: { ...order, id: "order_other" } })); vi.stubGlobal("fetch", fetchMock);
    await expect(createRoboticvnProvider("fixture-key").fulfillOrder({ ...input, checkpoint })).rejects.toThrow("ORDER_MISMATCH");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("RoboticVN transport and wallet", () => {
  it.each(["http://api.roboticvn.com", "https://evil.example", "https://api.roboticvn.com:444", "https://user:password@api.roboticvn.com", "https://api.roboticvn.com/path"]) ("rejects unsafe base %s", base => {
    expect(() => roboticvnUrl("/api/v2/me", base)).toThrow();
  });
  it("sends authentication only in headers and refuses redirects", async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply({ data: { vnd: 123, usd: 2 } })); vi.stubGlobal("fetch", fetchMock);
    expect(roboticvnBalance(await createRoboticvnClient("fixture-key")("/api/v2/wallet/balance"))).toBe(123);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: "error", headers: { "x-api-key": "fixture-key" } });
  });
  it.each([null, "123", -1, undefined])("does not silently turn invalid VND balance into zero", vnd => {
    expect(() => roboticvnBalance({ data: { vnd, usd: 123 } })).toThrow();
  });
});
function checkpointWithoutTime() { const { startedAt: _startedAt, ...rest } = checkpoint; void _startedAt; return rest; }

describe("RoboticVN order lookup check", () => {
  const items = [{ id: "item_123", variant_id: "variant_123", product_id: "prod_123", quantity: 1 }];
  const check = (order: Record<string, unknown>, list: Record<string, unknown>[] = items) => orderMismatch(order, list, "order_123", "prod_123", "variant_123", 1);

  it("accepts harmless format differences", () => {
    expect(check({ id: "order_123", currency_code: "VND" })).toEqual([]);
    expect(check({ order_id: "order_123" }, [{ id: "item_123", variant_id: "variant_123", quantity: "1" }])).toEqual([]);
    expect(check({ id: "order_123" }, [{ id: "item_123", variant_id: "variant_123" }])).toEqual([]);
    expect(check({ id: "order_123" }, [{ id: "item_123", variant_id: "variant_123", qty: 1 }])).toEqual([]);
  });

  it("names every field that points at a different purchase", () => {
    expect(check({ id: "order_999", currency_code: "usd" }, [{ variant_id: "other", product_id: "prod_9", quantity: 2 }]))
      .toEqual(["id", "variant_id", "product_id", "quantity=2", "currency_code"]);
    expect(check({ id: "order_123" }, [])).toEqual(["items", "variant_id"]);
  });
});
