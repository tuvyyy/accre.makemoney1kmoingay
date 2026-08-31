import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const migration = read("supabase/migrations/056_order_refund_records.sql");
const service = read("lib/services/order-refund-service.ts");
const route = read("app/api/admin/orders/[code]/refund/route.ts");
const statusRules = read("lib/admin-order-status.ts");
const editor = read("components/admin/AdminOrderEditor.tsx");
const detail = read("components/admin/AdminOrderDetail.tsx");
const action = read("components/admin/AdminOrderRefundAction.tsx");

describe("full order refund workflow", () => {
  it("stores one append-only refund proof per order and prevents reused references", () => {
    expect(migration).toContain("create table private.order_refund_records");
    expect(migration).toContain("order_refund_records_order_unique_idx");
    expect(migration).toContain("order_refund_records_provider_reference_unique_idx");
    expect(migration).toContain("order_refund_records_append_only");
    expect(migration).toContain("inserting a record never transfers money");
  });

  it("locks the order and blocks refunds while delivery or replacement is uncertain", () => {
    const orderLock = service.indexOf("where order_code = ${input.orderCode} for update");
    const jobLock = service.indexOf("from private.fulfillment_jobs", orderLock);
    const replacementLock = service.indexOf("from private.support_case_replacements", jobLock);
    expect(orderLock).toBeGreaterThan(-1);
    expect(jobLock).toBeGreaterThan(orderLock);
    expect(replacementLock).toBeGreaterThan(jobLock);
    expect(service).toContain('job.status === "PROCESSING"');
    expect(service).toContain('job.status === "UNKNOWN"');
    expect(service).toContain('replacement.status === "PROCESSING"');
    expect(service).toContain('replacement.status === "UNKNOWN"');
  });

  it("atomically stops safe pending work and removes the order from revenue", () => {
    expect(service).toContain("update private.fulfillment_jobs set status = 'CANCELLED'");
    expect(service).toContain("update private.support_case_replacements set status = 'CANCELLED'");
    expect(service).toContain("releaseLocalInventoryForOrder");
    expect(service).toContain("status = 'DA_HOAN_TIEN', payment_status = 'REFUNDED'");
    expect(service).toContain("ORDER_REFUND_RECORDED");
  });

  it("requires recent reauthentication, refund proof, and is retry-idempotent", () => {
    expect(route).toContain('requireAdminApi(request, { permission: "finance.write", mutation: true, reauth: true })');
    expect(route).toContain("externalReference.length < 3");
    expect(service).toContain("return { duplicate: true");
    expect(service).toContain("This function never transfers money");
  });

  it("removes direct status editing and exposes a focused refund action", () => {
    expect(statusRules).toContain('if (nextStatus === "DA_HOAN_TIEN") return "REFUND_MUST_USE_WORKFLOW"');
    const paidStatuses = statusRules.match(/const PAID_WORKFLOW_STATUSES[\s\S]*?\];/)?.[0] ?? "";
    expect(paidStatuses).not.toContain('"DA_HOAN_TIEN"');
    expect(editor).toContain("getAdminOrderStatusOptions(order)");
    expect(detail).toContain("AdminOrderRefundAction");
    expect(action).toContain("Thao tác này không tự chuyển tiền");
  });
});
