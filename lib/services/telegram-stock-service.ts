import "server-only";

import type { DatabaseTransaction } from "@/lib/database";

export async function refreshLocalInventoryTelegramStock(
  tx: DatabaseTransaction,
  shopProductId: string,
) {
  const [product] = await tx<Array<{
    id: string;
    show_on_telegram: boolean;
    stock_state: "AVAILABLE" | "OUT_OF_STOCK";
    stock_quantity: number;
  }>>`
    select shop_product.id,
      coalesce((to_jsonb(shop_product)->>'show_on_telegram')::boolean, false) as show_on_telegram,
      case when exists (
        select 1 from private.product_inventory_items inventory
        where inventory.shop_product_id = shop_product.id and inventory.status = 'AVAILABLE'
      ) then 'AVAILABLE' else 'OUT_OF_STOCK' end as stock_state,
      (
        select count(*)::int from private.product_inventory_items inventory
        where inventory.shop_product_id = shop_product.id and inventory.status = 'AVAILABLE'
      ) as stock_quantity
    from public.shop_products shop_product
    where shop_product.id = ${shopProductId}
      and shop_product.fulfillment_mode = 'LOCAL_INVENTORY'
    for update
  `;
  if (!product) return { changed: false, stockState: null };

  const [previous] = await tx<Array<{
    stock_state: string;
    stock_quantity: number | string | null;
    transition_seq: string | number;
  }>>`
    select stock_state, stock_quantity, transition_seq
    from private.telegram_product_stock_state
    where shop_product_id = ${shopProductId}
    for update
  `;
  if (!previous) {
    await tx`
      insert into private.telegram_product_stock_state (shop_product_id, stock_state, stock_quantity)
      values (${shopProductId}, ${product.stock_state}, ${product.stock_quantity})
      on conflict (shop_product_id) do nothing
    `;
    return { changed: false, stockState: product.stock_state };
  }

  const previousQuantity = previous.stock_quantity === null || previous.stock_quantity === undefined
    ? null
    : Number(previous.stock_quantity);
  const addedQuantity = product.stock_state === "AVAILABLE"
    && previousQuantity !== null
    && Number.isFinite(previousQuantity)
    && product.stock_quantity > previousQuantity
    ? product.stock_quantity - previousQuantity
    : previous.stock_state === "OUT_OF_STOCK" && product.stock_state === "AVAILABLE"
      ? product.stock_quantity
      : 0;

  if (previous.stock_state === product.stock_state && addedQuantity <= 0) {
    await tx`
      update private.telegram_product_stock_state
      set stock_quantity = ${product.stock_quantity}, observed_at = now()
      where shop_product_id = ${shopProductId}
    `;
    return { changed: false, stockState: product.stock_state };
  }

  const [state] = await tx<Array<{ transition_seq: string | number }>>`
    update private.telegram_product_stock_state
    set stock_state = ${product.stock_state}, stock_quantity = ${product.stock_quantity},
      transition_seq = transition_seq + 1, observed_at = now()
    where shop_product_id = ${shopProductId}
    returning transition_seq
  `;
  if (!state) return { changed: false, stockState: product.stock_state };

  const eventType = product.stock_state === "AVAILABLE"
    ? "PRODUCT_BACK_IN_STOCK"
    : "PRODUCT_OUT_OF_STOCK";
  const dedupeKey = `stock:${shopProductId}:${state.transition_seq}:${eventType}`;
  const [event] = product.show_on_telegram
    ? await tx<Array<{ id: string }>>`
        insert into private.notification_events (event_type, shop_product_id, dedupe_key, payload)
        values (${eventType}, ${shopProductId}, ${dedupeKey}, ${tx.json({
          stock_state: product.stock_state,
          previous_stock: previousQuantity,
          current_stock: product.stock_quantity,
          added_quantity: addedQuantity,
        })})
        on conflict (dedupe_key) do nothing
        returning id
      `
    : [];

  if (event) {
    await tx`
      insert into private.notification_deliveries (event_id, telegram_user_id, chat_id)
      select ${event.id}, telegram_user.telegram_user_id, telegram_user.chat_id
      from private.telegram_users telegram_user
      left join private.telegram_subscriptions subscription
        on subscription.telegram_user_id = telegram_user.telegram_user_id
        and subscription.shop_product_id = ${shopProductId}
      where telegram_user.notifications_enabled
        and not telegram_user.is_blocked
        and (${eventType} = 'PRODUCT_BACK_IN_STOCK' or subscription.notify_restock)
      on conflict (event_id, chat_id) do nothing
    `;
  }

  return { changed: true, stockState: product.stock_state };
}
