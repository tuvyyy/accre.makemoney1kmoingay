import { describe, expect, it } from "vitest";
import { PAYMENT_DESCRIPTIONS, paymentDescriptionForOrder } from "@/lib/payments/payment-description";

describe("private payment descriptions", () => {
  it("keeps a phrase stable for an order across retries", () => {
    expect(paymentDescriptionForOrder("order-a")).toBe(paymentDescriptionForOrder("order-a"));
  });
  it("varies phrases between orders without putting identifiers in the bank memo", () => {
    const descriptions = new Set(Array.from({ length: 100 }, (_, index) => paymentDescriptionForOrder(`order-${index}`)));
    expect(descriptions.size).toBe(PAYMENT_DESCRIPTIONS.length);
    for (const description of descriptions) {
      expect(description).toMatch(/^[a-z ]+$/);
      expect(description.length).toBeLessThanOrEqual(25);
      expect(description).not.toContain("DH");
    }
  });
});
