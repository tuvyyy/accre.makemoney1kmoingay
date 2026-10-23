import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ sql: Object.assign(vi.fn(), { json: vi.fn() }), transaction: vi.fn(), get: vi.fn(), cancel: vi.fn(), expire: vi.fn() }));
vi.mock("@/lib/database", () => ({ database: () => mocks.sql, withTransaction: mocks.transaction }));
vi.mock("@/lib/payments/payos-client", () => ({ getPayOSClient: () => ({ paymentRequests: { get: mocks.get, cancel: mocks.cancel } }) }));
vi.mock("@/lib/services/order-expiration-service", () => ({ expireUnpaidOrder: mocks.expire }));
import { reconcilePayOSPaymentForOrder } from "@/lib/payments/payos-service";

describe("PayOS authoritative expiry", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.sql.mockResolvedValue([{ order_code: "expired", status: "CHO_THANH_TOAN", payment_status: "PENDING",
      payos_order_code: 123, payment_expires_at: "2020-01-01T00:00:00Z" }]);
    mocks.expire.mockResolvedValue({ ok: true, status: "EXPIRED" });
  });
  it("cancels remotely before releasing a pending unpaid order", async () => {
    const calls: string[] = [];
    mocks.get.mockResolvedValue({ status: "PENDING" });
    mocks.cancel.mockImplementation(async () => { calls.push("remote"); return { status: "CANCELLED" }; });
    mocks.expire.mockImplementation(async () => { calls.push("local"); return { ok: true, status: "EXPIRED" }; });
    expect((await reconcilePayOSPaymentForOrder("expired")).status).toBe("EXPIRED");
    expect(calls).toEqual(["remote", "local"]);
  });
  it("does not release when remote cancellation and recheck fail", async () => {
    mocks.get.mockResolvedValueOnce({ status: "PENDING" }).mockRejectedValueOnce(new Error("unavailable"));
    mocks.cancel.mockRejectedValue(new Error("unavailable"));
    await expect(reconcilePayOSPaymentForOrder("expired")).rejects.toThrow("unavailable");
    expect(mocks.expire).not.toHaveBeenCalled();
  });
  it("does not release while PayOS still reports pending after a cancellation race", async () => {
    mocks.get.mockResolvedValue({ status: "PENDING", amountPaid: 0 });
    mocks.cancel.mockRejectedValue(new Error("conflict"));
    expect((await reconcilePayOSPaymentForOrder("expired")).status).toBe("PENDING");
    expect(mocks.expire).not.toHaveBeenCalled();
  });
  it("expires an already remotely cancelled link without cancelling it twice", async () => {
    mocks.get.mockResolvedValue({ status: "CANCELLED" });
    expect((await reconcilePayOSPaymentForOrder("expired")).status).toBe("EXPIRED");
    expect(mocks.cancel).not.toHaveBeenCalled();
  });
  it("processes a payment racing cancellation instead of expiring it", async () => {
    mocks.get.mockResolvedValue({ status: "PENDING" });
    mocks.cancel.mockResolvedValue({ status: "PAID", orderCode: 123, amountPaid: 1000, id: "payment-link", transactions: [] });
    mocks.sql.mockResolvedValueOnce([{ order_code: "expired", status: "CHO_THANH_TOAN", payos_order_code: 123,
      payment_expires_at: "2020-01-01T00:00:00Z" }]).mockResolvedValueOnce([{ id: "receipt" }]);
    mocks.transaction.mockResolvedValue({ ok: true, status: "MATCHED", orderCode: "expired" });
    expect((await reconcilePayOSPaymentForOrder("expired")).status).toBe("MATCHED");
    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.expire).not.toHaveBeenCalled();
  });
});
