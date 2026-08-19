import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { telegramPromotionSlot } from "@/lib/telegram/promotion-schedule";

function read(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

describe("scheduled Telegram product promotions", () => {
  it("queues rotating promotions with a transaction lock and respects notification preferences", () => {
    const source = read("lib/db/telegram-notifications.ts");

    expect(source).toContain("pg_try_advisory_xact_lock");
    expect(source).toContain('kind: "AUTO_PRODUCT_PROMOTION"');
    expect(source).toContain("notifications_enabled and not is_blocked");
    expect(source).toContain("promotion.last_promoted_at asc nulls first");
  });

  it("protects the scheduler and deduplicates deterministic schedule slots", () => {
    const route = read("app/api/cron/telegram-product-promotions/route.ts");
    const source = read("lib/db/telegram-notifications.ts");

    expect(route).toContain("requireCronSecret(request)");
    expect(route).toContain("telegramPromotionSlot()");
    expect(route).toContain("processTelegramNotificationBatch");
    expect(source).toContain("auto-product-promotion:${scheduleSlot}");
    expect(source).toContain("on conflict (dedupe_key) do nothing");
  });

  it("uses the requested repeating 2, 1, 2 hourly cadence in Vietnam time", () => {
    expect(telegramPromotionSlot(new Date("2026-08-15T17:05:00.000Z"))).toMatchObject({
      notificationsThisHour: 2,
      slot: 1,
    });
    expect(telegramPromotionSlot(new Date("2026-08-15T17:35:00.000Z"))).toMatchObject({
      notificationsThisHour: 2,
      slot: 2,
    });
    expect(telegramPromotionSlot(new Date("2026-08-15T18:50:00.000Z"))).toMatchObject({
      notificationsThisHour: 1,
      slot: 1,
    });
    expect(telegramPromotionSlot(new Date("2026-08-15T19:05:00.000Z"))).toMatchObject({
      notificationsThisHour: 2,
      slot: 1,
    });
  });

  it("configures Telegram's native command menu", () => {
    const setup = read("scripts/setup-telegram-bot.mjs");

    expect(setup).toContain('telegram("setMyCommands"');
    expect(setup).toContain('telegram("setChatMenuButton"');
    for (const command of ["start", "menu", "orders", "support"]) {
      expect(setup).toContain(`command: "${command}"`);
    }
    expect(setup).not.toContain('command: "products"');
  });
});
