import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateCreateOrderInput } from "@/lib/validations/order";

describe("product checkout input mode", () => {
  it("accepts empty customer fields for products using quick checkout", () => {
    const result = validateCreateOrderInput({
      product_slug: "ready-account",
      customer_name: "",
      customer_contact: "",
    });

    expect(result).toEqual({
      ok: true,
      data: {
        product_slug: "ready-account",
        customer_name: "",
        customer_contact: "",
        customer_note: null,
        voucher_code: null,
      },
    });
  });

  it("enforces the email requirement after resolving the real product", () => {
    const databaseSource = readFileSync("lib/db.ts", "utf8");

    expect(databaseSource).toContain('checkoutInputMode === "EMAIL"');
    expect(databaseSource).toContain("Email nhận hàng chưa hợp lệ.");
    expect(databaseSource).toContain('submittedName || "Khách lẻ"');
  });

  it("keeps Gemini upgrades on the email form before migration 051", () => {
    const databaseSource = readFileSync("lib/db.ts", "utf8");
    const migration = readFileSync("supabase/migrations/051_product_checkout_input_mode.sql", "utf8");

    expect(databaseSource).toContain('.includes("gemini")');
    expect(migration).toContain("checkout_input_mode = 'EMAIL'");
    expect(migration).toContain("lower(name) like '%gemini%'");
  });
});
