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
  },
) {
  const [existing] = await tx<ReservedInventoryItem[]>`
    select id, shop_product_id
    from private.product_inventory_items
    where reserved_order_id = ${input.orderId} and status = 'RESERVED'
    for update
  `;
  if (existing) {
    if (existing.shop_product_id !== input.shopProductId) {
      throw new Error("ORDER_INVENTORY_SOURCE_MISMATCH");
    }
    return existing;
  }

  const [available] = await tx<ReservedInventoryItem[]>`
    select id, shop_product_id
    from private.product_inventory_items
    where shop_product_id = ${input.shopProductId} and status = 'AVAILABLE'
    order by created_at, id
    for update skip locked
    limit 1
  `;
  if (!available) throw new Error("LOCAL_INVENTORY_OUT_OF_STOCK");

  const [reserved] = await tx<ReservedInventoryItem[]>`
    update private.product_inventory_items
    set status = 'RESERVED', reserved_order_id = ${input.orderId}, reserved_at = now()
    where id = ${available.id} and status = 'AVAILABLE'
    returning id, shop_product_id
  `;
  if (!reserved) throw new Error("LOCAL_INVENTORY_RESERVATION_CONFLICT");

  await tx`
    insert into private.order_events (order_id, order_code, action, old_status, new_status, actor, metadata)
    values (${input.orderId}, ${input.orderCode}, 'INVENTORY_HOLD_CREATED', null, null,
      ${input.actorType}, ${tx.json({ inventoryItemId: reserved.id, shopProductId: input.shopProductId })})
  `;
  await writeAuditLog({
    eventType: "INVENTORY_HOLD_CREATED",
    actorType: input.actorType,
    orderId: input.orderId,
    outcome: "SUCCESS",
    entityType: "INVENTORY_ITEM",
    entityId: reserved.id,
    metadata: { inventoryItemId: reserved.id, shopProductId: input.shopProductId },
    sql: tx,
  });
  await refreshLocalInventoryTelegramStock(tx, input.shopProductId);
  return reserved;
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
  const [held] = await tx<ReservedInventoryItem[]>`
    select id, shop_product_id
    from private.product_inventory_items
    where reserved_order_id = ${input.orderId} and status = 'RESERVED'
    for update
  `;
  if (!held) return null;

  const [released] = await tx<ReservedInventoryItem[]>`
    update private.product_inventory_items
    set status = 'AVAILABLE', reserved_order_id = null, reserved_at = null
    where id = ${held.id} and reserved_order_id = ${input.orderId} and status = 'RESERVED'
    returning id, shop_product_id
  `;
  if (!released) throw new Error("LOCAL_INVENTORY_RELEASE_CONFLICT");

  await tx`
    insert into private.order_events (order_id, order_code, action, old_status, new_status, actor, note, metadata)
    values (${input.orderId}, ${input.orderCode}, 'INVENTORY_HOLD_RELEASED', null, null,
      ${input.actorType}, ${input.reason.slice(0, 300)},
      ${tx.json({ inventoryItemId: released.id, shopProductId: released.shop_product_id, reason: input.reason })})
  `;
  await writeAuditLog({
    eventType: "INVENTORY_HOLD_RELEASED",
    actorType: input.actorType,
    orderId: input.orderId,
    outcome: "SUCCESS",
    entityType: "INVENTORY_ITEM",
    entityId: released.id,
    metadata: { inventoryItemId: released.id, shopProductId: released.shop_product_id, reason: input.reason },
    sql: tx,
  });
  await refreshLocalInventoryTelegramStock(tx, released.shop_product_id);
  return released;
}
