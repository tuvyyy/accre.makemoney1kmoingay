import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Telegram persistence security", () => {
  const root = process.cwd();
  const source = fs.readFileSync(path.join(root, "lib/db/telegram.ts"), "utf8");
  const migration = fs.readFileSync(
    path.join(root, "supabase/migrations/040_telegram_order_links.sql"),
    "utf8",
  );

  it("enforces Telegram ownership in order detail and list queries", () => {
    expect(source).toContain("link.telegram_user_id = ${telegramUserId}");
    expect(source).toContain("where link.order_code = ${orderCode} and link.telegram_user_id = ${telegramUserId}");
  });

  it("uses unique checkout/order links for idempotency", () => {
    expect(migration).toContain("telegram_checkouts_active_product_idx");
    expect(migration).toContain("checkout_id uuid not null unique");
    expect(migration).toContain("order_id uuid not null unique");
    expect(migration).toContain("order_code text not null unique");
  });

  it("keeps Telegram tables private and does not grant browser roles", () => {
    expect(migration).toContain("revoke all on table private.telegram_checkouts from public, anon, authenticated");
    expect(migration).toContain("revoke all on table private.telegram_order_links from public, anon, authenticated");
    expect(migration).not.toMatch(/grant\s+select[^;]+\s+to\s+(anon|authenticated)/i);
  });
});
