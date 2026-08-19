import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), "utf8");

describe("Telegram final delivery and product publication", () => {
  it("queues only terminal order messages and treats delivery as transactional", () => {
    const migration = read("supabase/migrations/047_telegram_delivery_and_product_notifications.sql");

    expect(migration).toContain("target_event_type not in ('ORDER_DELIVERED', 'ORDER_FAILED')");
    expect(migration).toContain("and not telegram_user.is_blocked");
    expect(migration).not.toContain("telegram_user.notifications_enabled");
  });

  it("adds one deduplicated product publication event and schedules its worker", () => {
    const notifications = read("lib/db/telegram-notifications.ts");
    const route = read("app/api/admin/products/route.ts");

    expect(notifications).toContain("product:${shopProductId}:PRODUCT_PUBLISHED");
    expect(notifications).toContain("on conflict (dedupe_key) do nothing");
    expect(route).toContain("enqueueTelegramProductPublishedNotification");
    expect(route).toContain("scheduleTelegramNotificationWorker");
  });
});
