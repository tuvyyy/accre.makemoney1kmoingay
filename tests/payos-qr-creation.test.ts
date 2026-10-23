import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ sql: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/database", () => ({ database: () => mocks.sql, withTransaction: vi.fn() }));
vi.mock("@/lib/env", () => ({ env: { paymentProvider: "PAYOS", appUrl: "https://example.com" } }));
vi.mock("@/lib/payments/payos-client", () => ({ getPayOSClient: () => ({ paymentRequests: { create: mocks.create } }) }));
import { createPayOSPaymentForOrder } from "@/lib/payments/payos-service";
import { paymentDescriptionForOrder } from "@/lib/payments/payment-description";

describe("PayOS QR creation latency and quantities", () => {
  beforeEach(() => { vi.resetAllMocks(); });
  const order = { id: "order", order_code: "DH202610190001", product_name: "Product", quantity: 3,
    sell_price: 165000, status: "CHO_THANH_TOAN", payos_order_code: null, payos_checkout_url: null,
    payment_expires_at: "2100-01-01T00:00:00Z" };
  it("sends the real quantity and total with a bounded request and no hidden automatic retries", async () => {
    mocks.sql.mockResolvedValueOnce([order]).mockResolvedValueOnce([order]);
    mocks.create.mockResolvedValue({ checkoutUrl: "https://pay.payos.vn/demo", qrCode: "QR", paymentLinkId: "link" });
    const payment = await createPayOSPaymentForOrder(order.order_code);
    expect(payment.amount).toBe(165000);
    expect(mocks.create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ amount: 165000,
      description: paymentDescriptionForOrder(order.id),
      expiredAt: Math.floor(new Date(order.payment_expires_at).getTime() / 1000),
      items: [{ name: "Product", price: 55000, quantity: 3 }],
    }), { timeout: 12000, maxRetries: 0 });
  });
  it("reuses an existing QR without contacting PayOS again", async () => {
    mocks.sql.mockResolvedValueOnce([{ ...order, payos_order_code: 123, payos_checkout_url: "https://pay.payos.vn/demo", payos_qr_code: "QR" }]);
    expect((await createPayOSPaymentForOrder(order.order_code)).qrCode).toBe("QR");
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("returns a provider timeout after one attempt without creating or charging another order", async () => {
    mocks.sql.mockResolvedValueOnce([order]);
    mocks.create.mockRejectedValue(new Error("PayOS request timed out"));
    await expect(createPayOSPaymentForOrder(order.order_code)).rejects.toThrow("timed out");
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(mocks.sql).toHaveBeenCalledOnce();
  });
});
