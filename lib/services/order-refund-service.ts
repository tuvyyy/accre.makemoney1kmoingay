import "server-only";

import { withTransaction } from "@/lib/database";
import { writeAuditLog } from "@/lib/security/audit";
import { releaseLocalInventoryForOrder } from "@/lib/services/order-inventory-reservation";
import type { FulfillmentJobStatus, Order, OrderRefundRecord } from "@/types";

type RecordOrderRefundInput = {
  actorId?: string | null;
  externalReference: string;
  orderCode: string;
  reason: string;
};

type LockedJob = { id: string; status: FulfillmentJobStatus };
type LockedReplacement = { id: string; status: string };

/** Records a refund that was already sent externally. This function never transfers money. */
export async function recordFullOrderRefund(input: RecordOrderRefundInput) {
  return withTransaction(async (tx) => {
    const [order] = await tx<Order[]>`
      select * from private.orders where order_code = ${input.orderCode} for update
    `;
    if (!order) throw new Error("ORDER_NOT_FOUND");

    const [existing] = await tx<OrderRefundRecord[]>`
      select * from private.order_refund_records where order_id = ${order.id} limit 1
    `;
    if (existing) {
      if (existing.external_reference.toLowerCase() === input.externalReference.toLowerCase()) {
        return { duplicate: true, ok: true, record: existing, status: "REFUND_RECORDED" as const };
      }
      throw new Error("ORDER_ALREADY_REFUNDED");
    }

    if (order.payment_review_required) throw new Error("PAYMENT_REVIEW_MUST_USE_QUEUE");
    if (order.status === "DA_HOAN_TIEN" || order.payment_status === "REFUNDED") {
      throw new Error("LEGACY_REFUND_ALREADY_RECORDED");
    }
    const refundAmount = Number(order.paid_amount ?? order.sell_price);
    if (!order.paid_at || refundAmount <= 0 || !["PAID", "MATCHED"].includes(order.payment_status ?? "")) {
      throw new Error("ORDER_NOT_PAID");
    }

    const jobs = await tx<LockedJob[]>`
      select id, status from private.fulfillment_jobs
      where order_id = ${order.id}
      order by created_at
      for update
    `;
    if (order.status === "DANG_GOI_API") throw new Error("FULFILLMENT_IN_PROGRESS");
    if (jobs.some((job) => job.status === "PROCESSING")) throw new Error("FULFILLMENT_IN_PROGRESS");
    if (jobs.some((job) => job.status === "UNKNOWN")) throw new Error("FULFILLMENT_RECONCILIATION_REQUIRED");
    if (order.status !== "DA_GIAO_HANG" && jobs.some((job) => job.status === "SUCCESS")) {
      throw new Error("FULFILLMENT_RECONCILIATION_REQUIRED");
    }

    const replacements = await tx<LockedReplacement[]>`
      select id, status from private.support_case_replacements
      where order_id = ${order.id} and status in ('PENDING', 'PROCESSING', 'UNKNOWN')
      order by created_at
      for update
    `;
    if (replacements.some((replacement) => replacement.status === "PROCESSING")) {
      throw new Error("REPLACEMENT_IN_PROGRESS");
    }
    if (replacements.some((replacement) => replacement.status === "UNKNOWN")) {
      throw new Error("REPLACEMENT_RECONCILIATION_REQUIRED");
    }

    const provider = order.payment_provider ?? "UNKNOWN";
    const [record] = await tx<OrderRefundRecord[]>`
      insert into private.order_refund_records (
        order_id, order_code_snapshot, amount, payment_provider_snapshot,
        external_reference, reason, recorded_by
      ) values (
        ${order.id}, ${order.order_code}, ${refundAmount}, ${provider},
        ${input.externalReference}, ${input.reason}, ${input.actorId ?? null}
      ) returning *
    `;
    if (!record) throw new Error("REFUND_RECORD_CREATE_FAILED");

    await tx`
      update private.fulfillment_jobs set status = 'CANCELLED', next_attempt_at = null,
        locked_at = null, locked_by = null, last_error_code = 'ORDER_REFUNDED',
        last_error_safe = 'Order refund recorded before fulfillment started', updated_at = now()
      where order_id = ${order.id} and status = 'PENDING'
    `;
    await tx`
      update private.support_case_replacements set status = 'CANCELLED',
        last_error_code = 'ORDER_REFUNDED', last_error_safe = 'Order refund recorded before replacement started',
        updated_at = now()
      where order_id = ${order.id} and status = 'PENDING'
    `;
    await releaseLocalInventoryForOrder(tx, {
      actorType: "ADMIN",
      orderCode: order.order_code,
      orderId: order.id,
      reason: "ORDER_FULL_REFUND",
    });
    await tx`
      update private.orders set status = 'DA_HOAN_TIEN', payment_status = 'REFUNDED',
        payment_review_required = false, payment_review_reason = null, updated_at = now()
      where id = ${order.id}
    `;
    await tx`
      insert into private.order_events (
        order_id, order_code, action, old_status, new_status, note, actor, metadata
      ) values (
        ${order.id}, ${order.order_code}, 'ORDER_REFUND_RECORDED', ${order.status},
        'DA_HOAN_TIEN', ${input.reason}, 'ADMIN',
        ${tx.json({ refundRecordId: record.id, externalReference: input.externalReference, amount: refundAmount })}
      )
    `;
    await writeAuditLog({
      actorId: input.actorId,
      actorType: "ADMIN",
      entityId: record.id,
      entityType: "PAYMENT",
      eventType: "ORDER_REFUND_RECORDED",
      metadata: { amount: refundAmount, externalReference: input.externalReference, reason: input.reason },
      orderId: order.id,
      outcome: "SUCCESS",
      sql: tx,
    });

    return { duplicate: false, ok: true, record, status: "REFUND_RECORDED" as const };
  });
}
