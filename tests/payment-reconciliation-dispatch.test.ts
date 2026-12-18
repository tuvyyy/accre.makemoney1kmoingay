import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  reconcile: vi.fn(),
  fulfill: vi.fn(),
  notify: vi.fn(),
}));
vi.mock("@/lib/payments/payos-service", () => ({ reconcilePayOSPaymentForOrder: mocks.reconcile }));
vi.mock("@/lib/services/fulfillment-follow-through", () => ({ processFulfillmentJobUntilSettled: mocks.fulfill }));
vi.mock("@/lib/telegram/notifications", () => ({ processTelegramNotificationBatch: mocks.notify }));

import { reconcileAndDispatchPayOSPayment } from "@/lib/services/payment-reconciliation-service";

describe("authenticated payment reconciliation dispatch", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("fulfills and sends delivery after the authenticated payment is committed", async () => {
    const calls: string[] = [];
    const result = { ok: true, status: "MATCHED", orderCode: "DH123456", fulfillmentJob: { id: "job-1" } };
    mocks.reconcile.mockImplementation(async () => { calls.push("payment"); return result; });
    mocks.fulfill.mockImplementation(async () => { calls.push("fulfillment"); });
    mocks.notify.mockImplementation(async () => { calls.push("delivery"); });

    await expect(reconcileAndDispatchPayOSPayment("DH123456")).resolves.toBe(result);
    expect(calls).toEqual(["payment", "fulfillment", "delivery"]);
    expect(mocks.fulfill).toHaveBeenCalledWith("job-1", "PAYMENT_RECONCILIATION_KICK");
    expect(mocks.notify).toHaveBeenCalledWith(10, {}, "DH123456");
  });

  it.each(["PENDING", "PAYMENT_REVIEW", "DUPLICATE"])("does not dispatch %s payments", async (status) => {
    mocks.reconcile.mockResolvedValue({ ok: true, status });
    await reconcileAndDispatchPayOSPayment("DH123456");
    expect(mocks.fulfill).not.toHaveBeenCalled();
    expect(mocks.notify).not.toHaveBeenCalled();
  });

  it("does not dispatch if authentication or reconciliation fails", async () => {
    mocks.reconcile.mockRejectedValue(new Error("PayOS unavailable"));
    await expect(reconcileAndDispatchPayOSPayment("DH123456")).rejects.toThrow("PayOS unavailable");
    expect(mocks.fulfill).not.toHaveBeenCalled();
    expect(mocks.notify).not.toHaveBeenCalled();
  });

  it("preserves the committed payment and drains notifications if fulfillment throws", async () => {
    const result = { ok: true, status: "MATCHED", orderCode: "DH123456", fulfillmentJob: { id: "job-1" } };
    mocks.reconcile.mockResolvedValue(result);
    mocks.fulfill.mockRejectedValue(new Error("Worker unavailable"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(reconcileAndDispatchPayOSPayment("DH123456")).resolves.toBe(result);
    expect(mocks.notify).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});
