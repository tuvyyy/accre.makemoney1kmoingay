import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getAdminOrderOperation } from "@/lib/admin-order-operations";

const orderQueries = readFileSync("lib/db/orders.ts", "utf8");
const queueMigration = readFileSync("supabase/migrations/059_admin_order_operations_queue.sql", "utf8");

const base = {
  fulfillment_type: "API" as const,
  payment_review_reason: null,
  payment_review_required: false,
  status: "DA_THANH_TOAN" as const,
};

describe("admin order operations queue", () => {
  it("prioritizes payment review above fulfillment state", () => {
    const operation = getAdminOrderOperation({
      ...base,
      latest_fulfillment_status: "UNKNOWN",
      payment_review_reason: "AMOUNT_MISMATCH",
      payment_review_required: true,
    });

    expect(operation?.kind).toBe("PAYMENT_REVIEW");
    expect(operation?.priority).toBe("CRITICAL");
    expect(operation?.actionTarget).toBe("PAYMENTS");
  });

  it("locks unknown fulfillment into source reconciliation", () => {
    const operation = getAdminOrderOperation({
      ...base,
      latest_fulfillment_error: "Mất kết nối sau khi gửi yêu cầu",
      latest_fulfillment_status: "UNKNOWN",
      status: "DANG_GOI_API",
    });

    expect(operation?.kind).toBe("FULFILLMENT_UNKNOWN");
    expect(operation?.systemAction).toContain("khóa tự thử lại");
  });

  it("classifies safe failure as a delivery failure", () => {
    expect(getAdminOrderOperation({
      ...base,
      latest_fulfillment_status: "FAILED_SAFE",
      status: "LOI_API",
    })?.kind).toBe("FULFILLMENT_FAILED");
  });

  it("classifies manual and paid queues", () => {
    expect(getAdminOrderOperation({
      ...base,
      fulfillment_type: "MANUAL",
      status: "CHO_XU_LY_THU_CONG",
    })?.kind).toBe("MANUAL_DELIVERY");
    expect(getAdminOrderOperation(base)?.kind).toBe("PAID_WAITING");
  });

  it("trusts the server queue decision when issue_kind is explicitly null", () => {
    expect(getAdminOrderOperation({
      ...base,
      issue_kind: null,
      latest_fulfillment_status: "PROCESSING",
      status: "DANG_GOI_API",
    })).toBeNull();
  });

  it("reads only the newest fulfillment attempt and indexes that lookup", () => {
    expect(orderQueries).toContain("left join lateral");
    expect(orderQueries).toContain("order by created_at desc, id desc");
    expect(orderQueries).toContain("PROCESSING_STALLED");
    expect(orderQueries).toContain("issue_kind is not null");
    expect(queueMigration).toContain("fulfillment_jobs_admin_order_latest_idx");
    expect(queueMigration).toContain("order_id, created_at desc, id desc");
  });
});
