import "server-only";

import { randomUUID } from "node:crypto";
import { database, withTransaction } from "@/lib/database";
import { writeAuditLog } from "@/lib/security/audit";
import type { TelegramUser } from "@/lib/telegram/types";

export type TelegramNotificationEventType =
  | "PAYMENT_SUCCESS"
  | "ORDER_PROCESSING"
  | "ORDER_DELIVERED"
  | "ORDER_FAILED"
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
};

export type TelegramAdminStats = {
  registered: number;
  enabled: number;
  blocked: number;
  pending: number;
  failed: number;
  sent: number;
};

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
      where (
          delivery.status in ('PENDING', 'RETRY')
          and delivery.next_attempt_at <= now()
        ) or (
          delivery.status = 'PROCESSING'
          and delivery.locked_at < now() - interval '10 minutes'
        )
      order by delivery.next_attempt_at, delivery.created_at
      for update skip locked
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
    order by claimed.created_at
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
      case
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
      end as stock_status
    from public.shop_products shop_product
    join private.provider_products provider_product on provider_product.id = shop_product.provider_product_id
    where shop_product.id = ${shopProductId}
      and shop_product.is_active
      and coalesce((to_jsonb(shop_product)->>'show_on_telegram')::boolean, false)
    limit 1
  `;
  return row ? { ...row, sell_price: Number(row.sell_price) } : null;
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
