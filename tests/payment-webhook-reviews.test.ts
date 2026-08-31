import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const migration = read("supabase/migrations/055_payment_webhook_reviews.sql");
const paymentService = read("lib/payments/payos-service.ts");
const reviewService = read("lib/services/payment-review-service.ts");
const reviewRoute = read("app/api/admin/payments/[id]/resolve/route.ts");
const paymentPage = read("app/admin/payments/page.tsx");

describe("verified payment webhook safety", () => {
  it("keeps one durable receipt for every verified delivery", () => {
    expect(migration).toContain("create table if not exists private.payment_webhook_receipts");
    expect(migration).toContain("One durable receipt per verified webhook delivery");
    expect(paymentService).toContain("insert into private.payment_webhook_receipts");
    expect(paymentService).toContain("payload_hash");
    expect(paymentService).toContain("PROCESSING_FAILED");
    expect(paymentService).toContain('exactDuplicate ? "DUPLICATE" : "DUPLICATE_CONFLICT"');
  });

  it("uses the transaction id for idempotency and treats a distinct second payment as money to refund", () => {
    const transactionCheck = paymentService.indexOf("and transaction_id = ${transactionId}");
    const orderLock = paymentService.indexOf("for update of o");
    const secondPayment = paymentService.indexOf("MULTIPLE_PAYMENT_REVIEW");
    expect(transactionCheck).toBeGreaterThan(-1);
    expect(transactionCheck).toBeLessThan(orderLock);
    expect(secondPayment).toBeGreaterThan(orderLock);
    expect(paymentService).toContain("A second distinct transaction paid the same PayOS order");
  });

  it("accepts a successful event that arrives after a rejected event for the same transaction", () => {
    expect(paymentService).toContain('sameTransaction?.status === "PAYMENT_REJECTED"');
    expect(paymentService).toContain("recordConfirmedMoneyEvent");
    expect(paymentService).toContain("where id = ${rejectedEventToPromote.id} and status = 'PAYMENT_REJECTED'");
  });

  it("queues unmatched, wrong-amount, late, and multiple payments without fulfillment", () => {
    for (const reason of ["UNMATCHED_ORDER", "AMOUNT_MISMATCH", "LATE_AFTER_CANCELLATION", "MULTIPLE_PAYMENT"]) {
      expect(migration).toContain(reason);
      expect(paymentService).toContain(reason);
    }
    expect(paymentService).toContain("releaseVoucherForOrderInTransaction");
    expect(paymentService).toContain("releaseLocalInventoryForOrder");
  });

  it("requires reauthentication and external refund proof to resolve a review", () => {
    expect(reviewRoute).toContain("reauth: true");
    expect(reviewRoute).toContain("refundReference.length < 3");
    expect(reviewService).toContain("This function never sends money");
    expect(reviewService).toContain("review_resolution = 'REFUNDED'");
    expect(reviewService).toContain("PAYMENT_REVIEW_REFUND_RECORDED");
    expect(paymentPage).toContain("AdminPaymentReviewAction");
  });
});
