import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("PayOS payment expiration", () => {
  it("persists a server-side three-minute deadline", () => {
    const migration = read("supabase/migrations/050_payos_payment_expiration.sql");
    const service = read("lib/payments/payos-service.ts");
    const policy = read("lib/order-expiration-policy.ts");
    const checkout = read("lib/db.ts");

    expect(migration).toContain("payment_expires_at timestamptz");
    expect(migration).toContain("interval '3 minutes'");
    expect(policy).toContain("ORDER_PAYMENT_HOLD_TTL_SECONDS = 180");
    expect(service).toContain("PAYOS_PAYMENT_TTL_SECONDS = ORDER_PAYMENT_HOLD_TTL_SECONDS");
    expect(checkout).toContain("ORDER_PAYMENT_HOLD_TTL_SECONDS");
    expect(service).toContain("payment_expires_at = coalesce(payment_expires_at");
  });

  it("cancels remotely before finalizing an unpaid order locally", () => {
    const service = read("lib/payments/payos-service.ts");
    const expiration = read("lib/services/order-expiration-service.ts");
    const remoteCancel = service.indexOf("paymentRequests.cancel(");
    const localFinalizeCall = service.indexOf("return markExpiredPayOSOrder", remoteCancel);

    expect(remoteCancel).toBeGreaterThan(-1);
    expect(localFinalizeCall).toBeGreaterThan(remoteCancel);
    expect(expiration).toContain("set status = 'DA_HUY', payment_status = 'CANCELLED'");
    expect(service).toContain('if (payment.status === "PAID")');
    expect(expiration).toContain("releaseVoucherForOrderInTransaction");
    expect(expiration).toContain("releaseLocalInventoryForOrder");
    expect(expiration).toContain("PAYMENT_LINK_EXPIRED");
  });

  it("keeps the local worker checking expired Telegram orders", () => {
    const worker = read("scripts/local-fulfillment-worker.mjs");
    expect(worker).toContain("paymentReconciliationIntervalMs = 5_000");
    expect(worker).toContain("target_order.payment_expires_at <= now()");
  });
});
