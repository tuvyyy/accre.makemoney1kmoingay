import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ orders: vi.fn(), expire: vi.fn(), reconcile: vi.fn() }));
vi.mock("@/lib/services/order-expiration-service", () => ({ getExpiredPendingOrders: mocks.orders, expireUnpaidOrder: mocks.expire }));
vi.mock("@/lib/services/payment-reconciliation-service", () => ({ reconcileAndDispatchPayOSPayment: mocks.reconcile }));
import { processExpiredOrderHolds } from "@/lib/services/order-expiration-worker";

describe("order expiration worker", () => {
  beforeEach(() => { vi.resetAllMocks(); });
  it("checks authoritative PayOS state and dispatches a payment arriving at the deadline", async () => {
    mocks.orders.mockResolvedValue([{ order_code: "paid", payos_order_code: 123 }]);
    mocks.reconcile.mockResolvedValue({ ok: true, status: "MATCHED" });
    const result = await processExpiredOrderHolds(5);
    expect(mocks.reconcile).toHaveBeenCalledWith("paid");
    expect(mocks.expire).not.toHaveBeenCalled();
    expect(result).toMatchObject({ checked: 1, expired: 0, matched: 1 });
  });
  it("keeps the reservation when PayOS cannot confirm expiry, and continues other orders", async () => {
    mocks.orders.mockResolvedValue([{ order_code: "unavailable", payos_order_code: 123 }, { order_code: "no-link", payos_order_code: null }]);
    mocks.reconcile.mockRejectedValue(new Error("timeout"));
    mocks.expire.mockResolvedValue({ ok: true, status: "EXPIRED" });
    expect(await processExpiredOrderHolds()).toMatchObject({ checked: 2, expired: 1, results: [
      { orderCode: "unavailable", ok: false, status: "CHECK_FAILED" },
      { orderCode: "no-link", ok: true, status: "EXPIRED" },
    ] });
    expect(mocks.expire).toHaveBeenCalledExactlyOnceWith("no-link", expect.any(Object));
  });
});
