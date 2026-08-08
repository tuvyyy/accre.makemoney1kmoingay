import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const input = {
  orderId: "order-id",
  orderCode: "DH-HIT-MEOW-001",
  shopProductId: "shop-product-id",
  providerProductId: "provider-product-id",
  providerCode: "HIT_MEOW",
  externalProductId: "64f0c0f2b90c2b4c5a123456",
  productName: "Hit Meow product",
  sellPrice: 50_000,
  costPrice: 30_000,
  customerName: "Customer",
  customerContact: "customer@example.com",
  idempotencyKey: "job-idempotency-key",
};

describe("hitMeowProvider", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("HIT_MEOW_API_KEY", "test-key");
    vi.stubEnv("HIT_MEOW_API_BASE_URL", "https://canboso.com");
    vi.stubEnv("HIT_MEOW_API_ENABLED", "true");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uses API v2 with idempotency and returns delivered credentials", async () => {
    const fetchMock = vi.fn(async (
      _request: string | URL | Request,
      _init?: RequestInit,
    ) => {
      void _request;
      void _init;
      return new Response(JSON.stringify({
        success: true,
        orderCode: "ORDER1A2B3C4D5E",
        deliveredAccounts: [{
          user: "account@example.com",
          password: "secret",
          verifyEmail: "recovery@example.com",
        }],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    },
    );
    vi.stubGlobal("fetch", fetchMock);
    const { hitMeowProvider } = await import(
      "@/lib/product-providers/hit-meow-provider"
    );

    const result = await hitMeowProvider.fulfillOrder(input);
    const [url, init] = fetchMock.mock.calls[0];

    expect(String(url)).toContain("/api/v2/telegram-buyer/purchase");
    expect(init?.headers).toMatchObject({
      "Idempotency-Key": "job-idempotency-key",
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      key: "test-key",
      product_id: "64f0c0f2b90c2b4c5a123456",
      quantity: 1,
    });
    expect(result).toMatchObject({
      success: true,
      providerOrderId: "ORDER1A2B3C4D5E",
      deliveryData: {
        type: "HIT_MEOW_ACCOUNT",
        content: "account@example.com|secret|recovery@example.com",
      },
    });
  });

  it("returns insufficient balance as a safe provider rejection", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      new Response(JSON.stringify({
        success: false,
        message: "Wallet balance is not enough",
      }), { status: 400, headers: { "Content-Type": "application/json" } }),
    ));
    const { hitMeowProvider } = await import(
      "@/lib/product-providers/hit-meow-provider"
    );

    await expect(hitMeowProvider.fulfillOrder(input)).resolves.toMatchObject({
      success: false,
      errorMessage: "Wallet balance is not enough",
    });
  });

  it("quarantines an accepted response without delivery data", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      new Response(JSON.stringify({
        success: true,
        orderCode: "ORDER1A2B3C4D5E",
      }), { status: 200, headers: { "Content-Type": "application/json" } }),
    ));
    const { hitMeowProvider } = await import(
      "@/lib/product-providers/hit-meow-provider"
    );

    await expect(hitMeowProvider.fulfillOrder(input)).rejects.toThrow(
      "cần đối soát",
    );
  });
});
