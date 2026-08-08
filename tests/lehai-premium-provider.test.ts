import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const input = {
  orderId: "order-id",
  orderCode: "DH-LEHAI-001",
  shopProductId: "shop-product-id",
  providerProductId: "provider-product-id",
  providerCode: "LEHAI_PREMIUM",
  externalProductId: "sale_link18mgemini",
  productName: "LeHai Premium product",
  sellPrice: 55_000,
  costPrice: 35_000,
  customerName: "Customer",
  customerContact: "customer@example.com",
  idempotencyKey: "fulfillment:order-id",
};

describe("lehaiPremiumProvider", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("LEHAI_PREMIUM_API_KEY", "test-key");
    vi.stubEnv("LEHAI_PREMIUM_API_BASE_URL", "https://api.lehaipremium.me");
    vi.stubEnv("LEHAI_PREMIUM_API_ENABLED", "true");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uses header authentication, body idempotency, and returns delivery data", async () => {
    const fetchMock = vi.fn(async (
      _request: string | URL | Request,
      _init?: RequestInit,
    ) => {
      void _request;
      void _init;
      return new Response(JSON.stringify({
        success: true,
        orderCode: "ord_lehai_001",
        walletCurrency: "VND",
        amount: 35_000,
        balance: 0,
        deliveredAccounts: [{
          user: "account@example.com",
          password: "secret",
          verifyEmail: "recovery@example.com",
        }],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    const { lehaiPremiumProvider } = await import(
      "@/lib/product-providers/lehai-premium-provider"
    );

    const result = await lehaiPremiumProvider.fulfillOrder(input);
    const [url, init] = fetchMock.mock.calls[0];

    expect(String(url)).toBe("https://api.lehaipremium.me/api/telegram-buyer/purchase");
    expect(init?.headers).toMatchObject({ "X-API-Key": "test-key" });
    expect(JSON.parse(String(init?.body))).toEqual({
      product_id: "sale_link18mgemini",
      quantity: 1,
      idempotency_key: "fulfillment:order-id",
      customer_email: "customer@example.com",
    });
    expect(result).toMatchObject({
      success: true,
      providerOrderId: "ord_lehai_001",
      deliveryData: {
        type: "LEHAI_PREMIUM_ACCOUNT",
        content: "account@example.com|secret|recovery@example.com",
      },
    });
  });

  it("maps insufficient balance to the manual-delivery safety path", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      new Response(JSON.stringify({
        detail: "insufficient balance",
        errorCode: "INSUFFICIENT_BALANCE",
      }), { status: 409, headers: { "Content-Type": "application/json" } }),
    ));
    const { lehaiPremiumProvider } = await import(
      "@/lib/product-providers/lehai-premium-provider"
    );

    await expect(lehaiPremiumProvider.fulfillOrder(input)).resolves.toMatchObject({
      success: false,
      errorCode: "INSUFFICIENT_PROVIDER_BALANCE",
    });
  });

  it("does not expose the API key in the JSON request body", async () => {
    const fetchMock = vi.fn(async (
      _request: string | URL | Request,
      _init?: RequestInit,
    ) => {
      void _request;
      void _init;
      return new Response(JSON.stringify({
        detail: "membership required",
        errorCode: "CHANNEL_MEMBERSHIP_REQUIRED",
      }), { status: 403, headers: { "Content-Type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    const { lehaiPremiumProvider } = await import(
      "@/lib/product-providers/lehai-premium-provider"
    );

    await lehaiPremiumProvider.fulfillOrder(input);
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body).not.toHaveProperty("key");
    expect(body).not.toHaveProperty("api_key");
  });
});
