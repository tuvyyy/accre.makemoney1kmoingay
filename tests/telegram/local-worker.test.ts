import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const worker = readFileSync(resolve(process.cwd(), "scripts/local-fulfillment-worker.mjs"), "utf8");

describe("local Telegram commerce worker", () => {
  it("continues local inventory fulfillment when provider fulfillment is disabled", () => {
    expect(worker).toContain("provider_code = 'LOCAL_INVENTORY'");
    expect(worker).not.toMatch(/if\s*\(\s*!providerFulfillmentEnabled\s*\)\s*process\.exit/);
  });

  it("reconciles Telegram payments and drains fulfillment plus notifications", () => {
    expect(worker).toContain("private.fulfillment_jobs");
    expect(worker).toContain("private.notification_deliveries");
    expect(worker).toContain("private.telegram_order_links");
    expect(worker).toContain("/api/cron/reconcile-telegram-payments");
    expect(worker).toContain("paymentReconciliationIntervalMs = 5_000");
    expect(worker).toContain("/api/cron/process-fulfillment-jobs");
    expect(worker).toContain("/api/cron/telegram-notifications");
    expect(worker).toContain("/api/cron/telegram-product-promotions");
    expect(worker).toContain("/api/cron/expire-order-holds");
    expect(worker).toContain("/api/cron/admin-alerts");
    expect(worker).toContain("expirationIntervalMs = 5_000");
    expect(worker).toContain("productPromotionIntervalMs");
    expect(worker).toContain("adminAlertIntervalMs = 30_000");
  });

  it("pauses endpoint workers when the shared database pre-check fails", () => {
    expect(worker).toContain("const retryDelayMs = tenantMissing ? 5 * 60_000 : 30_000");
    expect(worker).toContain("databaseRetryAfter = Date.now() + retryDelayMs");
    expect(worker).toContain("Local worker paused");
    expect(worker).not.toContain("pending = { fulfillment: true, notification: true, payment: true }");
    expect(worker).toContain("Date.now() - lastPrecheckWarningAt > retryDelayMs");
  });
});
