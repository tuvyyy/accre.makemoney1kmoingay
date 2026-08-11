import "server-only";

import type { Sql } from "postgres";
import { database, type DatabaseTransaction, withTransaction } from "@/lib/database";
import { sanitizeMetadata, sanitizePath } from "@/lib/tracking/privacy";
import type { ActivityEventType, TrackingContext } from "@/types/tracking";

type TrackingSql = Sql | DatabaseTransaction;
export const PAGE_VIEW_DEDUP_SECONDS = 10;
const ORDER_SCOPED_DEDUP_EVENTS = new Set<ActivityEventType>(["ORDER_CREATED", "PAYMENT_SUCCESS"]);

export function shouldSuppressPageView(lastOccurredAt: Date | null, now: Date) {
  return Boolean(lastOccurredAt && now.getTime() - lastOccurredAt.getTime() < PAGE_VIEW_DEDUP_SECONDS * 1_000);
}

export function shouldDeduplicateOrderEvent(eventType: ActivityEventType, orderId: string | null | undefined) {
  return Boolean(orderId && ORDER_SCOPED_DEDUP_EVENTS.has(eventType));
}

export const CLIENT_ACTIVITY_EVENT_TYPES = new Set<ActivityEventType>([
  "PAGE_VIEW",
  "PRODUCT_VIEW",
  "BUY_CLICK",
  "CHECKOUT_VIEW",
  "CHECKOUT_STARTED",
  "PAYMENT_VIEW",
]);

const CLIENT_METADATA_KEYS = new Set(["source"]);

export type ClientActivityInput = {
  eventType: ActivityEventType;
  path: string;
  productSlug: string | null;
  metadata: Record<string, unknown>;
};

export function parseClientActivityBody(value: unknown): ClientActivityInput | null {
  if (!value || typeof value !== "object") return null;
  const body = value as Record<string, unknown>;
  if (typeof body.eventType !== "string" || !CLIENT_ACTIVITY_EVENT_TYPES.has(body.eventType as ActivityEventType)) return null;
  const path = sanitizePath(typeof body.path === "string" ? body.path : null);
  if (!path || path === "/admin" || path.startsWith("/admin/")) return null;
  const productSlug = body.productSlug == null
    ? null
    : typeof body.productSlug === "string" && /^[a-z0-9][a-z0-9-]{0,199}$/i.test(body.productSlug)
      ? body.productSlug
      : null;
  if (body.productSlug != null && !productSlug) return null;
  const metadata = sanitizeMetadata(
    body.metadata && typeof body.metadata === "object" ? body.metadata as Record<string, unknown> : undefined,
    CLIENT_METADATA_KEYS,
  );
  return { eventType: body.eventType as ActivityEventType, path, productSlug, metadata };
}

type ActivityWriteInput = {
  context: Pick<TrackingContext, "visitorId" | "sessionId" | "customerId">;
  eventType: ActivityEventType;
  path?: string | null;
  shopProductId?: string | null;
  orderId?: string | null;
  metadata?: Record<string, unknown>;
};

async function insertActivityEvent(sql: TrackingSql, input: ActivityWriteInput) {
  const path = sanitizePath(input.path);
  const metadata = sanitizeMetadata(input.metadata);

  if (input.eventType === "PAGE_VIEW") {
    const lockKey = `${input.context.sessionId}:${path ?? "/"}`;
    await sql`select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
    const [recent] = await sql<{ id: number }[]>`
      select id from private.activity_events
      where session_id = ${input.context.sessionId}
        and event_type = 'PAGE_VIEW'
        and path is not distinct from ${path}
        and occurred_at >= now() - (${PAGE_VIEW_DEDUP_SECONDS} * interval '1 second')
      limit 1
    `;
    if (recent) return { inserted: false, id: recent.id };
  }

  const orderId = input.orderId;
  const orderEventType = input.eventType;
  if (orderId && ORDER_SCOPED_DEDUP_EVENTS.has(orderEventType)) {
    const lockKey = `${orderEventType}:${orderId}`;
    await sql`select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
    const [existing] = await sql<{ id: number }[]>`
      select id from private.activity_events
      where event_type = ${orderEventType}
        and order_id = ${orderId}
      order by id asc
      limit 1
    `;
    if (existing) return { inserted: false, id: existing.id };
  }

  const [event] = await sql<{ id: number }[]>`
    insert into private.activity_events (
      visitor_id, session_id, customer_id, event_type, path,
      shop_product_id, order_id, metadata
    ) values (
      ${input.context.visitorId}, ${input.context.sessionId}, ${input.context.customerId},
      ${input.eventType}, ${path}, ${input.shopProductId ?? null}, ${input.orderId ?? null},
      ${sql.json(metadata as never)}
    )
    returning id
  `;
  return { inserted: true, id: event.id };
}

export async function writeActivityEvent(input: ActivityWriteInput, sql?: TrackingSql) {
  if (sql) return insertActivityEvent(sql, input);
  return withTransaction((tx) => insertActivityEvent(tx, input));
}

export async function resolveActiveProductId(productSlug: string) {
  const [product] = await database()<{ id: string }[]>`
    select shop.id
    from public.shop_products shop
    join private.provider_products provider_product on provider_product.id = shop.provider_product_id
    join private.providers provider on provider.id = provider_product.provider_id
    where shop.slug = ${productSlug}
      and shop.is_active = true
      and provider_product.is_active = true
      and provider.is_active = true
    limit 1
  `;
  return product?.id ?? null;
}
