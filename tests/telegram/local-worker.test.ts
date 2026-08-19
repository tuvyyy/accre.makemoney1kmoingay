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
    expect(worker).toContain("productPromotionIntervalMs");
  });

  it("falls back to bounded endpoint workers when the pooler pre-check fails", () => {
    expect(worker).toContain("pending = { fulfillment: true, notification: true, payment: true }");
    expect(worker).toContain("using bounded fallback");
    expect(worker).toContain("Date.now() - lastPrecheckWarningAt > 30_000");
  });
});
