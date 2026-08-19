import "server-only";

import { withTransaction } from "@/lib/database";
import { decryptDeliveryData, encryptDeliveryData } from "@/lib/security/crypto";
import { createOriginalFulfillmentRecord } from "@/lib/services/order-fulfillment-records";
import { writeAuditLog } from "@/lib/security/audit";
import type { FulfillmentJob, Order } from "@/types";
import { refreshLocalInventoryTelegramStock } from "@/lib/services/telegram-stock-service";

type InventoryCipherRow = {
  id: string;
  status: "AVAILABLE" | "RESERVED" | "DELIVERED";
  delivery_ciphertext: Buffer;
  delivery_iv: Buffer;
  delivery_auth_tag: Buffer;
  delivery_key_version: number;
};

export async function fulfillOrderFromLocalInventory(input: {
  job: FulfillmentJob;
  orderId: string;
  actor: string;
}) {
  return withTransaction(async (tx) => {
    const [order] = await tx<Order[]>`
      select * from private.orders where id = ${input.orderId} for update
    `;
    if (!order) return { ok: false as const, code: "ORDER_NOT_FOUND", message: "Order not found" };
    if (order.fulfillment_type !== "LOCAL_INVENTORY") {
      return { ok: false as const, code: "LOCAL_INVENTORY_ORDER_REQUIRED", message: "Order does not use local inventory" };
    }
    if (order.status === "DA_GIAO_HANG") {
      await tx`
        update private.fulfillment_jobs set status = 'SUCCESS', locked_at = null,
          locked_by = null, updated_at = now()
        where id = ${input.job.id}
      `;
      return { ok: true as const, status: "SUCCESS", message: "Order was already delivered" };
    }
    if (order.payment_status !== "PAID" || !order.paid_at
      || !["DA_THANH_TOAN", "DANG_XU_LY", "CHO_XU_LY_THU_CONG"].includes(order.status)) {
      await tx`
        update private.fulfillment_jobs set status = 'CANCELLED',
          last_error_code = 'ORDER_NOT_PAID', last_error_safe = 'Order is not paid',
          locked_at = null, locked_by = null, updated_at = now()
        where id = ${input.job.id}
      `;
      return { ok: false as const, code: "ORDER_NOT_PAID", message: "Order is not paid" };
    }
    if (!order.shop_product_id) {
      throw new Error("Local inventory order is missing its shop product snapshot");
    }

    await refreshLocalInventoryTelegramStock(tx, order.shop_product_id);

    let [item] = await tx<InventoryCipherRow[]>`
      select id, status, delivery_ciphertext, delivery_iv, delivery_auth_tag, delivery_key_version
      from private.product_inventory_items
      where reserved_order_id = ${order.id}
      for update
    `;

    if (!item) {
      [item] = await tx<InventoryCipherRow[]>`
        select id, status, delivery_ciphertext, delivery_iv, delivery_auth_tag, delivery_key_version
        from private.product_inventory_items
        where shop_product_id = ${order.shop_product_id}
          and status = 'AVAILABLE'
        order by created_at, id
        for update skip locked
        limit 1
      `;
    }

    if (!item) {
      const safeNote = "Hết hàng trong kho nội bộ.";
      await tx`
        update private.orders set status = 'CHO_XU_LY_THU_CONG', note = ${safeNote}, updated_at = now()
        where id = ${order.id}
      `;
      await tx`
        update private.fulfillment_jobs set status = 'CANCELLED',
          last_error_code = 'LOCAL_INVENTORY_OUT_OF_STOCK', last_error_safe = ${safeNote},
          next_attempt_at = null, locked_at = null, locked_by = null, updated_at = now()
        where id = ${input.job.id}
      `;
      await tx`
        insert into private.order_events (order_id, order_code, action, old_status, new_status, actor, metadata)
        values (${order.id}, ${order.order_code}, 'LOCAL_INVENTORY_OUT_OF_STOCK', ${order.status},
          'CHO_XU_LY_THU_CONG', ${input.actor}, ${tx.json({ shopProductId: order.shop_product_id })})
      `;
      await writeAuditLog({
        eventType: "LOCAL_INVENTORY_OUT_OF_STOCK", actorType: "SYSTEM", orderId: order.id,
        outcome: "FAILURE", entityType: "ORDER", entityId: order.id,
        metadata: { shopProductId: order.shop_product_id, orderId: order.id, orderCode: order.order_code }, sql: tx,
      });
      await refreshLocalInventoryTelegramStock(tx, order.shop_product_id);
      return { ok: false as const, code: "LOCAL_INVENTORY_OUT_OF_STOCK", status: "WAITING_FOR_ADMIN", message: safeNote };
    }

    if (item.status === "AVAILABLE") {
      const [reserved] = await tx<{ id: string }[]>`
        update private.product_inventory_items
        set status = 'RESERVED', reserved_order_id = ${order.id}, reserved_at = now()
        where id = ${item.id} and status = 'AVAILABLE'
        returning id
      `;
      if (!reserved) throw new Error("Inventory item changed before reservation");
      await writeAuditLog({
        eventType: "INVENTORY_ITEM_RESERVED", actorType: "SYSTEM", orderId: order.id,
        outcome: "SUCCESS", entityType: "INVENTORY_ITEM", entityId: item.id,
        metadata: { inventoryItemId: item.id, shopProductId: order.shop_product_id, orderId: order.id, orderCode: order.order_code }, sql: tx,
      });
    }

    const payload = decryptDeliveryData({
      ciphertext: item.delivery_ciphertext,
      iv: item.delivery_iv,
      authTag: item.delivery_auth_tag,
      keyVersion: item.delivery_key_version,
    });
    if (typeof payload.content !== "string" || !payload.content.trim()) {
      throw new Error("Inventory delivery payload is invalid");
    }
    const encryptedOrderDelivery = encryptDeliveryData(payload);

    const [updated] = await tx<Order[]>`
      update private.orders set status = 'DA_GIAO_HANG',
        delivery_ciphertext = ${encryptedOrderDelivery.ciphertext},
        delivery_iv = ${encryptedOrderDelivery.iv},
        delivery_auth_tag = ${encryptedOrderDelivery.authTag},
        delivery_key_version = ${encryptedOrderDelivery.keyVersion},
        api_result = null, note = null, updated_at = now()
      where id = ${order.id}
        and status in ('DA_THANH_TOAN', 'DANG_XU_LY', 'CHO_XU_LY_THU_CONG')
      returning *
    `;
    if (!updated) throw new Error("Order changed before local inventory delivery commit");

    const [deliveredItem] = await tx<{ id: string }[]>`
      update private.product_inventory_items
      set status = 'DELIVERED', delivered_order_id = ${order.id}, delivered_at = now()
      where id = ${item.id} and reserved_order_id = ${order.id}
        and status in ('RESERVED', 'DELIVERED')
      returning id
    `;
    if (!deliveredItem) throw new Error("Reserved inventory item could not be delivered");

    await tx`
      update private.fulfillment_jobs set status = 'SUCCESS', response_received_at = now(),
        last_error_code = null, last_error_safe = null, next_attempt_at = null,
        locked_at = null, locked_by = null, updated_at = now()
      where id = ${input.job.id} and status = 'PROCESSING'
    `;
    await createOriginalFulfillmentRecord(tx, {
      orderId: order.id,
      metadata: { inventoryItemId: item.id, fulfillmentJobId: input.job.id, source: "LOCAL_INVENTORY" },
    });
    await tx`
      insert into private.order_events (order_id, order_code, action, old_status, new_status, actor, metadata)
      values (${order.id}, ${order.order_code}, 'FULFILLMENT_SUCCESS', ${order.status}, 'DA_GIAO_HANG',
        ${input.actor}, ${tx.json({ inventoryItemId: item.id, source: "LOCAL_INVENTORY" })})
    `;
    await writeAuditLog({
      eventType: "INVENTORY_ITEM_DELIVERED", actorType: "SYSTEM", orderId: order.id,
      outcome: "SUCCESS", entityType: "INVENTORY_ITEM", entityId: item.id,
      metadata: { inventoryItemId: item.id, shopProductId: order.shop_product_id, orderId: order.id, orderCode: order.order_code }, sql: tx,
    });
    await refreshLocalInventoryTelegramStock(tx, order.shop_product_id);
    return { ok: true as const, status: "SUCCESS", inventoryItemId: item.id, message: "Order delivered from local inventory" };
  });
}
