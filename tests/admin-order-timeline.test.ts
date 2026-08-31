import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildAdminOrderTimeline,
  type AdminOrderLifecycleData,
} from "@/lib/admin-order-timeline";
import type { FulfillmentJob, Order, OrderRefundRecord } from "@/types";

function order(overrides: Partial<Order> = {}): Order {
  return {
    id: "10000000-0000-4000-8000-000000000001",
    order_code: "DH-TIMELINE",
    customer_id: null,
    visitor_id: null,
    visitor_session_id: null,
    customer_name: "Khách thử",
    customer_contact: "customer@example.com",
    customer_note: null,
    product_id: null,
    shop_product_id: "20000000-0000-4000-8000-000000000001",
    provider_product_id: null,
    provider_id: null,
    external_product_id: null,
    product_name: "Gemini",
    list_price_snapshot: 100_000,
    discount_amount: 0,
    voucher_id: null,
    voucher_code_snapshot: null,
    sell_price: 100_000,
    cost_price: 50_000,
    profit: 50_000,
    warranty_policy_snapshot: "Bảo hành 7 ngày",
    delivered_at: "2026-08-31T03:00:00.000Z",
    warranty_started_at: "2026-08-31T03:00:00.000Z",
    warranty_expires_at: "2026-09-07T03:00:00.000Z",
    payment_content: "DH-TIMELINE",
    payment_provider: "PAYOS",
    payment_status: "PAID",
    payos_order_code: 123456,
    payos_checkout_url: null,
    payos_qr_code: null,
    payos_payment_link_id: null,
    payment_review_required: false,
    payment_review_reason: null,
    paid_amount: 100_000,
    paid_at: "2026-08-31T02:00:00.000Z",
    payment_raw: null,
    status: "DA_GIAO_HANG",
    fulfillment_type: "API",
    delivery_data: null,
    api_result: null,
    note: null,
    created_at: "2026-08-31T01:00:00.000Z",
    updated_at: "2026-08-31T03:00:00.000Z",
    ...overrides,
  };
}

const emptyLifecycle: AdminOrderLifecycleData = {
  holdCreatedAt: null,
  holdReleasedAt: null,
  holdReleaseReason: null,
  inventoryDeliveredAt: null,
  inventoryReservedAt: null,
  inventoryStatus: null,
  replacementError: null,
  replacementStatus: null,
  supportCaseCode: null,
  supportCaseCreatedAt: null,
  supportCaseRequestKind: null,
  supportCaseResolvedAt: null,
  supportCaseStatus: null,
  supportCaseUpdatedAt: null,
};

function job(overrides: Partial<FulfillmentJob> = {}): FulfillmentJob {
  return {
    id: "30000000-0000-4000-8000-000000000001",
    order_id: order().id,
    order_code: order().order_code,
    provider_code: "TEST",
    status: "SUCCESS",
    attempts: 1,
    max_attempts: 3,
    idempotency_key: "fulfillment:test",
    locked_at: null,
    locked_by: null,
    provider_order_id: "SOURCE-1",
    request_started_at: "2026-08-31T02:01:00.000Z",
    response_received_at: "2026-08-31T02:02:00.000Z",
    last_error_code: null,
    last_error_safe: null,
    metadata: null,
    reconciliation_status: "NOT_REQUIRED",
    reconciliation_required_at: null,
    reconciled_at: null,
    reconciled_by: null,
    reconciliation_note: null,
    created_at: "2026-08-31T02:01:00.000Z",
    updated_at: "2026-08-31T02:02:00.000Z",
    ...overrides,
  };
}

describe("standard admin order timeline", () => {
  it("always returns the six business stages in order", () => {
    const steps = buildAdminOrderTimeline({
      lifecycle: emptyLifecycle,
      latestJob: job(),
      now: new Date("2026-09-01T00:00:00.000Z"),
      order: order(),
    });
    expect(steps.map((step) => step.title)).toEqual([
      "Tạo đơn", "Giữ kho", "Thanh toán", "Lấy hàng", "Giao khách", "Bảo hành / Hoàn tiền",
    ]);
    expect(steps.map((step) => step.state)).toEqual(["DONE", "SKIPPED", "DONE", "DONE", "DONE", "ACTIVE"]);
  });

  it("marks a released local hold and expired payment red with guidance", () => {
    const steps = buildAdminOrderTimeline({
      lifecycle: {
        ...emptyLifecycle,
        holdCreatedAt: "2026-08-31T01:00:01.000Z",
        holdReleasedAt: "2026-08-31T01:03:00.000Z",
        holdReleaseReason: "PAYMENT_DEADLINE_EXPIRED",
      },
      order: order({
        delivered_at: null,
        fulfillment_type: "LOCAL_INVENTORY",
        paid_amount: null,
        paid_at: null,
        payment_status: "PENDING",
        status: "DA_HUY",
        warranty_expires_at: null,
        warranty_started_at: null,
      }),
    });
    expect(steps[1]).toMatchObject({ state: "ERROR", statusText: "Đã trả kho" });
    expect(steps[1].guidance).toBeTruthy();
    expect(steps[2]).toMatchObject({ state: "ERROR", statusText: "Chưa thanh toán / hết hạn" });
    expect(steps[3].state).toBe("SKIPPED");
  });

  it("blocks unsafe retries when payment and source results are ambiguous", () => {
    const steps = buildAdminOrderTimeline({
      lifecycle: emptyLifecycle,
      latestJob: job({
        last_error_safe: "Mất kết nối sau khi gửi yêu cầu.",
        reconciliation_status: "PENDING",
        status: "UNKNOWN",
      }),
      order: order({ payment_review_required: true, status: "LOI_API", delivered_at: null }),
    });
    expect(steps[2]).toMatchObject({ state: "ERROR", statusText: "Cần đối soát" });
    expect(steps[2].action?.href).toBe("/admin/payments");
    expect(steps[3]).toMatchObject({ state: "ERROR", statusText: "Không rõ kết quả" });
    expect(steps[3].guidance).toContain("Không thử lại");
  });

  it("shows warranty replacement failures and recorded refunds at after-sales", () => {
    const failed = buildAdminOrderTimeline({
      lifecycle: {
        ...emptyLifecycle,
        replacementError: "Nguồn chưa xác nhận đơn thay thế.",
        replacementStatus: "UNKNOWN",
        supportCaseCode: "BH-202608-ABC123",
        supportCaseStatus: "IN_REVIEW",
        supportCaseUpdatedAt: "2026-09-01T00:00:00.000Z",
      },
      order: order(),
    }).at(-1);
    expect(failed).toMatchObject({ state: "ERROR", statusText: "Bảo hành gặp lỗi" });
    expect(failed?.action?.href).toBe("/admin/support/BH-202608-ABC123");

    const refund = {
      external_reference: "RF-123",
      recorded_at: "2026-09-01T01:00:00.000Z",
    } as OrderRefundRecord;
    const refundedSteps = buildAdminOrderTimeline({
      lifecycle: emptyLifecycle,
      order: order({ delivered_at: null, status: "DA_HOAN_TIEN" }),
      refund,
    });
    expect(refundedSteps[3].state).toBe("SKIPPED");
    expect(refundedSteps[4].state).toBe("SKIPPED");
    expect(refundedSteps.at(-1)).toMatchObject({ state: "DONE", statusText: "Đã hoàn tiền", time: refund.recorded_at });
  });

  it("loads hold, support and replacement summaries without exposing delivery secrets", () => {
    const db = readFileSync("lib/db/admin-order-lifecycle.ts", "utf8");
    const ui = readFileSync("components/admin/AdminOrderTimeline.tsx", "utf8");
    expect(db).toContain("INVENTORY_HOLD_CREATED");
    expect(db).toContain("private.product_inventory_items");
    expect(db).toContain("private.support_cases");
    expect(db).toContain("private.support_case_replacements");
    expect(db).not.toContain("delivery_ciphertext");
    expect(ui).toContain("Hướng xử lý");
    expect(ui).toContain("md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6");
  });
});
