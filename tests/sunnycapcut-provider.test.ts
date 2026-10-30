import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const input = {
  orderId: "order-id",
  orderCode: "DH-SUNNYCAPCUT-001",
  shopProductId: "shop-product-id",
  providerProductId: "provider-product-id",
  providerCode: "SUNNYCAPCUT",
  externalProductId: "64f0c0f2b90c2b4c5a123456",
  productName: "Bảo Thắng product",
  sellPrice: 50_000,
  costPrice: 30_000,
  customerName: "Customer",
  customerContact: "customer@example.com",
  idempotencyKey: "fulfillment:order-id",
};

describe("sunnycapcutProvider", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("SUNNYCAPCUT_API_KEY", "test-key");
    vi.stubEnv("CANBOSO_API_KEY", "different-source-key");
    vi.stubEnv("SUNNYCAPCUT_API_BASE_URL", "https://canboso.com");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uses Buyer API v2 and reads the nested purchase response", async () => {
    const fetchMock = vi.fn(async (
      _request: string | URL | Request,
      _init?: RequestInit,
    ) => {
      void _request;
      void _init;
      return new Response(JSON.stringify({
        success: true,
        order: {
          orderCode: "ORDER1A2B3C4D5E",
          status: "completed",
          productType: "account",
        },
        payment: {
          amount: 30_000,
          balance: 120_000,
          currency: "VND",
        },
        delivery: {
          accounts: [{
            user: "account@example.com",
            password: "secret",
            verifyEmail: "recovery@example.com",
          }],
        },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    const { sunnycapcutProvider } = await import(
      "@/lib/product-providers/sunnycapcut-provider"
    );

    const result = await sunnycapcutProvider.fulfillOrder(input);
    const [url, init] = fetchMock.mock.calls[0];

    expect(String(url)).toBe("https://canboso.com/api/v2/telegram-buyer/purchase");
    expect(init?.headers).toMatchObject({
      Accept: "application/json",
      "Idempotency-Key": "fulfillment:order-id",
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      key: "test-key",
      product_id: "64f0c0f2b90c2b4c5a123456",
      quantity: 1,
      customer_email: "customer@example.com",
    });
    expect(result).toMatchObject({
      success: true,
      providerOrderId: "ORDER1A2B3C4D5E",
      deliveryData: {
        type: "SUNNYCAPCUT_ACCOUNT",
        content: "account@example.com|secret|recovery@example.com",
      },
    });
  });

  it("honors the provider Retry-After value", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      success: false,
      code: "RATE_LIMITED",
      message: "Too many requests",
      rateLimit: { retryAfter: 300 },
    }), {
      status: 429,
      headers: { "Content-Type": "application/json", "Retry-After": "300" },
    })));
    const { sunnycapcutProvider } = await import(
      "@/lib/product-providers/sunnycapcut-provider"
    );

    await expect(sunnycapcutProvider.fulfillOrder(input)).resolves.toMatchObject({
      success: false,
      errorCode: "RATE_LIMITED",
      retryAfterSeconds: 300,
    });
  });

  it("quarantines an accepted purchase without delivery credentials", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      success: true,
      order: { orderCode: "ORDER1A2B3C4D5E", status: "completed" },
      delivery: { accounts: [] },
    }), { status: 200, headers: { "Content-Type": "application/json" } })));
    const { sunnycapcutProvider } = await import(
      "@/lib/product-providers/sunnycapcut-provider"
    );

    await expect(sunnycapcutProvider.fulfillOrder(input)).rejects.toThrow(
      "cần đối soát",
    );
  });
});
