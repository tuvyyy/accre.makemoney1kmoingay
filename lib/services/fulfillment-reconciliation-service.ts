import "server-only";

import { randomUUID } from "node:crypto";
import { withTransaction } from "@/lib/database";
import { encryptDeliveryData } from "@/lib/security/crypto";
import { createOriginalFulfillmentRecord } from "@/lib/services/order-fulfillment-records";
import type { FulfillmentJob, Order } from "@/types";

export type FulfillmentReconciliationOutcome = "CONFIRMED_NOT_CREATED" | "CONFIRMED_DELIVERED";

type ReconcileUnknownFulfillmentInput = {
  actorId?: string | null;
  deliveryContent?: string;
  orderCode: string;
  outcome: FulfillmentReconciliationOutcome;
  providerOrderId?: string | null;
  reason: string;
};

/**
 * Closes an UNKNOWN provider call only after an admin has checked the provider.
 * The old attempt is immutable history. A confirmed-safe retry always gets a
 * new job and idempotency key; a confirmed delivery never calls the provider.
 */
export async function reconcileUnknownFulfillment(input: ReconcileUnknownFulfillmentInput) {
  return withTransaction(async (tx) => {
    const [order] = await tx<Order[]>`
      select * from private.orders where order_code = ${input.orderCode} for update
    `;
    if (!order) throw new Error("ORDER_NOT_FOUND");
    if (order.payment_review_required) throw new Error("PAYMENT_REVIEW_REQUIRED");
    if (order.payment_status !== "PAID" || !order.paid_at) throw new Error("ORDER_NOT_PAID");
    if (["DA_HUY", "DA_HOAN_TIEN"].includes(order.status)) throw new Error("ORDER_FINALIZED");

    const [job] = await tx<FulfillmentJob[]>`
      select * from private.fulfillment_jobs
      where order_id = ${order.id}
        and status = 'UNKNOWN'
        and reconciliation_status = 'PENDING'
      order by reconciliation_required_at desc nulls last, created_at desc
      limit 1
      for update
    `;
    if (!job) throw new Error("RECONCILIATION_NOT_PENDING");

    const resolvedAt = new Date().toISOString();
    const resolutionMetadata = {
      reconciliationOutcome: input.outcome,
      reconciledAt: resolvedAt,
      reconciledBy: input.actorId ?? null,
    };

    if (input.outcome === "CONFIRMED_NOT_CREATED") {
      await tx`
        update private.fulfillment_jobs set
          status = 'CANCELLED', reconciliation_status = 'CONFIRMED_NOT_CREATED',
          reconciled_at = now(), reconciled_by = ${input.actorId ?? null},
          reconciliation_note = ${input.reason}, next_attempt_at = null,
          locked_at = null, locked_by = null,
          metadata = coalesce(metadata, '{}'::jsonb) || ${tx.json(resolutionMetadata)},
          updated_at = now()
        where id = ${job.id} and status = 'UNKNOWN' and reconciliation_status = 'PENDING'
      `;

      const [nextJob] = await tx<FulfillmentJob[]>`
        insert into private.fulfillment_jobs (
          order_id, order_code, provider_code, idempotency_key,
          status, attempts, max_attempts, metadata
        ) values (
          ${order.id}, ${order.order_code}, ${job.provider_code},
          ${`fulfillment:${order.id}:reconciled:${randomUUID()}`},
          'PENDING', 0, ${job.max_attempts},
          ${tx.json({ queuedBy: "ADMIN_RECONCILIATION", reconciledFromJobId: job.id })}
        )
        returning *
      `;
      if (!nextJob) throw new Error("RETRY_JOB_CREATE_FAILED");

      await tx`
        update private.orders set status = 'DA_THANH_TOAN',
          note = 'Admin confirmed the previous provider request did not create an order.',
          updated_at = now()
        where id = ${order.id}
      `;
      await tx`
        insert into private.order_events (
          order_id, order_code, action, old_status, new_status, note, actor, metadata
        ) values (
          ${order.id}, ${order.order_code}, 'FULFILLMENT_RECONCILED_NOT_CREATED',
          ${order.status}, 'DA_THANH_TOAN', ${input.reason}, 'ADMIN',
          ${tx.json({ previousJobId: job.id, nextJobId: nextJob.id })}
        )
      `;
      await tx`
        insert into private.audit_logs (
          event_type, actor_type, actor_id, order_id, outcome, entity_type, entity_id, metadata
        ) values (
          'FULFILLMENT_RECONCILED_NOT_CREATED', 'ADMIN', ${input.actorId ?? null},
          ${order.id}, 'SUCCESS', 'FULFILLMENT_JOB', ${job.id},
          ${tx.json({ nextJobId: nextJob.id, reason: input.reason })}
        )
      `;
      return {
        ok: true,
        status: "RETRY_QUEUED" as const,
        message: "Đã ghi nhận nguồn chưa tạo đơn và đưa một lượt giao mới vào hàng chờ.",
      };
    }

    const deliveryContent = input.deliveryContent?.trim() ?? "";
    if (!deliveryContent) throw new Error("DELIVERY_CONTENT_REQUIRED");
    const encrypted = encryptDeliveryData({
      type: "PROVIDER_RECONCILED_DELIVERY",
      content: deliveryContent,
    });
    const providerOrderId = input.providerOrderId?.trim() || job.provider_order_id || null;

    const [deliveredOrder] = await tx<Order[]>`
      update private.orders set
        status = 'DA_GIAO_HANG', delivery_ciphertext = ${encrypted.ciphertext},
        delivery_iv = ${encrypted.iv}, delivery_auth_tag = ${encrypted.authTag},
        delivery_key_version = ${encrypted.keyVersion}, api_result = null,
        note = null, updated_at = now()
      where id = ${order.id}
        and status in ('DA_THANH_TOAN', 'DANG_GOI_API', 'DANG_XU_LY', 'LOI_API', 'CHO_XU_LY_THU_CONG')
      returning *
    `;
    if (!deliveredOrder) throw new Error("ORDER_CHANGED_BEFORE_RECONCILIATION");

    await tx`
      update private.fulfillment_jobs set
        status = 'SUCCESS', reconciliation_status = 'CONFIRMED_DELIVERED',
        reconciled_at = now(), reconciled_by = ${input.actorId ?? null},
        reconciliation_note = ${input.reason}, provider_order_id = ${providerOrderId},
        response_received_at = coalesce(response_received_at, now()),
        next_attempt_at = null, locked_at = null, locked_by = null,
        metadata = coalesce(metadata, '{}'::jsonb) || ${tx.json(resolutionMetadata)},
        updated_at = now()
      where id = ${job.id} and status = 'UNKNOWN' and reconciliation_status = 'PENDING'
    `;
    await createOriginalFulfillmentRecord(tx, {
      actorId: input.actorId,
      actorType: "ADMIN",
      metadata: { fulfillmentJobId: job.id, source: "ADMIN_PROVIDER_RECONCILIATION" },
      orderId: order.id,
      providerOrderId,
    });
    await tx`
      insert into private.order_events (
        order_id, order_code, action, old_status, new_status, note, actor, metadata
      ) values (
        ${order.id}, ${order.order_code}, 'FULFILLMENT_RECONCILED_DELIVERED',
        ${order.status}, 'DA_GIAO_HANG', ${input.reason}, 'ADMIN',
        ${tx.json({ jobId: job.id, providerOrderId })}
      )
    `;
    await tx`
      insert into private.audit_logs (
        event_type, actor_type, actor_id, order_id, outcome, entity_type, entity_id, metadata
      ) values (
        'FULFILLMENT_RECONCILED_DELIVERED', 'ADMIN', ${input.actorId ?? null},
        ${order.id}, 'SUCCESS', 'FULFILLMENT_JOB', ${job.id},
        ${tx.json({ hasProviderOrderId: Boolean(providerOrderId), reason: input.reason })}
      )
    `;

    return {
      ok: true,
      status: "DELIVERED" as const,
      message: "Đã ghi nhận kết quả từ nguồn và giao hàng cho khách.",
    };
  });
}
