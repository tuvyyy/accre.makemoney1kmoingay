import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The storefront catalogue query (getActiveProductsForChannel in lib/db.ts) decides whether a product is buyable.
const source = readFileSync("lib/db.ts", "utf8");
const query = source.slice(source.indexOf("async function getActiveProductsForChannel"));
const stockCase = query.slice(query.indexOf("case when sp.fulfillment_mode = 'LOCAL_INVENTORY' then"), query.indexOf("end as stock_status"));

describe("storefront stock status", () => {
  it("marks sold-out or disabled supplier stock before provider health can call it CONTACT", () => {
    const contact = stockCase.indexOf("then 'CONTACT'");
    expect(contact).toBeGreaterThan(0);
    expect(stockCase.lastIndexOf("then 'OUT_OF_STOCK'")).toBeLessThan(contact);
    expect(stockCase.indexOf("then 'DISABLED'")).toBeLessThan(contact);
  });
});
