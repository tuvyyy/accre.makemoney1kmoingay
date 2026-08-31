import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  "supabase/migrations/039_voucher_order_integration.sql",
  "utf8",
);
const checkout = readFileSync("components/shop/CheckoutForm.tsx", "utf8");
const previewRoute = readFileSync("app/api/vouchers/validate/route.ts", "utf8");
const orderDb = readFileSync("lib/db.ts", "utf8");
const payos = readFileSync("lib/payments/payos-service.ts", "utf8");
const adminOrder = readFileSync("app/api/admin/orders/[code]/route.ts", "utf8");
const fulfillment = readFileSync(
  "lib/services/order-fulfillment-records.ts",
  "utf8",
);

describe("voucher order price snapshots", () => {
  it("backfills legacy orders without changing their payable amount", () => {
    expect(migration).toContain("add column list_price_snapshot");
    expect(migration).toContain("add column discount_amount");
    expect(migration).toContain("add column voucher_id");
    expect(migration).toContain("add column voucher_code_snapshot");
    expect(migration).toMatch(
      /set list_price_snapshot = round\(sell_price\)[\s\S]*where list_price_snapshot is null/,
    );
    expect(migration).toContain("discount_amount numeric(14,0) not null default 0");
  });

  it("stores list, discount and final amounts from authoritative product pricing", () => {
    expect(orderDb).toContain("const listPrice = Math.round(toNumber(product.sell_price))");
    expect(orderDb).toContain("const finalAmount = voucherResult?.finalAmount ?? listPrice");
    expect(orderDb).toContain("product.name}, ${listPrice}, ${discountAmount}, ${voucherId}");
    expect(orderDb).toContain("${voucherCode}, ${finalAmount}");
    expect(orderDb).toContain("list_price: order.list_price_snapshot");
    expect(orderDb).toContain("final_amount: order.sell_price");
    expect(orderDb).not.toMatch(/voucher_id:\s*order\.voucher_id/);
  });
});

describe("voucher checkout boundary", () => {
  it("accepts only a voucher code from checkout and recalculates on submit", () => {
    expect(checkout).toContain("voucher_code: voucherPreview?.code ?? null");
    expect(checkout).not.toMatch(/discount_amount:\s*voucherPreview/);
    expect(checkout).not.toMatch(/final_amount:\s*voucherPreview/);
    expect(orderDb).toContain("reserveVoucherInTransaction(tx");
  });

  it("keeps preview advisory, rate-limited and free of internal voucher data", () => {
    expect(previewRoute).toContain('scope: "voucher-preview"');
    expect(previewRoute).toContain("requirePreauthCsrf(request)");
    expect(previewRoute).toContain("validateVoucher({");
    expect(previewRoute).not.toContain("reserveVoucher");
    expect(previewRoute).not.toMatch(/data:\s*\{[\s\S]*voucher_id/);
    expect(previewRoute).not.toContain("usage_limit_total");
  });
});

describe("voucher payment lifecycle", () => {
  it("uses final order sell_price for PayOS creation and matching", () => {
    expect(payos).toContain("Math.round(toNumber(order.sell_price))");
    expect(payos).toContain("const amountMatches = Math.round(toNumber(verifiedData.amount)) === Math.round(toNumber(order.sell_price))");
    expect(payos).toContain("if (!amountMatches)");
    expect(payos).not.toContain("calculateVoucherDiscount");
  });

  it("redeems only from verified payment and releases only unpaid cancellation", () => {
    expect(payos).toContain("redeemVoucherForOrderInTransaction(tx, order.id)");
    expect(adminOrder).toContain('nextStatus === "DA_HUY"');
    expect(adminOrder).toContain("releaseVoucherForOrderInTransaction(tx, order.id)");
    expect(adminOrder).not.toMatch(
      /nextStatus === "DA_HOAN_TIEN"[\s\S]{0,200}releaseVoucherForOrder/,
    );
  });

  it("keeps revenue, profit and warranty snapshots on the final sale amount", () => {
    expect(orderDb).toContain("${voucherCode}, ${finalAmount}");
    expect(fulfillment).toContain("orders.cost_price, orders.sell_price");
  });
});
