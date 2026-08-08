import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const input = {
  orderId: "order-id",
  orderCode: "DH-VIOTP-001",
  shopProductId: "shop-product-id",
  providerProductId: "provider-product-id",
  providerCode: "VIOTP",
  externalProductId: "7",
  productName: "Thuê SIM Facebook - Việt Nam",
  sellPrice: 20_800,
  costPrice: 800,
  customerName: "Customer",
  customerContact: "customer@example.com",
  idempotencyKey: "job-idempotency-key",
};

describe("viotpProvider", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("VIOTP_API_TOKEN", "test-token");
    vi.stubEnv("VIOTP_API_BASE_URL", "https://api.viotp.com");
    vi.stubEnv("VIOTP_API_ENABLED", "true");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("rents only a Vietnam number and returns a resumable checkpoint", async () => {
    const fetchMock = vi.fn(async (_input: string | URL | Request) => {
      void _input;
      return new Response(JSON.stringify({
        status_code: 200,
        success: true,
        message: "successful",
        data: {
          phone_number: "987654321",
          re_phone_number: "84987654321",
          countryISO: "VN",
          countryCode: "84",
          balance: 50_000,
          request_id: "122314",
        },
      }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const { viotpProvider } = await import(
      "@/lib/product-providers/viotp-provider"
    );

    const result = await viotpProvider.fulfillOrder(input);
    const endpoint = new URL(String(fetchMock.mock.calls[0][0]));

    expect(endpoint.pathname).toBe("/request/getv2");
    expect(endpoint.searchParams.get("country")).toBe("vn");
    expect(endpoint.searchParams.get("network")).toBe(
      "MOBIFONE|VINAPHONE|VIETTEL|VIETNAMOBILE|ITELECOM|WINTEL",
    );
    expect(endpoint.searchParams.get("network")).not.toMatch(
      /UNITEL|ETL|BEELINE|LAOTEL/,
    );
    expect(result).toMatchObject({
      success: true,
      providerOrderId: "122314",
      pending: {
        checkpoint: {
          provider: "VIOTP",
          requestId: "122314",
          phoneNumber: "0987654321",
          countryISO: "VN",
        },
        progressData: {
          type: "VIOTP_WAITING",
          content: "0987654321",
        },
      },
    });
  });

  it("resumes the existing session instead of renting another number", async () => {
    const fetchMock = vi.fn(async (_input: string | URL | Request) => {
      void _input;
      return new Response(JSON.stringify({
        status_code: 200,
        success: true,
        message: "successful",
        data: {
          ID: 58098,
          ServiceID: 7,
          ServiceName: "Facebook",
          Status: 1,
          Price: 800,
          Phone: "987654321",
          PhoneOriginal: "0987654321",
          SmsContent: "Ma xac thuc cua ban la 486460",
          Code: "486460",
          IsSound: false,
          CountryISO: "VN",
          CountryCode: "84",
        },
      }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const { viotpProvider } = await import(
      "@/lib/product-providers/viotp-provider"
    );

    const result = await viotpProvider.fulfillOrder({
      ...input,
      checkpoint: {
        provider: "VIOTP",
        requestId: "122314",
        phoneNumber: "0987654321",
        serviceId: "7",
        serviceName: input.productName,
        countryISO: "VN",
        countryCode: "84",
        rentedAt: new Date().toISOString(),
      },
    });
    const endpoint = new URL(String(fetchMock.mock.calls[0][0]));

    expect(endpoint.pathname).toBe("/session/getv2");
    expect(endpoint.searchParams.get("requestId")).toBe("122314");
    expect(result).toMatchObject({
      success: true,
      providerOrderId: "122314",
      deliveryData: {
        type: "VIOTP_OTP",
      },
    });
    expect(result.deliveryData?.content).toContain("0987654321");
    expect(result.deliveryData?.content).toContain("486460");
  });

  it("quarantines any non-Vietnam number returned by the provider", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      status_code: 200,
      success: true,
      data: {
        phone_number: "2098765432",
        re_phone_number: "8562098765432",
        countryISO: "LA",
        countryCode: "856",
        request_id: "la-session",
      },
    }), { status: 200 })));
    const { viotpProvider } = await import(
      "@/lib/product-providers/viotp-provider"
    );

    await expect(viotpProvider.fulfillOrder(input)).rejects.toThrow(
      "không phải Việt Nam",
    );
  });
});
