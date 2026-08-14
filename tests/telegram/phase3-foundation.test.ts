import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

describe("Telegram Phase 3 outbox foundation", () => {
  const migration = read("supabase/migrations/041_telegram_notifications.sql");

  it("uses unique event dedupe keys and unique recipient deliveries", () => {
    expect(migration).toContain("dedupe_key text not null unique");
    expect(migration).toContain("unique (event_id, chat_id)");
  });

  it("creates one out-of-stock event only when normalized state changes", () => {
    expect(migration).toContain("if previous_state = product.stock_state then");
    expect(migration).toContain("when 'AVAILABLE' then 'PRODUCT_BACK_IN_STOCK'");
    expect(migration).toContain("else 'PRODUCT_OUT_OF_STOCK'");
  });

  it("does not convert API disabled or unknown provider data into stock flips", () => {
    expect(migration).toContain("raw_data->>'api_enabled', 'true')) = 'false' then null");
    expect(migration).toContain("else null");
    expect(migration).not.toContain("health_status = 'FAIL' then 'OUT_OF_STOCK'");
  });

  it("creates back-in-stock only after OUT_OF_STOCK to AVAILABLE", () => {
    expect(migration).toContain("transition_seq = transition_seq + 1");
    expect(migration).toContain("'stock:' || product.shop_product_id || ':' || next_sequence");
  });

  it("excludes disabled and blocked users from subscription deliveries", () => {
    expect(migration).toContain("telegram_user.notifications_enabled");
    expect(migration).toContain("not telegram_user.is_blocked");
  });

  it("captures order transitions without calling Telegram from payment or fulfillment", () => {
    expect(migration).toContain("orders_capture_telegram_notification");
    expect(migration).toContain("PAYMENT_SUCCESS");
    expect(migration).toContain("ORDER_DELIVERED");
    expect(read("lib/payments/payos-service.ts")).not.toContain("sendTelegramMessage");
    expect(read("lib/services/fulfillment-job-service.ts")).not.toContain("sendTelegramMessage");
  });

  it("broadcast requests enqueue deliveries instead of looping over Telegram network calls", () => {
    const route = read("app/api/admin/telegram/broadcast/route.ts");
    const db = read("lib/db/telegram-notifications.ts");
    expect(route).toContain("enqueueTelegramBroadcast");
    expect(route).not.toContain("sendTelegramMessage");
    expect(db).toContain("insert into private.notification_deliveries");
  });

  it("uses a bounded cron worker protected by the existing cron secret", () => {
    const cron = read("app/api/cron/telegram-notifications/route.ts");
    expect(cron).toContain("requireCronSecret(request)");
    expect(cron).toContain("processTelegramNotificationBatch(25)");
  });
});
