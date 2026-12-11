import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  calculateVoucherDiscount,
  normalizeVoucherCode,
  resolveVoucherTransition,
  validateVoucherSnapshot,
  voucherIdentityHash,
} from "@/lib/services/voucher-service";
import type { Voucher, VoucherUsageSnapshot } from "@/types";

const migration = readFileSync(
  "supabase/migrations/038_vouchers_v1_foundation.sql",
  "utf8",
);
const voucherDb = readFileSync("lib/db/vouchers.ts", "utf8");
const voucherService = readFileSync("lib/services/voucher-service.ts", "utf8");
const orderFlow = readFileSync("lib/db.ts", "utf8");

function voucher(overrides: Partial<Voucher> = {}): Voucher {
  return {
    id: "10000000-0000-4000-8000-000000000001",
    code: "SALE20",
    code_normalized: "SALE20",
    discount_type: "PERCENT",
    discount_value: 20,
    max_discount_amount: null,
    min_order_amount: 0,
    starts_at: null,
    ends_at: null,
    usage_limit_total: null,
    usage_limit_per_customer: null,
    is_active: true,
    created_at: "2026-08-13T00:00:00.000Z",
    updated_at: "2026-08-13T00:00:00.000Z",
    ...overrides,
  };
}

function validate(
  overrides: Partial<Voucher>,
  usage: VoucherUsageSnapshot = { totalUsage: 0, customerUsage: 0 },
) {
  return validateVoucherSnapshot({
    voucher: voucher(overrides),
    subtotal: 100_000,
    customerId: "20000000-0000-4000-8000-000000000001",
    usage,
    now: new Date("2026-08-13T12:00:00.000Z"),
  });
}

describe("voucher code and pricing", () => {
  it("normalizes one canonical code and rejects unsupported characters", () => {
    expect(normalizeVoucherCode(" sale20 ")).toBe("SALE20");
    expect(normalizeVoucherCode("Sale20")).toBe("SALE20");
    expect(normalizeVoucherCode("A_B-C9")).toBe("A_B-C9");
    expect(normalizeVoucherCode("ab")).toBeNull();
    expect(normalizeVoucherCode("SALE 20")).toBeNull();
    expect(normalizeVoucherCode("SALE@20")).toBeNull();
  });

  it("calculates FIXED discounts", () => {
    expect(
      calculateVoucherDiscount({
        subtotal: 100_000,
        discountType: "FIXED",
        discountValue: 20_000,
        maxDiscountAmount: null,
      }),
    ).toEqual({ subtotal: 100_000, discountAmount: 20_000, finalAmount: 80_000 });
  });

  it("calculates PERCENT discounts without floating-point money", () => {
    expect(
      calculateVoucherDiscount({
        subtotal: 100_000,
        discountType: "PERCENT",
        discountValue: 20,
        maxDiscountAmount: null,
      }),
    ).toEqual({ subtotal: 100_000, discountAmount: 20_000, finalAmount: 80_000 });
    expect(
      calculateVoucherDiscount({
        subtotal: 99_999,
        discountType: "PERCENT",
        discountValue: 12.5,
        maxDiscountAmount: null,
      }).discountAmount,
    ).toBe(12_500);
    expect(
      calculateVoucherDiscount({
        subtotal: 1,
        discountType: "PERCENT",
        discountValue: 50,
        maxDiscountAmount: null,
      }).discountAmount,
    ).toBe(1);
  });

  it("caps percentage discounts and never discounts beyond subtotal", () => {
    expect(
      calculateVoucherDiscount({
        subtotal: 500_000,
        discountType: "PERCENT",
        discountValue: 20,
        maxDiscountAmount: 30_000,
      }),
    ).toEqual({ subtotal: 500_000, discountAmount: 30_000, finalAmount: 470_000 });
    expect(
      calculateVoucherDiscount({
        subtotal: 15_000,
        discountType: "FIXED",
        discountValue: 20_000,
        maxDiscountAmount: null,
      }),
    ).toEqual({ subtotal: 15_000, discountAmount: 15_000, finalAmount: 0 });
  });
});

describe("voucher validation", () => {
  it("returns stable codes for disabled and time-window failures", () => {
    expect(validate({ is_active: false }).errorCode).toBe("DISABLED");
    expect(validate({ starts_at: "2026-08-14T00:00:00.000Z" }).errorCode).toBe(
      "NOT_STARTED",
    );
    expect(validate({ ends_at: "2026-08-13T12:00:00.000Z" }).errorCode).toBe(
      "EXPIRED",
    );
  });

  it("enforces minimum order and invalid configuration", () => {
    expect(validate({ min_order_amount: 100_001 }).errorCode).toBe(
      "MIN_ORDER_NOT_MET",
    );
    expect(validate({ discount_type: "PERCENT", discount_value: 101 }).errorCode).toBe(
      "INVALID_CONFIGURATION",
    );
  });

  it("counts active reservations with redemptions for total and customer limits", () => {
    expect(
      validate({ usage_limit_total: 100 }, { totalUsage: 100, customerUsage: 0 })
        .errorCode,
    ).toBe("TOTAL_LIMIT_REACHED");
    expect(
      validate(
        { usage_limit_per_customer: 2 },
        { totalUsage: 20, customerUsage: 2 },
      ).errorCode,
    ).toBe("CUSTOMER_LIMIT_REACHED");
  });

  it("supports privacy-safe guest identity without storing raw contact", () => {
    const raw = "guest@example.com";
    const hash = voucherIdentityHash(raw);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(raw);
    expect(
      validateVoucherSnapshot({
        voucher: voucher({ usage_limit_per_customer: 1 }),
        subtotal: 100_000,
        identityHash: hash,
        usage: { totalUsage: 0, customerUsage: 0 },
      }).valid,
    ).toBe(true);
    expect(
      validateVoucherSnapshot({
        voucher: voucher({ usage_limit_per_customer: 1 }),
        subtotal: 100_000,
      }).errorCode,
    ).toBe("CUSTOMER_IDENTITY_REQUIRED");
  });
});

describe("voucher reservation state and concurrency", () => {
  it("excludes RELEASED rows from usage counts", () => {
    expect(voucherDb).toContain("status in ('RESERVED', 'REDEEMED')");
    expect(voucherDb).not.toMatch(/status in \('RESERVED', 'REDEEMED', 'RELEASED'\)/);
  });

  it("serializes the last slot by locking the voucher before count and insert", () => {
    const lockIndex = voucherService.indexOf("lockVoucherByNormalizedCode(tx");
    const countIndex = voucherService.indexOf("getVoucherUsage(tx");
    const insertIndex = voucherService.indexOf("insertVoucherReservation(tx");
    expect(voucherDb).toMatch(/select \* from private\.vouchers[\s\S]*for update/);
    expect(lockIndex).toBeGreaterThan(-1);
    expect(countIndex).toBeGreaterThan(lockIndex);
    expect(insertIndex).toBeGreaterThan(countIndex);
    expect(voucherService).not.toContain("Mutex");
  });

  it("makes redeem and release idempotent with forbidden reverse transitions", () => {
    expect(resolveVoucherTransition("RESERVED", "REDEEM")).toBe("APPLY");
    expect(resolveVoucherTransition("REDEEMED", "REDEEM")).toBe("IDEMPOTENT");
    expect(resolveVoucherTransition("RELEASED", "REDEEM")).toBe(
      "RESERVATION_RELEASED",
    );
    expect(resolveVoucherTransition("RESERVED", "RELEASE")).toBe("APPLY");
    expect(resolveVoucherTransition("RELEASED", "RELEASE")).toBe("IDEMPOTENT");
    expect(resolveVoucherTransition("REDEEMED", "RELEASE")).toBe(
      "RESERVATION_REDEEMED",
    );
  });

  it("keeps reservation inside the existing order transaction", () => {
    const createOrder = orderFlow.indexOf("export async function createOrder");
    const transactionIndex = orderFlow.indexOf("return withTransaction(async (tx)", createOrder);
    const reserveIndex = orderFlow.indexOf("reserveVoucherInTransaction(tx", transactionIndex);
    const orderInsertIndex = orderFlow.indexOf("insert into private.orders", reserveIndex);
    const linkIndex = orderFlow.indexOf("linkVoucherReservation(tx", orderInsertIndex);
    expect(createOrder).toBeGreaterThan(-1);
    expect(transactionIndex).toBeGreaterThan(createOrder);
    expect(reserveIndex).toBeGreaterThan(transactionIndex);
    expect(orderInsertIndex).toBeGreaterThan(reserveIndex);
    expect(linkIndex).toBeGreaterThan(orderInsertIndex);
  });
});

describe("voucher migration security", () => {
  it("uses private RLS tables, redemption usage indexes and no mutable used_count", () => {
    expect(migration).toContain("create table private.vouchers");
    expect(migration).toContain("create table private.voucher_redemptions");
    expect(migration).toContain("code_normalized text not null unique");
    expect(migration).toContain("code_normalized = upper(btrim(code))");
    expect(migration).toContain("voucher_redemptions_order_unique_idx");
    expect(migration).toContain("voucher_redemptions_voucher_status_idx");
    expect(migration).toContain("voucher_redemptions_voucher_customer_status_idx");
    expect(migration).toContain("voucher_redemptions_voucher_identity_status_idx");
    expect(migration).toContain("enable row level security");
    expect(migration).not.toContain("used_count");
  });
});
