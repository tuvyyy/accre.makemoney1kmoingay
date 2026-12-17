import { describe, expect, it } from "vitest";
import { coverageMinutes, isWarrantyPolicy, resolveWarrantyWindow, validTerms, WARRANTY_OPTIONS } from "@/lib/warranty";
import { evaluateWarrantyEligibility } from "@/lib/services/warranty-eligibility";
import { toPublicProductResponse } from "@/lib/db";
import type { Product } from "@/types";

const delivered = new Date("2026-01-31T18:00:00+07:00");

describe("product warranty terms", () => {
  it.each([
    ["12h", 12], ["24h", 24], ["3 ngày", 72], ["7 ngày", 168], ["15 ngày", 360],
    ["1 tháng", 720], ["3 tháng", 2160], ["6 tháng", 4320], ["10 tháng", 7200], ["1 năm", 8760],
  ] as const)("starts %s at delivery", (term, hours) => {
    const policy = "Bảo hành " + term;
    expect(WARRANTY_OPTIONS).toContain(policy);
    expect(isWarrantyPolicy(policy)).toBe(true);
    expect(resolveWarrantyWindow(policy, delivered).expiresAt?.getTime()).toBe(delivered.getTime() + hours * 3600000);
  });

  it("keeps the paid term independent of source and shop defaults", () => {
    expect(coverageMinutes("Bảo hành 7 ngày", "1 năm")).toBe(7 * 1440);
    expect(coverageMinutes("Bảo hành full", "10 tháng")).toBe(300 * 1440);
    expect(coverageMinutes("Bảo hành full")).toBeNull();
    expect(coverageMinutes("Không bảo hành")).toBe(0);
  });

  it("expires full coverage at the snapshotted package end and retains legacy full policies", () => {
    const snapshot = { delivered_at: delivered.toISOString(), warranty_policy_snapshot: "Bảo hành full" };
    const expiry = resolveWarrantyWindow(snapshot.warranty_policy_snapshot, delivered, "1 tháng").expiresAt!;
    const order = { ...snapshot, status: "DA_GIAO_HANG" as const, warranty_started_at: snapshot.delivered_at, warranty_expires_at: expiry.toISOString() };
    const input = { order, fulfillmentRecord: snapshot, currentTime: new Date(expiry.getTime() + 1) };
    expect(evaluateWarrantyEligibility(input).status).toBe("EXPIRED");
    expect(evaluateWarrantyEligibility({ ...input, currentTime: expiry }).status).toBe("ELIGIBLE");
    expect(evaluateWarrantyEligibility({ ...input, order: { ...order, warranty_expires_at: null } }).status).toBe("ELIGIBLE");
  });

  it("rejects invalid durations or private fields in customer terms", () => {
    expect(isWarrantyPolicy("Bảo hành 17h")).toBe(true);
    for (const value of ["0h", "1.5 ngày", "-4 tháng", "11 năm", "1 năm abc", "01h"]) {
      expect(isWarrantyPolicy("Bảo hành " + value)).toBe(false);
    }
    const terms = { usage: "10 tháng", conditions: "Giữ thông tin", remedies: ["Khắc phục sự cố"] };
    expect(validTerms(terms)).toBe(true);
    expect(validTerms({ ...terms, source: "private" })).toBe(false);
    expect(validTerms({ ...terms, remedies: ["other"] })).toBe(false);
    expect(validTerms({ ...terms, conditions: "x".repeat(1201) })).toBe(false);
    const product = toPublicProductResponse({ warranty_terms: terms, source_warranty_policy: "Bảo hành 7 ngày", name: "Demo" } as Product);
    expect(product.warranty_terms).toEqual(terms);
    expect(product).not.toHaveProperty("source_warranty_policy");
  });
});
