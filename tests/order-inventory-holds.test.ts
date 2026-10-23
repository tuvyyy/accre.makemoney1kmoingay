import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const checkout = read("lib/db.ts");
const holdService = read("lib/services/order-inventory-reservation.ts");
const expirationService = read("lib/services/order-expiration-service.ts");
const expirationWorker = read("lib/services/order-expiration-worker.ts");
const expirationRoute = read("app/api/cron/expire-order-holds/route.ts");
const sourceChangeRoute = read("app/api/admin/orders/[code]/route.ts");
const manualDeliveryRoute = read("app/api/admin/orders/[code]/delivery/route.ts");
const worker = read("scripts/local-fulfillment-worker.mjs");

describe("order inventory holds", () => {
  it("holds one local item in the order creation transaction", () => {
    const orderInsert = checkout.indexOf("insert into private.orders", checkout.indexOf("export async function createOrder"));
    const reserve = checkout.indexOf("reserveLocalInventoryForOrder", orderInsert);
    const transactionReturn = checkout.indexOf("return { order: normalizeOrder(order), accessToken }", reserve);
    expect(orderInsert).toBeGreaterThan(-1);
    expect(reserve).toBeGreaterThan(orderInsert);
    expect(reserve).toBeLessThan(transactionReturn);
    expect(checkout).toContain("ORDER_PAYMENT_HOLD_TTL_SECONDS");
    expect(holdService).toContain("for update skip locked");
    expect(holdService).toContain("reserved_order_id = ${input.orderId}");
    expect(holdService).toContain("LOCAL_INVENTORY_OUT_OF_STOCK");
  });

  it("releases only an undelivered reservation and restores stock atomically", () => {
    expect(holdService).toContain("where reserved_order_id = ${input.orderId} and status = 'RESERVED'");
    expect(holdService).toContain("set status = 'AVAILABLE', reserved_order_id = null, reserved_at = null");
    expect(holdService).toContain("refreshLocalInventoryTelegramStock");
    expect(holdService).not.toMatch(/status\s*=\s*'DELIVERED'[\s\S]{0,200}set status = 'AVAILABLE'/);
  });

  it("expires all abandoned checkouts but verifies PayOS before releasing", () => {
    expect(expirationService).toContain("payment_expires_at <= now()");
    expect(expirationService).toContain("releaseVoucherForOrderInTransaction");
    expect(expirationService).toContain("releaseLocalInventoryForOrder");
    expect(expirationWorker).toContain("reconcileAndDispatchPayOSPayment");
    expect(expirationWorker.indexOf("reconcileAndDispatchPayOSPayment"))
      .toBeLessThan(expirationWorker.indexOf("expireUnpaidOrder(order.order_code"));
    expect(expirationWorker).toContain("Never release a PayOS order when the authoritative remote check fails");
    expect(expirationRoute).toContain("requireCronSecret(request)");
    expect(worker).toContain("/api/cron/expire-order-holds");
  });

  it("moves a hold atomically when admin changes source", () => {
    const release = sourceChangeRoute.indexOf("releaseLocalInventoryForOrder(tx");
    const reserve = sourceChangeRoute.indexOf("reserveLocalInventoryForOrder(tx", release);
    const orderUpdate = sourceChangeRoute.indexOf("update private.orders set", reserve);
    expect(release).toBeGreaterThan(-1);
    expect(reserve).toBeGreaterThan(release);
    expect(orderUpdate).toBeGreaterThan(reserve);
    expect(sourceChangeRoute).toContain("LOCAL_INVENTORY_OUT_OF_STOCK");
  });

  it("keeps old job history and creates a fresh idempotent job for the new source", () => {
    expect(sourceChangeRoute).toContain("this job remains as source history");
    expect(sourceChangeRoute).toContain("randomUUID()");
    expect(sourceChangeRoute).toContain("insert into private.fulfillment_jobs");
    const sourceCancellation = sourceChangeRoute.slice(
      sourceChangeRoute.indexOf("this job remains as source history") - 400,
      sourceChangeRoute.indexOf("if (orderIsPaid", sourceChangeRoute.indexOf("this job remains as source history")),
    );
    expect(sourceCancellation).not.toContain("provider_code = ${nextSource.provider_code}");
    expect(sourceCancellation).not.toContain("idempotency_key =");
  });

  it("releases held stock when admin delivers manually", () => {
    const release = manualDeliveryRoute.indexOf("releaseLocalInventoryForOrder");
    const delivered = manualDeliveryRoute.indexOf("update private.orders set status = 'DA_GIAO_HANG'");
    expect(release).toBeGreaterThan(-1);
    expect(release).toBeLessThan(delivered);
  });
});
