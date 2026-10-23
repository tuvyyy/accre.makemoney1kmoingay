import "server-only";

import type { DatabaseTransaction } from "@/lib/database";
import { writeAuditLog } from "@/lib/security/audit";
import { refreshLocalInventoryTelegramStock } from "@/lib/services/telegram-stock-service";

type ReservedInventoryItem = {
  id: string;
  shop_product_id: string;
};

export async function reserveLocalInventoryForOrder(
  tx: DatabaseTransaction,
  input: {
    actorType: "ADMIN" | "SYSTEM";
    orderCode: string;
    orderId: string;
    shopProductId: string;
    quantity?: number;
  },
) {
  const [order] = await tx<{ quantity: number }[]>`select quantity from private.orders where id = ${input.orderId} for update`;
  const quantity = order?.quantity ?? 1;
  if (!order) throw new Error("ORDER_NOT_FOUND");
  if (input.quantity !== undefined && input.quantity !== quantity) throw new Error("ORDER_QUANTITY_MISMATCH");
  const existing = await tx<ReservedInventoryItem[]>`
    select id, shop_product_id
    from private.product_inventory_items
    where reserved_order_id = ${input.orderId} and status = 'RESERVED'
    for update
  `;
  if (existing.length) {
    if (existing.length > quantity) throw new Error("ORDER_INVENTORY_QUANTITY_EXCEEDED");
    if (existing.some((item) => item.shop_product_id !== input.shopProductId)) {
      throw new Error("ORDER_INVENTORY_SOURCE_MISMATCH");
    }
    if (existing.length === quantity) return { ...existing[0], inventoryItemIds: existing.map((item) => item.id) };
  }

  const available = await tx<ReservedInventoryItem[]>`
    select id, shop_product_id
    from private.product_inventory_items
    where shop_product_id = ${input.shopProductId} and status = 'AVAILABLE'
    order by created_at, id
    for update skip locked
    limit ${quantity - existing.length}
  `;
  if (available.length !== quantity - existing.length) throw new Error("LOCAL_INVENTORY_OUT_OF_STOCK");

  const reserved = await tx<ReservedInventoryItem[]>`
    update private.product_inventory_items
    set status = 'RESERVED', reserved_order_id = ${input.orderId}, reserved_at = now()
    where id in ${tx(available.map((item) => item.id))} and status = 'AVAILABLE'
    returning id, shop_product_id
  `;
  if (reserved.length !== available.length) throw new Error("LOCAL_INVENTORY_RESERVATION_CONFLICT");
  const inventoryItemIds = [...existing, ...reserved].map((item) => item.id);

  await tx`
    insert into private.order_events (order_id, order_code, action, old_status, new_status, actor, metadata)
    values (${input.orderId}, ${input.orderCode}, 'INVENTORY_HOLD_CREATED', null, null,
      ${input.actorType}, ${tx.json({ inventoryItemId: reserved[0].id, inventoryItemIds, quantity, shopProductId: input.shopProductId })})
  `;
  await writeAuditLog({
    eventType: "INVENTORY_HOLD_CREATED",
    actorType: input.actorType,
    orderId: input.orderId,
    outcome: "SUCCESS",
    entityType: "INVENTORY_ITEM",
    entityId: reserved[0].id,
    metadata: { inventoryItemId: reserved[0].id, inventoryItemIds, quantity, shopProductId: input.shopProductId },
    sql: tx,
  });
  await refreshLocalInventoryTelegramStock(tx, input.shopProductId);
  return { ...reserved[0], inventoryItemIds };
}

export async function releaseLocalInventoryForOrder(
  tx: DatabaseTransaction,
  input: {
    actorType: "ADMIN" | "SYSTEM";
    orderCode: string;
    orderId: string;
    reason: string;
  },
) {
  const held = await tx<ReservedInventoryItem[]>`
    select id, shop_product_id
    from private.product_inventory_items
    where reserved_order_id = ${input.orderId} and status = 'RESERVED'
    for update
  `;
  if (!held.length) return null;

  const released = await tx<ReservedInventoryItem[]>`
    update private.product_inventory_items
    set status = 'AVAILABLE', reserved_order_id = null, reserved_at = null
    where reserved_order_id = ${input.orderId} and status = 'RESERVED'
    returning id, shop_product_id
  `;
  if (released.length !== held.length) throw new Error("LOCAL_INVENTORY_RELEASE_CONFLICT");
  const first = released[0];
  const inventoryItemIds = released.map((item) => item.id);

  await tx`
    insert into private.order_events (order_id, order_code, action, old_status, new_status, actor, note, metadata)
    values (${input.orderId}, ${input.orderCode}, 'INVENTORY_HOLD_RELEASED', null, null,
      ${input.actorType}, ${input.reason.slice(0, 300)},
      ${tx.json({ inventoryItemId: first.id, inventoryItemIds, shopProductId: first.shop_product_id, reason: input.reason })})
  `;
  await writeAuditLog({
    eventType: "INVENTORY_HOLD_RELEASED",
    actorType: input.actorType,
    orderId: input.orderId,
    outcome: "SUCCESS",
    entityType: "INVENTORY_ITEM",
    entityId: first.id,
    metadata: { inventoryItemId: first.id, inventoryItemIds, shopProductId: first.shop_product_id, reason: input.reason },
    sql: tx,
  });
  await refreshLocalInventoryTelegramStock(tx, first.shop_product_id);
  return { ...first, inventoryItemIds };
}
