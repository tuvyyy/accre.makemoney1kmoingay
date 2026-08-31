import "server-only";

import { database, withTransaction } from "@/lib/database";
import type { Order, PaymentEvent, PaymentReviewReason } from "@/types";

type ResolvePaymentReviewInput = {
  actorId?: string | null;
  eventId: string;
  note: string;
  refundReference: string;
};

/** Records proof of an external refund. This function never sends money. */
export async function resolvePaymentReviewAsRefunded(input: ResolvePaymentReviewInput) {
  const [candidate] = await database()<Array<{ matched_order_id: string | null }>>`
    select matched_order_id from private.payment_events where id = ${input.eventId} limit 1
  `;
  if (!candidate) throw new Error("PAYMENT_EVENT_NOT_FOUND");

  return withTransaction(async (tx) => {
    let order: Order | null = null;
    if (candidate.matched_order_id) {
      [order] = await tx<Order[]>`
        select * from private.orders where id = ${candidate.matched_order_id} for update
      `;
    }
    const [event] = await tx<PaymentEvent[]>`
      select * from private.payment_events
      where id = ${input.eventId} and review_status = 'PENDING'
      for update
    `;
    if (!event) throw new Error("PAYMENT_REVIEW_NOT_PENDING");
    if (event.matched_order_id && (!order || order.id !== event.matched_order_id)) {
      throw new Error("PAYMENT_REVIEW_ORDER_CHANGED");
    }

    await tx`
      update private.payment_events set review_status = 'RESOLVED',
        review_resolution = 'REFUNDED', review_note = ${input.note},
        refund_reference = ${input.refundReference}, reviewed_at = now(),
        reviewed_by = ${input.actorId ?? null}
      where id = ${event.id} and review_status = 'PENDING'
    `;

    if (order) {
      const [nextPending] = await tx<Array<{ review_reason: PaymentReviewReason }>>`
        select review_reason from private.payment_events
        where matched_order_id = ${order.id} and review_status = 'PENDING'
        order by created_at limit 1
      `;
      if (nextPending) {
        await tx`
          update private.orders set payment_review_required = true,
            payment_review_reason = ${nextPending.review_reason}, updated_at = now()
          where id = ${order.id}
        `;
      } else if (order.status === "DA_HUY" || order.status === "DA_HOAN_TIEN") {
        await tx`
          update private.orders set status = 'DA_HOAN_TIEN', payment_status = 'REFUNDED',
            payment_review_required = false, payment_review_reason = null,
            updated_at = now()
          where id = ${order.id}
        `;
      } else {
        await tx`
          update private.orders set payment_review_required = false,
            payment_review_reason = null, updated_at = now()
          where id = ${order.id}
        `;
      }

      await tx`
        insert into private.order_events (
          order_id, order_code, action, old_status, new_status, note, actor, metadata
        ) values (
          ${order.id}, ${order.order_code}, 'PAYMENT_REVIEW_REFUND_RECORDED',
          ${order.status},
          ${!nextPending && (order.status === "DA_HUY" || order.status === "DA_HOAN_TIEN") ? "DA_HOAN_TIEN" : order.status},
          ${input.note}, 'ADMIN',
          ${tx.json({ paymentEventId: event.id, refundReference: input.refundReference, reviewReason: event.review_reason })}
        )
      `;
    }

    await tx`
      insert into private.audit_logs (
        event_type, actor_type, actor_id, order_id, outcome, entity_type, entity_id, metadata
      ) values (
        'PAYMENT_REVIEW_REFUND_RECORDED', 'ADMIN', ${input.actorId ?? null},
        ${order?.id ?? null}, 'SUCCESS', 'PAYMENT', ${event.id},
        ${tx.json({ refundReference: input.refundReference, reviewReason: event.review_reason, note: input.note })}
      )
    `;

    return {
      ok: true,
      orderCode: order?.order_code ?? null,
      status: "REFUND_RECORDED" as const,
      message: "Đã lưu bằng chứng hoàn tiền và đóng mục đối soát.",
    };
  });
}
