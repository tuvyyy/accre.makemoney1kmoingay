import "server-only";

import type { DatabaseTransaction } from "@/lib/database";
import type { OrderFulfillmentRecord } from "@/types";

type CreateOriginalFulfillmentRecordInput = {
  orderId: string;
  actorId?: string | null;
  actorType?: "ADMIN" | "SYSTEM";
  providerOrderId?: string | null;
  metadata?: Record<string, unknown>;
};

/** Inserts the immutable source snapshot after an order has been marked delivered. */
export async function createOriginalFulfillmentRecord(
  tx: DatabaseTransaction,
  input: CreateOriginalFulfillmentRecordInput,
) {
  const [record] = await tx<OrderFulfillmentRecord[]>`
    insert into private.order_fulfillment_records (
      order_id, order_code, record_type,
      shop_product_id_snapshot, shop_product_name_snapshot,
      provider_id, provider_code_snapshot, provider_name_snapshot,
      provider_product_id, external_product_id_snapshot, provider_product_name_snapshot,
      provider_order_id, cost_price_snapshot, sell_price_snapshot,
      warranty_policy_snapshot, delivered_at,
      delivery_ciphertext, delivery_iv, delivery_auth_tag, delivery_key_version,
      metadata
    )
    select
      orders.id, orders.order_code, 'ORIGINAL',
      orders.shop_product_id, orders.product_name,
      orders.provider_id, provider.code, provider.name,
      orders.provider_product_id, orders.external_product_id, provider_product.name,
      ${input.providerOrderId ?? null}, orders.cost_price, orders.sell_price,
      orders.warranty_policy_snapshot, orders.delivered_at,
      orders.delivery_ciphertext, orders.delivery_iv, orders.delivery_auth_tag, orders.delivery_key_version,
      ${tx.json(JSON.parse(JSON.stringify(input.metadata ?? {})))}
    from private.orders orders
    left join private.providers provider on provider.id = orders.provider_id
    left join private.provider_products provider_product on provider_product.id = orders.provider_product_id
    where orders.id = ${input.orderId}
      and orders.status = 'DA_GIAO_HANG'
      and orders.delivered_at is not null
    on conflict (order_id) where record_type = 'ORIGINAL' do nothing
    returning *
  `;

  if (record) {
    const actorType = input.actorType ?? "SYSTEM";
    await tx`
      insert into private.audit_logs (event_type, actor_type, actor_id, order_id, outcome, entity_type, entity_id, metadata)
      values ('FULFILLMENT_RECORD_CREATED', ${actorType}, ${input.actorId ?? null}, ${input.orderId}, 'SUCCESS',
        'ORDER_FULFILLMENT_RECORD', ${record.id},
        ${tx.json({ recordType: "ORIGINAL", hasProviderOrderId: Boolean(input.providerOrderId) })})
    `;
    await tx`
      insert into private.audit_logs (event_type, actor_type, actor_id, order_id, outcome, entity_type, entity_id, metadata)
      values ('ORDER_DELIVERED', ${actorType}, ${input.actorId ?? null}, ${input.orderId}, 'SUCCESS',
        'ORDER', ${input.orderId},
        ${tx.json({ fulfillmentRecordId: record.id, recordType: "ORIGINAL" })})
    `;
  }
  return record ?? null;
}
