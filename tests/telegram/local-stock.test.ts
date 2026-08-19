import { describe, expect, it } from "vitest";
import type { DatabaseTransaction } from "@/lib/database";
import { refreshLocalInventoryTelegramStock } from "@/lib/services/telegram-stock-service";

type ScriptedResult = unknown[];

function transaction(results: ScriptedResult[]) {
  const queries: string[] = [];
  const parameters: unknown[][] = [];
  const tx = ((parts: TemplateStringsArray, ...values: unknown[]) => {
    queries.push(parts.reduce((sql, part, index) => `${sql}${part}${index < values.length ? "?" : ""}`, ""));
    parameters.push(values);
    return Promise.resolve(results.shift() ?? []);
  }) as unknown as DatabaseTransaction;
  Object.assign(tx, { json: (value: unknown) => value });
  return { tx, queries, parameters };
}

describe("LOCAL_INVENTORY Telegram stock transitions", () => {
  it("announces the real positive stock delta while the product remains available", async () => {
    const { tx, queries, parameters } = transaction([
      [{
        id: "product",
        show_on_telegram: true,
        stock_state: "AVAILABLE",
        stock_quantity: 10,
      }],
      [{ stock_state: "AVAILABLE", stock_quantity: 8, transition_seq: 4 }],
      [{ transition_seq: 5 }],
      [{ id: "event" }],
      [],
    ]);

    const result = await refreshLocalInventoryTelegramStock(tx, "product");
    const payload = parameters.flat().find((value) => (
      typeof value === "object" && value !== null && "added_quantity" in value
    ));

    expect(result).toEqual({ changed: true, stockState: "AVAILABLE" });
    expect(payload).toMatchObject({ previous_stock: 8, current_stock: 10, added_quantity: 2 });
    expect(queries.join("\n")).toContain("insert into private.notification_events");
  });

  it("does not notify when available quantity changes without crossing zero", async () => {
    const { tx, queries } = transaction([
      [{ id: "product", show_on_telegram: true, stock_state: "AVAILABLE", stock_quantity: 8 }],
      [{ stock_state: "AVAILABLE", stock_quantity: 8, transition_seq: 4 }],
      [],
    ]);

    const result = await refreshLocalInventoryTelegramStock(tx, "product");

    expect(result).toEqual({ changed: false, stockState: "AVAILABLE" });
    expect(queries.join("\n")).not.toContain("insert into private.notification_events");
  });

  it.each([
    ["OUT_OF_STOCK", "AVAILABLE", "PRODUCT_BACK_IN_STOCK"],
    ["AVAILABLE", "OUT_OF_STOCK", "PRODUCT_OUT_OF_STOCK"],
  ] as const)("emits one transition for %s to %s", async (before, after, eventType) => {
    const { tx, queries, parameters } = transaction([
      [{ id: "product", show_on_telegram: true, stock_state: after }],
      [{ stock_state: before, transition_seq: 7 }],
      [{ transition_seq: 8 }],
      [{ id: "event" }],
      [],
    ]);

    const result = await refreshLocalInventoryTelegramStock(tx, "product");
    const sql = queries.join("\n");

    expect(result).toEqual({ changed: true, stockState: after });
    expect(sql.match(/insert into private\.notification_events/g)).toHaveLength(1);
    expect(sql).toContain("insert into private.notification_deliveries");
    expect(sql).toContain("subscription.notify_restock");
    expect(sql).toContain("telegram_user.notifications_enabled");
    expect(sql).toContain("not telegram_user.is_blocked");
    expect(parameters.flat()).toContain(eventType);
  });

  it("records the first observation as a baseline without notifying followers", async () => {
    const { tx, queries } = transaction([
      [{ id: "product", show_on_telegram: true, stock_state: "OUT_OF_STOCK" }],
      [],
      [],
    ]);

    const result = await refreshLocalInventoryTelegramStock(tx, "product");

    expect(result).toEqual({ changed: false, stockState: "OUT_OF_STOCK" });
    expect(queries.join("\n")).toContain("insert into private.telegram_product_stock_state");
    expect(queries.join("\n")).not.toContain("insert into private.notification_events");
  });
});
