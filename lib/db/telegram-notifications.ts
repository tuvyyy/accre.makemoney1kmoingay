import "server-only";

import { randomUUID } from "node:crypto";
import { database, withDatabaseReadRetry, withTransaction, type DatabaseTransaction } from "@/lib/database";
import { writeAuditLog } from "@/lib/security/audit";
import type { TelegramUser } from "@/lib/telegram/types";

export type TelegramNotificationEventType =
  | "PAYMENT_SUCCESS"
  | "ORDER_PROCESSING"
  | "ORDER_DELIVERED"
  | "ORDER_FAILED"
  | "ORDER_REPLACED"
  | "ORDER_EXPIRED"
  | "SALE_CONFIRMED"
  | "PRODUCT_OUT_OF_STOCK"
  | "PRODUCT_BACK_IN_STOCK"
  | "ADMIN_BROADCAST";

export type TelegramNotificationDelivery = {
  id: string;
  event_id: string;
  telegram_user_id: string | null;
  chat_id: string;
  status: "PROCESSING";
  attempts: number;
  event_type: TelegramNotificationEventType;
  shop_product_id: string | null;
  order_code: string | null;
  payload: Record<string, unknown>;
};

export type TelegramNotificationProduct = {
  id: string;
  name: string;
  slug: string;
  sell_price: number;
  stock_status: string;
  stock_quantity: number | null;
  stock_known: boolean;
  latest_stock_event_id?: string | null;
};

export type TelegramAdminStats = {
  registered: number;
  enabled: number;
  blocked: number;
  pending: number;
  failed: number;
  sent: number;
};

export async function enqueueTelegramOrderExpirationNotification(
  tx: DatabaseTransaction,
  orderId: string,
) {
  const [event] = await tx<Array<{ id: string }>>`
    insert into private.notification_events (event_type, shop_product_id, order_code, dedupe_key, payload)
    select 'ORDER_EXPIRED', target_order.shop_product_id, target_order.order_code,
      'order:' || target_order.order_code || ':ORDER_EXPIRED', '{}'::jsonb
    from private.orders target_order
    where target_order.id = ${orderId}
      and target_order.status = 'DA_HUY' and target_order.payment_status = 'CANCELLED'
      and exists (select 1 from private.telegram_order_links link where link.order_id = target_order.id)
    on conflict (dedupe_key) do nothing
    returning id
  `;
  if (!event) return;
  await tx`
    insert into private.notification_deliveries (event_id, telegram_user_id, chat_id)
    select ${event.id}, link.telegram_user_id, link.chat_id
    from private.telegram_order_links link
    join private.telegram_users recipient on recipient.telegram_user_id = link.telegram_user_id
    where link.order_id = ${orderId} and not recipient.is_blocked
    on conflict (event_id, chat_id) do nothing
  `;
}

export async function enqueueTelegramOrderReplacementNotification(
  tx: DatabaseTransaction,
  input: { orderId: string; orderCode: string; shopProductId: string | null; replacementId: string },
) {
  const [event] = await tx<Array<{ id: string }>>`
    insert into private.notification_events (
      event_type, shop_product_id, order_code, dedupe_key, payload
    )
    select 'ORDER_REPLACED', ${input.shopProductId}, ${input.orderCode},
      ${`order:${input.orderCode}:ORDER_REPLACED:${input.replacementId}`},
      ${tx.json({ replacement_id: input.replacementId })}
    from private.telegram_order_links order_link
    where order_link.order_id = ${input.orderId}
    on conflict (dedupe_key) do nothing
    returning id
  `;
  if (!event) return 0;

  const queued = await tx<Array<{ id: string }>>`
    insert into private.notification_deliveries (event_id, telegram_user_id, chat_id)
    select ${event.id}, order_link.telegram_user_id, order_link.chat_id
    from private.telegram_order_links order_link
    join private.telegram_users telegram_user
      on telegram_user.telegram_user_id = order_link.telegram_user_id
    where order_link.order_id = ${input.orderId}
      and not telegram_user.is_blocked
    on conflict (event_id, chat_id) do nothing
    returning id
  `;
  return queued.length;
}

export async function enqueueTelegramProductPublishedNotification(
  tx: DatabaseTransaction,
  shopProductId: string,
) {
  const [event] = await tx<Array<{ id: string }>>`
    insert into private.notification_events (
      event_type, shop_product_id, dedupe_key, payload
    )
    select 'ADMIN_BROADCAST', shop_product.id,
      ${`product:${shopProductId}:PRODUCT_PUBLISHED`},
      ${tx.json({ kind: "PRODUCT_PUBLISHED", source: "CATALOG_PUBLISH" })}
    from public.shop_products shop_product
    where shop_product.id = ${shopProductId}
      and shop_product.is_active
      and coalesce((to_jsonb(shop_product)->>'show_on_telegram')::boolean, false)
    on conflict (dedupe_key) do nothing
    returning id
  `;
  if (!event) return 0;

  const queued = await tx<Array<{ id: string }>>`
    insert into private.notification_deliveries (event_id, telegram_user_id, chat_id)
    select ${event.id}, telegram_user_id, chat_id
    from private.telegram_users
    where notifications_enabled and not is_blocked
    on conflict (event_id, chat_id) do nothing
    returning id
  `;
  return queued.length;
}

function cleanText(value: string | undefined, max: number) {
  const clean = value?.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  return clean || null;
}

export async function upsertTelegramUser(input: {
  user: TelegramUser;
  chatId: number;
}) {
  const [row] = await database()<Array<{ telegram_user_id: string }>>`
    insert into private.telegram_users (
      telegram_user_id, chat_id, username, first_name, last_name, is_blocked, last_seen_at
    ) values (
      ${input.user.id}, ${input.chatId}, ${cleanText(input.user.username, 64)},
      ${cleanText(input.user.first_name, 128)}, ${cleanText(input.user.last_name, 128)}, false, now()
    )
    on conflict (telegram_user_id) do update set
      chat_id = excluded.chat_id,
      username = excluded.username,
      first_name = excluded.first_name,
      last_name = excluded.last_name,
      is_blocked = false,
      last_seen_at = now()
    returning telegram_user_id
  `;
  return row ?? null;
}

export async function isTelegramProductFollowed(telegramUserId: number, shopProductId: string) {
  const [row] = await database()<Array<{ followed: boolean }>>`
    select exists (
      select 1 from private.telegram_subscriptions
      where telegram_user_id = ${telegramUserId}
        and shop_product_id = ${shopProductId}
        and notify_restock
    ) as followed
  `;
  return row?.followed === true;
}

export async function setTelegramProductFollow(input: {
  telegramUserId: number;
  shopProductId: string;
  enabled: boolean;
}) {
  if (input.enabled) {
    await database()`
      insert into private.telegram_subscriptions (telegram_user_id, shop_product_id, notify_restock)
      values (${input.telegramUserId}, ${input.shopProductId}, true)
      on conflict (telegram_user_id, shop_product_id) do update set notify_restock = true
    `;
  } else {
    await database()`
      delete from private.telegram_subscriptions
      where telegram_user_id = ${input.telegramUserId} and shop_product_id = ${input.shopProductId}
    `;
  }
  await writeAuditLog({
    eventType: input.enabled ? "TELEGRAM_SUBSCRIPTION_ENABLED" : "TELEGRAM_SUBSCRIPTION_DISABLED",
    actorType: "ANONYMOUS",
    outcome: "SUCCESS",
    entityType: "SHOP_PRODUCT",
    entityId: input.shopProductId,
    metadata: { telegramUserId: String(input.telegramUserId) },
  });
}

export async function getTelegramNotificationPreferences(telegramUserId: number) {
  const [user] = await database()<Array<{ notifications_enabled: boolean }>>`
    select notifications_enabled from private.telegram_users
    where telegram_user_id = ${telegramUserId}
  `;
  const products = await database()<Array<{ id: string; name: string; slug: string }>>`
    select shop_product.id, shop_product.name, shop_product.slug
    from private.telegram_subscriptions subscription
    join public.shop_products shop_product on shop_product.id = subscription.shop_product_id
    where subscription.telegram_user_id = ${telegramUserId} and subscription.notify_restock
      and shop_product.is_active
      and coalesce((to_jsonb(shop_product)->>'show_on_telegram')::boolean, false)
    order by lower(shop_product.name), shop_product.id
    limit 50
  `;
  return { enabled: user?.notifications_enabled !== false, products };
}

export async function setTelegramNotificationsEnabled(telegramUserId: number, enabled: boolean) {
  await database()`
    update private.telegram_users
    set notifications_enabled = ${enabled}, last_seen_at = now()
    where telegram_user_id = ${telegramUserId}
  `;
  await writeAuditLog({
    eventType: enabled ? "TELEGRAM_NOTIFICATIONS_ENABLED" : "TELEGRAM_NOTIFICATIONS_DISABLED",
    actorType: "ANONYMOUS",
    outcome: "SUCCESS",
    entityType: "TELEGRAM_USER",
    metadata: { telegramUserId: String(telegramUserId) },
  });
}

export async function claimTelegramNotificationDeliveries(
  limit = 25,
  orderCode?: string,
  eventId?: string,
  eventType?: TelegramNotificationEventType,
): Promise<TelegramNotificationDelivery[]> {
  const safeLimit = Math.min(50, Math.max(1, Math.floor(limit)));
  return withTransaction(async (tx) => {
    await tx`
      update private.notification_deliveries
      set status = 'FAILED', locked_at = null,
        last_error = coalesce(last_error, 'Worker lease expired after final attempt')
      where status = 'PROCESSING' and attempts >= 5
        and locked_at < now() - interval '10 minutes'
    `;
    const rows = await tx<TelegramNotificationDelivery[]>`
    with candidates as (
      select delivery.id
      from private.notification_deliveries delivery
      join private.notification_events queued_event on queued_event.id = delivery.event_id
        where ((
          delivery.status in ('PENDING', 'RETRY')
          and delivery.next_attempt_at <= now()
        ) or (
          delivery.status = 'PROCESSING'
          and delivery.locked_at < now() - interval '10 minutes'
          ))
          and (${orderCode ?? null}::text is null or exists (
            select 1 from private.notification_events scoped_event
            where scoped_event.id = delivery.event_id
              and scoped_event.order_code = ${orderCode ?? null}
          ))
          and (${eventId ?? null}::uuid is null or delivery.event_id = ${eventId ?? null}::uuid)
          and (${eventType ?? null}::text is null or queued_event.event_type = ${eventType ?? null})
      order by
        case when queued_event.event_type in ('ORDER_DELIVERED', 'ORDER_REPLACED', 'ORDER_FAILED', 'ORDER_EXPIRED') then 0
          when queued_event.event_type = 'SALE_CONFIRMED' then 2 else 1 end,
        delivery.next_attempt_at, delivery.created_at
      for update of delivery skip locked
      limit ${safeLimit}
    ), claimed as (
      update private.notification_deliveries delivery
      set status = 'PROCESSING', attempts = delivery.attempts + 1, locked_at = now()
      from candidates
      where delivery.id = candidates.id and delivery.attempts < 5
      returning delivery.*
    )
    select claimed.id, claimed.event_id, claimed.telegram_user_id, claimed.chat_id,
      claimed.status, claimed.attempts, event.event_type, event.shop_product_id,
      event.order_code, event.payload
    from claimed
    join private.notification_events event on event.id = claimed.event_id
    order by
      case when event.event_type in ('ORDER_DELIVERED', 'ORDER_REPLACED', 'ORDER_FAILED', 'ORDER_EXPIRED') then 0
        when event.event_type = 'SALE_CONFIRMED' then 2 else 1 end,
      claimed.created_at
    `;
    return Array.from(rows);
  });
}

export async function markTelegramNotificationSent(deliveryId: string) {
  await database()`
    update private.notification_deliveries
    set status = 'SENT', sent_at = now(), locked_at = null, last_error = null
    where id = ${deliveryId} and status = 'PROCESSING'
  `;
}

export async function retryTelegramNotification(deliveryId: string, attempts: number, error: string) {
  const safeError = cleanText(error, 500) ?? "Telegram delivery failed";
  const exhausted = attempts >= 5;
  const delaySeconds = Math.min(3600, 30 * (2 ** Math.max(0, attempts - 1)));
  await database()`
    update private.notification_deliveries
    set status = ${exhausted ? "FAILED" : "RETRY"},
      next_attempt_at = now() + (${delaySeconds} * interval '1 second'),
      locked_at = null,
      last_error = ${safeError}
    where id = ${deliveryId} and status = 'PROCESSING'
  `;
}

export async function blockTelegramNotificationRecipient(input: {
  deliveryId: string;
  telegramUserId: string | null;
  error: string;
}) {
  await withTransaction(async (tx) => {
    await tx`
      update private.notification_deliveries
      set status = 'BLOCKED', locked_at = null, last_error = ${cleanText(input.error, 500)}
      where id = ${input.deliveryId} and status = 'PROCESSING'
    `;
    if (input.telegramUserId) {
      await tx`
        update private.telegram_users set is_blocked = true
        where telegram_user_id = ${input.telegramUserId}
      `;
    }
  });
}

export async function getTelegramNotificationProduct(shopProductId: string) {
  const [row] = await database()<Array<Omit<TelegramNotificationProduct, "sell_price"> & { sell_price: string | number }>>`
    select shop_product.id, shop_product.name, shop_product.slug, shop_product.sell_price,
      (
        select stock_event.id from private.notification_events stock_event
        join private.telegram_product_stock_state stock_state
          on stock_state.shop_product_id = stock_event.shop_product_id
        where stock_event.shop_product_id = shop_product.id
          and stock_event.event_type in ('PRODUCT_BACK_IN_STOCK', 'PRODUCT_OUT_OF_STOCK')
          and stock_event.dedupe_key = 'stock:' || shop_product.id::text
            || ':' || stock_state.transition_seq::text || ':' || stock_event.event_type
        limit 1
      ) as latest_stock_event_id,
      case
        when shop_product.fulfillment_mode = 'LOCAL_INVENTORY' then
          case when exists (
            select 1 from private.product_inventory_items inventory
            where inventory.shop_product_id = shop_product.id
              and inventory.status = 'AVAILABLE'
          ) then 'AVAILABLE' else 'OUT_OF_STOCK' end
        when lower(coalesce(provider_product.raw_data->>'api_enabled', 'true')) = 'false' then 'DISABLED'
        when not provider_product.is_active then 'OUT_OF_STOCK'
        when coalesce(
          provider_product.raw_data->>'stock', provider_product.raw_data->>'quantity',
          provider_product.raw_data->'stats'->>'available', provider_product.raw_data->>'available', ''
        ) ~ '^-?[0-9]+([.][0-9]+)?$'
          and coalesce(
            provider_product.raw_data->>'stock', provider_product.raw_data->>'quantity',
            provider_product.raw_data->'stats'->>'available', provider_product.raw_data->>'available'
          )::numeric <= 0 then 'OUT_OF_STOCK'
        when lower(coalesce(
          provider_product.raw_data->>'inStock', provider_product.raw_data->>'in_stock',
          provider_product.raw_data->>'available', ''
        )) = 'false' then 'OUT_OF_STOCK'
        when shop_product.is_active then 'AVAILABLE'
        else 'DISABLED'
      end as stock_status,
      case
        when shop_product.fulfillment_mode = 'LOCAL_INVENTORY' then (
          select count(*)::int from private.product_inventory_items inventory
          where inventory.shop_product_id = shop_product.id
            and inventory.status = 'AVAILABLE'
        )
        when coalesce(
          provider_product.raw_data->>'stock', provider_product.raw_data->>'quantity',
          provider_product.raw_data->'stats'->>'available', provider_product.raw_data->>'available', ''
        ) ~ '^-?[0-9]+([.][0-9]+)?$' then coalesce(
          provider_product.raw_data->>'stock', provider_product.raw_data->>'quantity',
          provider_product.raw_data->'stats'->>'available', provider_product.raw_data->>'available'
        )::numeric
        else null
      end as stock_quantity,
      case
        when shop_product.fulfillment_mode = 'LOCAL_INVENTORY' then true
        when coalesce(
          provider_product.raw_data->>'stock', provider_product.raw_data->>'quantity',
          provider_product.raw_data->'stats'->>'available', provider_product.raw_data->>'available', ''
        ) ~ '^-?[0-9]+([.][0-9]+)?$' then true
        when lower(coalesce(
          provider_product.raw_data->>'inStock', provider_product.raw_data->>'in_stock',
          provider_product.raw_data->>'available', ''
        )) in ('true', 'false') then true
        else false
      end as stock_known
    from public.shop_products shop_product
    join private.provider_products provider_product on provider_product.id = shop_product.provider_product_id
    where shop_product.id = ${shopProductId}
      and shop_product.is_active
      and coalesce((to_jsonb(shop_product)->>'show_on_telegram')::boolean, false)
    limit 1
  `;
  return row ? {
    ...row,
    sell_price: Number(row.sell_price),
    stock_quantity: row.stock_quantity == null ? null : Number(row.stock_quantity),
  } : null;
}

// Only public sale facts leave this query; it never reads delivery credentials,
// customer contact details, payment references or raw provider responses.
export type TelegramConfirmedSale = {
  quantity?: number;
  product_name: string;
  fulfillment_type: string;
  status: string;
};

export async function getTelegramConfirmedSale(input: {
  orderCode: string;
  shopProductId: string;
  telegramUserId: string | null;
  chatId: string;
}): Promise<TelegramConfirmedSale | null> {
  const [sale] = await withDatabaseReadRetry((sql) => sql<TelegramConfirmedSale[]>`
    select target_order.product_name, target_order.fulfillment_type, target_order.status, target_order.quantity
    from private.orders target_order
    join public.shop_products product on product.id = target_order.shop_product_id
    where target_order.order_code = ${input.orderCode}
      and product.id = ${input.shopProductId}
      and product.is_active
      and coalesce((to_jsonb(product)->>'show_on_telegram')::boolean, false)
      and target_order.payment_status = 'PAID'
      and not coalesce(target_order.payment_review_required, false)
      and target_order.paid_at >= now() - interval '30 minutes'
      and target_order.status in ('DA_THANH_TOAN', 'DANG_XU_LY', 'DANG_GOI_API', 'CHO_XU_LY_THU_CONG', 'DA_GIAO_HANG')
      and exists (
        select 1 from private.telegram_users recipient
        where recipient.telegram_user_id = ${input.telegramUserId}::bigint
          and recipient.chat_id = ${input.chatId}::bigint
          and recipient.notifications_enabled and not recipient.is_blocked
      )
      and not exists (
        select 1 from private.telegram_order_links buyer
        where buyer.order_id = target_order.id
          and (buyer.telegram_user_id = ${input.telegramUserId}::bigint or buyer.chat_id = ${input.chatId}::bigint)
      )
    limit 1
  `);
  return sale ?? null;
}

export async function getTelegramAdminStats(): Promise<TelegramAdminStats> {
  const [row] = await database()<TelegramAdminStats[]>`
    select
      (select count(*)::int from private.telegram_users) as registered,
      (select count(*)::int from private.telegram_users where notifications_enabled and not is_blocked) as enabled,
      (select count(*)::int from private.telegram_users where is_blocked) as blocked,
      (select count(*)::int from private.notification_deliveries where status in ('PENDING', 'PROCESSING', 'RETRY')) as pending,
      (select count(*)::int from private.notification_deliveries where status = 'FAILED') as failed,
      (select count(*)::int from private.notification_deliveries where status = 'SENT') as sent
  `;
  return row ?? { registered: 0, enabled: 0, blocked: 0, pending: 0, failed: 0, sent: 0 };
}

export async function getTelegramBroadcastProducts() {
  return database()<Array<{ id: string; name: string }>>`
    select id, name from public.shop_products
    where is_active and coalesce((to_jsonb(shop_products)->>'show_on_telegram')::boolean, false)
    order by lower(name) limit 500
  `;
}

export async function enqueueTelegramBroadcast(input: {
  message: string;
  audience: "ALL" | "ENABLED" | "PRODUCT";
  shopProductId?: string | null;
  channelId?: number | null;
  adminId?: string | null;
}) {
  const broadcastId = randomUUID();
  return withTransaction(async (tx) => {
    const [event] = await tx<Array<{ id: string }>>`
      insert into private.notification_events (
        event_type, shop_product_id, dedupe_key, payload
      ) values (
        'ADMIN_BROADCAST', ${input.shopProductId ?? null}, ${`broadcast:${broadcastId}`},
        ${tx.json({ message: input.message, audience: input.audience })}
      ) returning id
    `;
    if (!event) throw new Error("BROADCAST_EVENT_NOT_CREATED");

    let recipientCount = 0;
    if (input.audience === "PRODUCT") {
      const queued = await tx<Array<{ id: string }>>`
        insert into private.notification_deliveries (event_id, telegram_user_id, chat_id)
        select ${event.id}, telegram_user.telegram_user_id, telegram_user.chat_id
        from private.telegram_subscriptions subscription
        join private.telegram_users telegram_user
          on telegram_user.telegram_user_id = subscription.telegram_user_id
        where subscription.shop_product_id = ${input.shopProductId ?? null}
          and subscription.notify_restock
          and telegram_user.notifications_enabled
          and not telegram_user.is_blocked
        on conflict (event_id, chat_id) do nothing
        returning id
      `;
      recipientCount = queued.length;
    } else {
      const queued = await tx<Array<{ id: string }>>`
        insert into private.notification_deliveries (event_id, telegram_user_id, chat_id)
        select ${event.id}, telegram_user_id, chat_id
        from private.telegram_users
        where not is_blocked
          and (${input.audience} = 'ALL' or notifications_enabled)
        on conflict (event_id, chat_id) do nothing
        returning id
      `;
      recipientCount = queued.length;
    }

    if (input.channelId) {
      const queuedChannel = await tx<Array<{ id: string }>>`
        insert into private.notification_deliveries (event_id, telegram_user_id, chat_id)
        values (${event.id}, null, ${input.channelId})
        on conflict (event_id, chat_id) do nothing
        returning id
      `;
      recipientCount += queuedChannel.length;
    }
    await writeAuditLog({
      eventType: "TELEGRAM_BROADCAST_CREATED",
      actorType: "ADMIN",
      actorId: input.adminId,
      outcome: "SUCCESS",
      entityType: "NOTIFICATION_EVENT",
      entityId: event.id,
      metadata: { audience: input.audience, recipientCount, shopProductId: input.shopProductId ?? null },
      sql: tx,
    });
    return { eventId: event.id, recipientCount };
  });
}

export type TelegramProductPromotionQueueResult = {
  queued: boolean;
  recipientCount: number;
  productId: string | null;
  reason: "QUEUED" | "NOT_DUE" | "NO_PRODUCT" | "LOCKED";
};

export async function enqueueScheduledTelegramProductPromotion(
  scheduleSlot: string,
): Promise<TelegramProductPromotionQueueResult> {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:slot-[12]-of-[12]$/.test(scheduleSlot)) {
    throw new Error("INVALID_TELEGRAM_PROMOTION_SLOT");
  }
  const dedupeKey = `auto-product-promotion:${scheduleSlot}`;

  return withTransaction(async (tx) => {
    const [lock] = await tx<Array<{ acquired: boolean }>>`
      select pg_try_advisory_xact_lock(hashtext('telegram:auto-product-promotion')) as acquired
    `;
    if (!lock?.acquired) {
      return { queued: false, recipientCount: 0, productId: null, reason: "LOCKED" };
    }

    const [existing] = await tx<Array<{ shop_product_id: string | null }>>`
      select shop_product_id
      from private.notification_events
      where dedupe_key = ${dedupeKey}
      limit 1
    `;
    if (existing) {
      return {
        queued: false,
        recipientCount: 0,
        productId: existing.shop_product_id,
        reason: "NOT_DUE",
      };
    }

    const [latest] = await tx<Array<{
      shop_product_id: string | null;
    }>>`
      select shop_product_id
      from private.notification_events
      where event_type = 'ADMIN_BROADCAST'
        and payload->>'kind' = 'AUTO_PRODUCT_PROMOTION'
      order by created_at desc
      limit 1
    `;

    const [product] = await tx<Array<{ id: string }>>`
      select shop_product.id
      from public.shop_products shop_product
      join private.provider_products provider_product
        on provider_product.id = shop_product.provider_product_id
      join private.providers provider on provider.id = provider_product.provider_id
      left join lateral (
        select max(event.created_at) as last_promoted_at
        from private.notification_events event
        where event.event_type = 'ADMIN_BROADCAST'
          and event.payload->>'kind' = 'AUTO_PRODUCT_PROMOTION'
          and event.shop_product_id = shop_product.id
      ) promotion on true
      where shop_product.is_active
        and coalesce((to_jsonb(shop_product)->>'show_on_telegram')::boolean, false)
        and provider_product.is_active
        and provider_product.archived_at is null
        and provider.is_active
        and provider.archived_at is null
        and coalesce(provider.code, '') not in ('HSOULZ', 'QUAN_CANBOSO', 'VH_CANBOSO', 'API_B', 'MANUAL')
        and (
          (shop_product.fulfillment_mode = 'LOCAL_INVENTORY' and exists (
            select 1 from private.product_inventory_items inventory
            where inventory.shop_product_id = shop_product.id
              and inventory.status = 'AVAILABLE'
          ))
          or
          (shop_product.fulfillment_mode is distinct from 'LOCAL_INVENTORY'
            and lower(coalesce(provider_product.raw_data->>'api_enabled', 'true')) <> 'false'
            and not (
              coalesce(
                provider_product.raw_data->>'stock', provider_product.raw_data->>'quantity',
                provider_product.raw_data->'stats'->>'available', provider_product.raw_data->>'available', ''
              ) ~ '^-?[0-9]+([.][0-9]+)?$'
              and coalesce(
                provider_product.raw_data->>'stock', provider_product.raw_data->>'quantity',
                provider_product.raw_data->'stats'->>'available', provider_product.raw_data->>'available'
              )::numeric <= 0
            )
            and lower(coalesce(
              provider_product.raw_data->>'inStock', provider_product.raw_data->>'in_stock',
              provider_product.raw_data->>'available', 'true'
            )) <> 'false')
        )
      order by
        case when shop_product.id = ${latest?.shop_product_id ?? null} then 1 else 0 end,
        promotion.last_promoted_at asc nulls first,
        lower(shop_product.name),
        shop_product.id
      limit 1
    `;
    if (!product) {
      return { queued: false, recipientCount: 0, productId: null, reason: "NO_PRODUCT" };
    }

    const [event] = await tx<Array<{ id: string }>>`
      insert into private.notification_events (
        event_type, shop_product_id, dedupe_key, payload
      ) values (
        'ADMIN_BROADCAST', ${product.id}, ${dedupeKey},
        ${tx.json({
          kind: "AUTO_PRODUCT_PROMOTION",
          source: "SCHEDULED_ROTATION",
          scheduleSlot,
        })}
      )
      on conflict (dedupe_key) do nothing
      returning id
    `;
    if (!event) {
      return {
        queued: false,
        recipientCount: 0,
        productId: product.id,
        reason: "NOT_DUE",
      };
    }

    const queued = await tx<Array<{ id: string }>>`
      insert into private.notification_deliveries (event_id, telegram_user_id, chat_id)
      select ${event.id}, telegram_user_id, chat_id
      from private.telegram_users
      where notifications_enabled and not is_blocked
      on conflict (event_id, chat_id) do nothing
      returning id
    `;

    return {
      queued: true,
      recipientCount: queued.length,
      productId: product.id,
      reason: "QUEUED",
    };
  });
}
