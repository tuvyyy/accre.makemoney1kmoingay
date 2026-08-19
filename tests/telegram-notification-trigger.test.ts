import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Telegram order notification trigger", () => {
  it("does not reuse a notification delivery column name as a PL/pgSQL variable", () => {
    const migration = readFileSync(
      "supabase/migrations/048_fix_telegram_notification_event_variable.sql",
      "utf8",
    );

    expect(migration).toContain("created_event_id uuid");
    expect(migration).toContain("select created_event_id, link.telegram_user_id");
    expect(migration).not.toMatch(/declare\s+event_id uuid/i);
    expect(migration).toContain("on conflict (event_id, chat_id) do nothing");
  });
});
