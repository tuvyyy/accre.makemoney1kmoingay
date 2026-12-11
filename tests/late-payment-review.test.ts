import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const baseMigration = read("supabase/migrations/052_late_payment_review.sql");
const reviewMigration = read("supabase/migrations/055_payment_webhook_reviews.sql");
const paymentService = read("lib/payments/payos-service.ts");
const fulfillmentService = read("lib/services/fulfillment-job-service.ts");
const orderList = read("components/admin/AdminOrderTable.tsx");
const orderOperations = read("lib/admin-order-operations.ts");
const orderDetail = read("components/admin/AdminOrderDetail.tsx");
const publicOrderView = read("app/(shop)/order/[code]/payment/page.tsx");

describe("late PayOS payment review", () => {
  it("stores a reasoned and indexed review state", () => {
    expect(baseMigration).toContain("payment_review_required boolean not null default false");
    expect(reviewMigration).toContain("payment_review_reason text");
    expect(reviewMigration).toContain("payment_events_pending_review_idx");
    expect(reviewMigration).toContain("LATE_AFTER_CANCELLATION");
  });

  it("puts money received for a finalized order into review", () => {
    expect(paymentService).toContain('if (order.status !== "CHO_THANH_TOAN")');
    expect(paymentService).toContain('status: "PAYMENT_REVIEW"');
    expect(paymentService).toContain("payment_review_required = true");
    expect(paymentService).toContain("LATE_PAYMENT");
  });

  it("never creates a fulfillment job from a finalized-order review", () => {
    const reviewStart = paymentService.indexOf('if (order.status !== "CHO_THANH_TOAN")');
    const normalPaymentStart = paymentService.indexOf('status: "MATCHED"', reviewStart);
    const reviewBranch = paymentService.slice(reviewStart, normalPaymentStart);
    expect(reviewBranch).toContain("PAYMENT_REVIEW_REQUIRED");
    expect(reviewBranch).not.toContain("insert into private.fulfillment_jobs");
    expect(fulfillmentService).toContain("if (order.payment_review_required)");
  });

  it("surfaces one generic review task instead of assuming every case is late", () => {
    expect(orderList).toContain("Cần đối soát tiền");
    expect(orderList).toContain("getAdminOrderOperation(order)");
    expect(orderOperations).toContain('kind === "PAYMENT_REVIEW"');
    expect(orderOperations).toContain("Đã khóa giao hàng");
    expect(orderDetail).toContain("Thanh toán sai số tiền");
    expect(orderDetail).toContain("Khách thanh toán nhiều lần");
  });

  it("directs customers who transferred money for a cancelled order to support", () => {
    expect(publicOrderView).toContain('order.status === "DA_HUY" ? (');
    expect(publicOrderView).toContain("Vui lòng không chuyển khoản thêm lần nữa.");
    expect(publicOrderView).toContain("Nếu bạn đã chuyển khoản, hãy liên hệ admin kèm mã đơn");
  });
});
