import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  verify: vi.fn(),
  process: vi.fn(),
}));

vi.mock("@/lib/payments/payos-service", () => ({ verifyPayOSWebhook: mocks.verify }));
vi.mock("@/lib/services/payment-processing-service", () => ({ confirmPaymentAndCreateFulfillmentJob: mocks.process }));

describe("payOS webhook boundary", () => {
  beforeEach(() => vi.clearAllMocks());

  it("does not enter database processing when signature verification fails", async () => {
    mocks.verify.mockRejectedValue(new Error("bad signature"));
    const { POST } = await import("@/app/api/webhooks/payment/payos/route");
    const body = JSON.stringify({ signature: "invalid", data: {} });
    const response = await POST(new Request("http://localhost/api/webhooks/payment/payos", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": String(Buffer.byteLength(body)) },
      body,
    }));
    expect(response.status).toBe(400);
    expect(mocks.process).not.toHaveBeenCalled();
  });

  it("rejects oversized bodies before verification", async () => {
    const { POST } = await import("@/app/api/webhooks/payment/payos/route");
    const response = await POST(new Request("http://localhost/api/webhooks/payment/payos", {
      method: "POST",
      headers: { "content-length": String(65 * 1024) },
      body: "{}",
    }));
    expect(response.status).toBe(413);
    expect(mocks.verify).not.toHaveBeenCalled();
  });
});
