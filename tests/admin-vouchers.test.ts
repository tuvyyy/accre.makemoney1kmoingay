import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  validateAdminVoucherInput,
  validateAdminVoucherUsageRules,
} from "@/lib/validations/admin-voucher";
import { validateVoucherSnapshot } from "@/lib/services/voucher-service";
import type { AdminVoucherInput, Voucher } from "@/types";

const listRoute = readFileSync("app/api/admin/vouchers/route.ts", "utf8");
const editRoute = readFileSync("app/api/admin/vouchers/[id]/route.ts", "utf8");
const voucherDb = readFileSync("lib/db/vouchers.ts", "utf8");
const adminPage = readFileSync("app/admin/vouchers/page.tsx", "utf8");
const sidebar = readFileSync("components/layout/AdminSidebar.tsx", "utf8");

function input(overrides: Partial<AdminVoucherInput> = {}): AdminVoucherInput {
  return {
    code: " sale20 ",
    discount_type: "FIXED",
    discount_value: 20_000,
    max_discount_amount: null,
    min_order_amount: 100_000,
    starts_at: "2026-08-01T00:00:00.000Z",
    ends_at: "2026-08-31T00:00:00.000Z",
    usage_limit_total: 100,
    usage_limit_per_customer: 1,
    is_active: true,
    ...overrides,
  };
}

function voucher(isActive: boolean): Voucher {
  return {
    id: "10000000-0000-4000-8000-000000000001",
    code: "SALE20",
    code_normalized: "SALE20",
    discount_type: "PERCENT",
    discount_value: 20,
    max_discount_amount: 30_000,
    min_order_amount: 0,
    starts_at: null,
    ends_at: null,
    usage_limit_total: null,
    usage_limit_per_customer: null,
    is_active: isActive,
    created_at: "2026-08-01T00:00:00.000Z",
    updated_at: "2026-08-01T00:00:00.000Z",
  };
}

describe("admin voucher validation", () => {
  it("accepts valid FIXED and normalizes its code", () => {
    const result = validateAdminVoucherInput(input());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.code).toBe("SALE20");
      expect(result.data.discount_value).toBe(20_000);
      expect(result.data.max_discount_amount).toBeNull();
    }
  });

  it("accepts valid PERCENT with a cap", () => {
    const result = validateAdminVoucherInput(input({
      discount_type: "PERCENT",
      discount_value: 20,
      max_discount_amount: 30_000,
    }));
    expect(result.ok).toBe(true);
  });

  it("rejects percent above 100 and an end before start", () => {
    const result = validateAdminVoucherInput(input({
      discount_type: "PERCENT",
      discount_value: 101,
      starts_at: "2026-08-31T00:00:00.000Z",
      ends_at: "2026-08-01T00:00:00.000Z",
    }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.discount_value).toContain("1 đến 100");
      expect(result.errors.ends_at).toContain("phải sau");
    }
  });

  it("allows renaming unused vouchers and blocks used vouchers", () => {
    expect(validateAdminVoucherUsageRules({
      activeUsage: 0, codeChanged: true, usageLimitTotal: 100,
    })).toEqual({});
    expect(validateAdminVoucherUsageRules({
      activeUsage: 1, codeChanged: true, usageLimitTotal: 100,
    }).code).toContain("không thể đổi");
  });

  it("rejects a total limit below redeemed plus reserved usage", () => {
    expect(validateAdminVoucherUsageRules({
      activeUsage: 45, codeChanged: false, usageLimitTotal: 44,
    }).usage_limit_total).toContain("45");
    expect(validateAdminVoucherUsageRules({
      activeUsage: 45, codeChanged: false, usageLimitTotal: 45,
    })).toEqual({});
  });
});

describe("admin voucher behavior and security", () => {
  it("makes disable reject future preview and re-enable valid with current dates", () => {
    const base = { subtotal: 100_000, usage: { totalUsage: 0, customerUsage: 0 } };
    expect(validateVoucherSnapshot({ ...base, voucher: voucher(false) }).errorCode).toBe("DISABLED");
    expect(validateVoucherSnapshot({ ...base, voucher: voucher(true) }).valid).toBe(true);
  });

  it("uses admin auth, CSRF, strict validation and safe duplicate responses", () => {
    expect(listRoute).toContain('requireAdminApi(request, { permission: "marketing.read" })');
    expect(listRoute).toContain('requireAdminApi(request, { permission: "marketing.write", mutation: true })');
    expect(editRoute).toContain('requireAdminApi(request, { permission: "marketing.write", mutation: true })');
    expect(listRoute).toContain("validateAdminVoucherInput");
    expect(editRoute).toContain("validateAdminVoucherInput");
    expect(listRoute).toContain('error.code === "23505"');
    expect(listRoute).not.toContain("error.message");
  });

  it("aggregates usage once and paginates at a maximum of 40", () => {
    expect(voucherDb).toContain("group by voucher_id");
    expect(voucherDb).toContain("count(*) filter (where status = 'REDEEMED')");
    expect(voucherDb).toContain("count(*) filter (where status = 'RESERVED')");
    expect(voucherDb).toContain("Math.min(40");
    expect(voucherDb).not.toMatch(/for \([\s\S]*items[\s\S]*getVoucherStatusCounts/);
    expect(adminPage).toContain("pageSize: 40");
  });

  it("locks before enforcing immutability and never mutates historical orders", () => {
    const lock = editRoute.indexOf("lockAdminVoucherById");
    const count = editRoute.indexOf("getVoucherStatusCounts", lock);
    const update = editRoute.indexOf("updateAdminVoucher", count);
    expect(lock).toBeGreaterThan(-1);
    expect(count).toBeGreaterThan(lock);
    expect(update).toBeGreaterThan(count);
    expect(editRoute).not.toContain("private.orders");
    expect(editRoute).not.toContain("voucher_code_snapshot");
  });

  it("audits create, update, enable and disable without a delete endpoint", () => {
    expect(listRoute).toContain('eventType: "VOUCHER_CREATED"');
    expect(editRoute).toContain('"VOUCHER_ENABLED"');
    expect(editRoute).toContain('"VOUCHER_DISABLED"');
    expect(editRoute).toContain('"VOUCHER_UPDATED"');
    expect(editRoute).toContain("changedFields");
    expect(listRoute).not.toContain("export async function DELETE");
    expect(editRoute).not.toContain("export async function DELETE");
  });

  it("registers the protected admin route in the existing sidebar", () => {
    expect(sidebar).toContain('href: "/admin/vouchers"');
    expect(sidebar).toContain('label: "Mã giảm giá"');
  });
});
