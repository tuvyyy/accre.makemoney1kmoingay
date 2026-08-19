import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const migration = fs.readFileSync(
  path.join(process.cwd(), "supabase/migrations/049_telegram_stock_quantity_deltas.sql"),
  "utf8",
);

describe("Telegram stock quantity deltas", () => {
  it("stores a baseline quantity instead of announcing existing inventory", () => {
    expect(migration).toContain("add column if not exists stock_quantity bigint");
    expect(migration).toContain("Establish a truthful baseline");
    expect(migration).toContain("if not found then");
  });

  it("emits only a real positive increase", () => {
    expect(migration).toContain("product.stock_quantity > previous_quantity");
    expect(migration).toContain("product.stock_quantity - previous_quantity");
    expect(migration).toContain("added_quantity > 0");
  });

  it("snapshots the numbers used by the Telegram message", () => {
    expect(migration).toContain("'previous_stock', previous_quantity");
    expect(migration).toContain("'current_stock', product.stock_quantity");
    expect(migration).toContain("'added_quantity', added_quantity");
  });
});
