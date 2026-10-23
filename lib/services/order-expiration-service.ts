import "server-only";

import { database, withTransaction } from "@/lib/database";
import { enqueueTelegramOrderExpirationNotification } from "@/lib/db/telegram-notifications";
import { writeAuditLog } from "@/lib/security/audit";
import { releaseLocalInventoryForOrder } from "@/lib/services/order-inventory-reservation";
import { releaseVoucherForOrderInTransaction } from "@/lib/services/voucher-service";
import type { Order } from "@/types";

type ExpirableOrder = Order & { deadline_passed: boolean };

export async function expireUnpaidOrder(
  orderCode: string,
  options: { reason?: string } = {},
) {
  return withTransaction(async (tx) => {
    const [order] = await tx<ExpirableOrder[]>`
      select target_order.*,
        (target_order.payment_expires_at is not null and target_order.payment_expires_at <= now()) as deadline_passed
      from private.orders target_order
      where target_order.order_code = ${orderCode}
      for update
    `;
    if (!order) return { ok: false as const, status: "NOT_FOUND", message: "Order not found" };
    if (order.status !== "CHO_THANH_TOAN" || order.payment_status === "PAID") {
      return { ok: true as const, status: order.status, message: "Order is no longer awaiting payment" };
    }
    if (!order.deadline_passed) {
      return { ok: true as const, status: "PENDING", message: "Payment hold is still active" };
    }

    const reason = options.reason ?? "Payment deadline expired";
    await tx`
      update private.orders
      set status = 'DA_HUY', payment_status = 'CANCELLED', note = ${reason}, updated_at = now()
      where id = ${order.id} and status = 'CHO_THANH_TOAN' and payment_status is distinct from 'PAID'
    `;
    if (order.voucher_id) {
      const voucherTransition = await releaseVoucherForOrderInTransaction(tx, order.id);
      if (!voucherTransition?.ok) {
        throw new Error(`VOUCHER_RELEASE_FAILED:${voucherTransition?.errorCode ?? "RESERVATION_NOT_FOUND"}`);
      }
    }
    const releasedInventory = await releaseLocalInventoryForOrder(tx, {
      actorType: "SYSTEM",
      orderCode: order.order_code,
      orderId: order.id,
      reason: "PAYMENT_DEADLINE_EXPIRED",
    });
    await tx`
      insert into private.order_events (
        order_id, order_code, action, old_status, new_status, note, actor, metadata
      ) values (
        ${order.id}, ${order.order_code}, 'PAYMENT_LINK_EXPIRED', 'CHO_THANH_TOAN',
        'DA_HUY', ${reason}, 'SYSTEM',
        ${tx.json({ inventoryReleased: Boolean(releasedInventory), paymentProvider: order.payment_provider })}
      )
    `;
    await enqueueTelegramOrderExpirationNotification(tx, order.id);
    await writeAuditLog({
      eventType: "PAYMENT_LINK_EXPIRED",
      actorType: "SYSTEM",
      orderId: order.id,
      outcome: "SUCCESS",
      visitorId: order.visitor_id,
      visitorSessionId: order.visitor_session_id,
      entityType: "ORDER",
      entityId: order.id,
      metadata: {
        inventoryReleased: Boolean(releasedInventory),
        paymentProvider: order.payment_provider,
        reason,
      },
      sql: tx,
    });
    return {
      ok: true as const,
      status: "EXPIRED",
      inventoryReleased: Boolean(releasedInventory),
      message: "Payment hold expired and reserved resources were released",
    };
  });
}

export async function getExpiredPendingOrders(limit = 20) {
  const boundedLimit = Math.max(1, Math.min(limit, 100));
  return database()<Array<{ order_code: string; payos_order_code: number | null }>>`
    select order_code, payos_order_code
    from private.orders
    where status = 'CHO_THANH_TOAN'
      and (payment_status = 'PENDING' or (payment_status is null and payos_order_code is null))
      and payment_expires_at is not null
      and payment_expires_at <= now()
    order by payment_expires_at, id
    limit ${boundedLimit}
  `;
}
