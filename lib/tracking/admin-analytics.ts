import "server-only";

import { database } from "@/lib/database";
import {
  getAnalyticsBreakdowns,
  getAnalyticsSummary,
  type AnalyticsRange,
} from "@/lib/tracking/analytics";
import { sanitizeMetadata } from "@/lib/tracking/privacy";
import type {
  ActivityEventType,
  AdminActivityEventRow,
  AdminTrackingOverview,
  AdminVisitorSessionRow,
  AuditLogRow,
  FunnelStep,
  TopProductAnalytics,
  TrafficTrendPoint,
} from "@/types/tracking";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACTOR_TYPES = new Set(["ADMIN", "CUSTOMER", "SYSTEM", "ANONYMOUS"]);
const OUTCOMES = new Set(["SUCCESS", "FAILURE", "DENIED", "DUPLICATE", "MISMATCH", "UNKNOWN"]);
const ACTIVITY_TYPES = new Set<ActivityEventType>([
  "PAGE_VIEW", "PRODUCT_VIEW", "BUY_CLICK", "CHECKOUT_VIEW",
  "CHECKOUT_STARTED", "ORDER_CREATED", "PAYMENT_VIEW", "PAYMENT_SUCCESS",
]);
const PAGE_SIZE = 50;

export type TrackingPeriod = "today" | "7d" | "30d" | "custom";
export type TrackingRange = AnalyticsRange & {
  period: TrackingPeriod;
  label: string;
  fromInput: string;
  toInput: string;
};
export type Paginated<T> = { rows: T[]; total: number; page: number; pageSize: number; pages: number };

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function dateInput(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateInput(value: string | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function resolveTrackingRange(params: RawParams, now = new Date()): TrackingRange {
  const requested = first(params.period);
  const period: TrackingPeriod = requested === "today" || requested === "30d" || requested === "custom"
    ? requested
    : "7d";
  let to = new Date(now);
  to.setHours(0, 0, 0, 0);
  to.setDate(to.getDate() + 1);
  let from = new Date(to);

  if (period === "today") {
    from.setDate(from.getDate() - 1);
  } else if (period === "custom") {
    const customFrom = parseDateInput(first(params.from));
    const customTo = parseDateInput(first(params.to));
    if (customFrom && customTo && customFrom <= customTo) {
      from = customFrom;
      to = new Date(customTo);
      to.setDate(to.getDate() + 1);
      if (to.getTime() - from.getTime() > 366 * 86_400_000) {
        from = new Date(to.getTime() - 366 * 86_400_000);
      }
    } else {
      from = new Date(to.getTime() - 7 * 86_400_000);
    }
  } else {
    from = new Date(to.getTime() - (period === "30d" ? 30 : 7) * 86_400_000);
  }

  return {
    from,
    to,
    excludeBots: first(params.bots) !== "include",
    period,
    label: period === "today" ? "Hôm nay" : period === "30d" ? "30 ngày qua" : period === "custom" ? "Khoảng tùy chọn" : "7 ngày qua",
    fromInput: dateInput(from),
    toInput: dateInput(new Date(to.getTime() - 1)),
  };
}

export function normalizePage(value: string | string[] | undefined) {
  const page = Number(first(value));
  return Number.isInteger(page) && page > 0 ? Math.min(page, 100_000) : 1;
}

export function safeShortSearch(value: string | string[] | undefined, max = 100) {
  const normalized = first(value)?.trim();
  return normalized ? normalized.slice(0, max) : null;
}

export function safeUuid(value: string | string[] | undefined) {
  const normalized = first(value);
  return normalized && UUID_PATTERN.test(normalized) ? normalized : null;
}

function numberValue(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function pagination<T>(rows: T[], total: number, page: number): Paginated<T> {
  return { rows, total, page, pageSize: PAGE_SIZE, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export function safeAdminMetadata(value: unknown) {
  return sanitizeMetadata(value && typeof value === "object" ? value as Record<string, unknown> : undefined);
}

export function conversionRate(converted: number, base: number) {
  return base > 0 ? converted / base : 0;
}

async function getTrafficTrend(range: AnalyticsRange): Promise<TrafficTrendPoint[]> {
  const rows = await database()<Array<{ date: string; visitors: string; sessions: string; page_views: string }>>`
    with days as (
      select generate_series(
        date_trunc('day', ${range.from}::timestamptz),
        date_trunc('day', (${range.to}::timestamptz - interval '1 millisecond')),
        interval '1 day'
      ) as day
    ), scoped as (
      select event.*
      from private.activity_events event
      join private.visitor_sessions session on session.id = event.session_id
      where event.occurred_at >= ${range.from} and event.occurred_at < ${range.to}
        and (${range.excludeBots !== false} = false or session.is_bot = false)
    )
    select to_char(days.day, 'YYYY-MM-DD') as date,
      count(distinct scoped.visitor_id)::bigint as visitors,
      count(distinct scoped.session_id)::bigint as sessions,
      count(*) filter (where scoped.event_type = 'PAGE_VIEW')::bigint as page_views
    from days left join scoped
      on scoped.occurred_at >= days.day and scoped.occurred_at < days.day + interval '1 day'
    group by days.day order by days.day
  `;
  return rows.map((row) => ({
    date: row.date,
    visitors: numberValue(row.visitors),
    sessions: numberValue(row.sessions),
    pageViews: numberValue(row.page_views),
  }));
}

async function getFunnel(range: AnalyticsRange): Promise<FunnelStep[]> {
  const [row] = await database()<Array<Record<string, unknown>>>`
    with scoped as (
      select event.*
      from private.activity_events event
      join private.visitor_sessions session on session.id = event.session_id
      where event.occurred_at >= ${range.from} and event.occurred_at < ${range.to}
        and (${range.excludeBots !== false} = false or session.is_bot = false)
    )
    select count(distinct visitor_id)::bigint as visitors,
      count(distinct visitor_id) filter (where event_type = 'PRODUCT_VIEW')::bigint as product_viewers,
      count(distinct visitor_id) filter (where event_type = 'CHECKOUT_STARTED')::bigint as checkout_visitors,
      count(distinct visitor_id) filter (where event_type = 'ORDER_CREATED')::bigint as ordering_visitors,
      count(distinct visitor_id) filter (where event_type = 'PAYMENT_SUCCESS')::bigint as paid_visitors
    from scoped
  `;
  const values = [
    { key: "VISITOR" as const, label: "Khách truy cập", count: numberValue(row.visitors) },
    { key: "PRODUCT_VIEW" as const, label: "Xem sản phẩm", count: numberValue(row.product_viewers) },
    { key: "CHECKOUT_STARTED" as const, label: "Bắt đầu checkout", count: numberValue(row.checkout_visitors) },
    { key: "ORDER_CREATED" as const, label: "Tạo đơn", count: numberValue(row.ordering_visitors) },
    { key: "PAYMENT_SUCCESS" as const, label: "Thanh toán", count: numberValue(row.paid_visitors) },
  ];
  return values.map((step, index) => ({
    ...step,
    previousStepRate: index === 0 ? null : conversionRate(step.count, values[index - 1].count),
  }));
}

async function getTopProducts(range: AnalyticsRange): Promise<TopProductAnalytics[]> {
  const rows = await database()<Array<{
    product_id: string; slug: string; name: string; views: string; buy_clicks: string;
    checkouts: string; orders: string; payments: string;
  }>>`
    select event.shop_product_id as product_id, product.slug, product.name,
      count(*) filter (where event.event_type = 'PRODUCT_VIEW')::bigint as views,
      count(*) filter (where event.event_type = 'BUY_CLICK')::bigint as buy_clicks,
      count(distinct event.session_id) filter (where event.event_type = 'CHECKOUT_STARTED')::bigint as checkouts,
      count(distinct event.order_id) filter (where event.event_type = 'ORDER_CREATED')::bigint as orders,
      count(distinct event.order_id) filter (where event.event_type = 'PAYMENT_SUCCESS')::bigint as payments
    from private.activity_events event
    join private.visitor_sessions session on session.id = event.session_id
    join public.shop_products product on product.id = event.shop_product_id
    where event.shop_product_id is not null
      and event.occurred_at >= ${range.from} and event.occurred_at < ${range.to}
      and (${range.excludeBots !== false} = false or session.is_bot = false)
    group by event.shop_product_id, product.slug, product.name
    order by views desc, buy_clicks desc limit 10
  `;
  return rows.map((row) => {
    const views = numberValue(row.views);
    const payments = numberValue(row.payments);
    return {
      productId: row.product_id,
      slug: row.slug,
      name: row.name,
      views,
      buyClicks: numberValue(row.buy_clicks),
      checkouts: numberValue(row.checkouts),
      orders: numberValue(row.orders),
      payments,
      conversionRate: conversionRate(payments, views),
    };
  });
}

async function getBotSessionCount(range: AnalyticsRange) {
  const [row] = await database()<Array<{ count: string }>>`
    select count(*)::bigint as count from private.visitor_sessions
    where started_at >= ${range.from} and started_at < ${range.to} and is_bot = true
  `;
  return numberValue(row.count);
}

export async function getAdminTrackingOverview(range: TrackingRange): Promise<AdminTrackingOverview> {
  const [summary, trend, funnel, topProducts, breakdowns, botSessions] = await Promise.all([
    getAnalyticsSummary(range), getTrafficTrend(range), getFunnel(range), getTopProducts(range),
    getAnalyticsBreakdowns(range), getBotSessionCount(range),
  ]);
  return { summary, trend, funnel, topProducts, breakdowns, botSessions };
}

export type AuditFilters = {
  range: TrackingRange;
  actorType: string | null;
  eventType: string | null;
  outcome: string | null;
  search: string | null;
  page: number;
};

export function parseAuditFilters(params: RawParams, range: TrackingRange): AuditFilters {
  const actor = first(params.actor);
  const outcome = first(params.outcome);
  const event = first(params.event);
  return {
    range,
    actorType: actor && ACTOR_TYPES.has(actor) ? actor : null,
    outcome: outcome && OUTCOMES.has(outcome) ? outcome : null,
    eventType: event && /^[A-Z0-9_]{1,100}$/.test(event) ? event : null,
    search: safeShortSearch(params.q),
    page: normalizePage(params.page),
  };
}

function mapAudit(row: AuditLogRow): AuditLogRow {
  return { ...row, metadata: safeAdminMetadata(row.metadata) };
}

export async function getAuditLogs(filters: AuditFilters): Promise<Paginated<AuditLogRow>> {
  const pattern = filters.search ? `%${filters.search}%` : null;
  const offset = (filters.page - 1) * PAGE_SIZE;
  const rows = await database()<Array<AuditLogRow & { total_count: string }>>`
    select audit.id::text, audit.event_type, audit.actor_type, audit.actor_id,
      coalesce(admin.email, customer.name, customer.email) as actor_label,
      audit.order_id, orders.order_code, audit.outcome,
      audit.auth_session_id, audit.visitor_id, audit.visitor_session_id,
      audit.request_id, audit.entity_type, audit.entity_id, audit.metadata,
      audit.created_at::text, count(*) over()::bigint as total_count
    from private.audit_logs audit
    left join private.admin_users admin on audit.actor_type = 'ADMIN' and admin.id = audit.actor_id
    left join private.customers customer on audit.actor_type = 'CUSTOMER' and customer.id = audit.actor_id
    left join private.orders orders on orders.id = audit.order_id
    where audit.created_at >= ${filters.range.from} and audit.created_at < ${filters.range.to}
      and (${filters.actorType}::text is null or audit.actor_type = ${filters.actorType})
      and (${filters.eventType}::text is null or audit.event_type = ${filters.eventType})
      and (${filters.outcome}::text is null or audit.outcome = ${filters.outcome})
      and (${pattern}::text is null or audit.event_type ilike ${pattern}
        or coalesce(audit.entity_type, '') ilike ${pattern}
        or coalesce(audit.entity_id, '') ilike ${pattern}
        or coalesce(orders.order_code, '') ilike ${pattern}
        or coalesce(admin.email, customer.name, customer.email, '') ilike ${pattern})
    order by audit.created_at desc, audit.id desc
    limit ${PAGE_SIZE} offset ${offset}
  `;
  const total = numberValue(rows[0]?.total_count);
  return pagination(rows.map(mapAudit), total, filters.page);
}

export async function getAuditEventTypes() {
  const rows = await database()<Array<{ event_type: string }>>`
    select distinct event_type from private.audit_logs order by event_type
  `;
  return rows.map((row) => row.event_type);
}

export async function getAuditDetail(id: string | null) {
  if (!id || !/^\d{1,20}$/.test(id)) return null;
  const [row] = await database()<AuditLogRow[]>`
    select audit.id::text, audit.event_type, audit.actor_type, audit.actor_id,
      coalesce(admin.email, customer.name, customer.email) as actor_label,
      audit.order_id, orders.order_code, audit.outcome,
      audit.auth_session_id, audit.visitor_id, audit.visitor_session_id,
      audit.request_id, audit.entity_type, audit.entity_id, audit.metadata, audit.created_at::text
    from private.audit_logs audit
    left join private.admin_users admin on audit.actor_type = 'ADMIN' and admin.id = audit.actor_id
    left join private.customers customer on audit.actor_type = 'CUSTOMER' and customer.id = audit.actor_id
    left join private.orders orders on orders.id = audit.order_id
    where audit.id = ${id}::bigint
  `;
  return row ? mapAudit(row) : null;
}

export type ActivityFilters = {
  range: TrackingRange;
  eventType: ActivityEventType | null;
  identity: "GUEST" | "AUTHENTICATED" | null;
  productId: string | null;
  path: string | null;
  idSearch: string | null;
  includeBots: boolean;
  page: number;
};

export function parseActivityFilters(params: RawParams, range: TrackingRange): ActivityFilters {
  const event = first(params.event) as ActivityEventType | undefined;
  const identity = first(params.identity);
  const idSearch = safeShortSearch(params.id, 36);
  return {
    range,
    eventType: event && ACTIVITY_TYPES.has(event) ? event : null,
    identity: identity === "GUEST" || identity === "AUTHENTICATED" ? identity : null,
    productId: safeUuid(params.product),
    path: safeShortSearch(params.path, 150),
    idSearch: idSearch && /^[a-f0-9-]{4,36}$/i.test(idSearch) ? idSearch : null,
    includeBots: first(params.bots) === "include",
    page: normalizePage(params.page),
  };
}

function mapActivity(row: AdminActivityEventRow): AdminActivityEventRow {
  return { ...row, metadata: safeAdminMetadata(row.metadata) };
}

export async function getActivityEvents(filters: ActivityFilters): Promise<Paginated<AdminActivityEventRow>> {
  const pathPattern = filters.path ? `%${filters.path}%` : null;
  const idPattern = filters.idSearch ? `${filters.idSearch}%` : null;
  const offset = (filters.page - 1) * PAGE_SIZE;
  const rows = await database()<Array<AdminActivityEventRow & { total_count: string }>>`
    select event.id::text, event.visitor_id, event.session_id, event.customer_id,
      coalesce(customer.name, customer.email) as customer_label,
      event.event_type, event.path, event.shop_product_id, product.name as product_name,
      product.slug as product_slug, event.order_id, orders.order_code,
      session.device_type, session.browser, session.os, session.is_bot,
      event.metadata, event.occurred_at::text, count(*) over()::bigint as total_count
    from private.activity_events event
    join private.visitor_sessions session on session.id = event.session_id
    left join private.customers customer on customer.id = event.customer_id
    left join public.shop_products product on product.id = event.shop_product_id
    left join private.orders orders on orders.id = event.order_id
    where event.occurred_at >= ${filters.range.from} and event.occurred_at < ${filters.range.to}
      and (${filters.eventType}::text is null or event.event_type = ${filters.eventType})
      and (${filters.identity}::text is null
        or (${filters.identity} = 'GUEST' and event.customer_id is null)
        or (${filters.identity} = 'AUTHENTICATED' and event.customer_id is not null))
      and (${filters.productId}::uuid is null or event.shop_product_id = ${filters.productId}::uuid)
      and (${pathPattern}::text is null or coalesce(event.path, '') ilike ${pathPattern})
      and (${idPattern}::text is null or event.visitor_id::text ilike ${idPattern} or event.session_id::text ilike ${idPattern})
      and (${filters.includeBots} = true or session.is_bot = false)
    order by event.occurred_at desc, event.id desc
    limit ${PAGE_SIZE} offset ${offset}
  `;
  const total = numberValue(rows[0]?.total_count);
  return pagination(rows.map(mapActivity), total, filters.page);
}

export async function getTrackedProductOptions() {
  return database()<Array<{ id: string; name: string }>>`
    select distinct product.id, product.name
    from private.activity_events event
    join public.shop_products product on product.id = event.shop_product_id
    order by product.name
  `;
}

export type SessionFilters = {
  range: TrackingRange;
  status: "GUEST" | "AUTHENTICATED" | "BOT" | null;
  device: string | null;
  search: string | null;
  includeBots: boolean;
  page: number;
};

export function parseSessionFilters(params: RawParams, range: TrackingRange): SessionFilters {
  const status = first(params.status);
  const device = first(params.device)?.toUpperCase();
  const search = safeShortSearch(params.q, 100);
  return {
    range,
    status: status === "GUEST" || status === "AUTHENTICATED" || status === "BOT" ? status : null,
    device: device && ["MOBILE", "TABLET", "DESKTOP", "UNKNOWN"].includes(device) ? device : null,
    search,
    includeBots: first(params.bots) === "include" || status === "BOT",
    page: normalizePage(params.page),
  };
}

function mapSession(row: AdminVisitorSessionRow): AdminVisitorSessionRow {
  return {
    ...row,
    event_count: numberValue(row.event_count),
    order_count: numberValue(row.order_count),
  };
}

export async function getVisitorSessions(filters: SessionFilters): Promise<Paginated<AdminVisitorSessionRow>> {
  const pattern = filters.search ? `%${filters.search}%` : null;
  const offset = (filters.page - 1) * PAGE_SIZE;
  const rows = await database()<Array<AdminVisitorSessionRow & { total_count: string }>>`
    select session.id, session.visitor_id, session.customer_id,
      customer.name as customer_name, customer.email as customer_email,
      session.started_at::text, session.last_seen_at::text, session.ended_at::text,
      session.device_type, session.browser, session.os, session.landing_path,
      session.referrer, session.is_bot, session.ip_hash is not null as network_identity_recorded,
      coalesce(stats.event_count, 0)::bigint as event_count,
      (select count(*) from private.orders orders where orders.visitor_session_id = session.id)::bigint as order_count,
      count(*) over()::bigint as total_count
    from private.visitor_sessions session
    left join private.customers customer on customer.id = session.customer_id
    left join lateral (
      select count(*)::bigint as event_count
      from private.activity_events event where event.session_id = session.id
    ) stats on true
    where session.started_at >= ${filters.range.from} and session.started_at < ${filters.range.to}
      and (${filters.status}::text is null
        or (${filters.status} = 'BOT' and session.is_bot = true)
        or (${filters.status} = 'GUEST' and session.is_bot = false and session.customer_id is null)
        or (${filters.status} = 'AUTHENTICATED' and session.is_bot = false and session.customer_id is not null))
      and (${filters.device}::text is null or session.device_type = ${filters.device})
      and (${filters.includeBots} = true or session.is_bot = false)
      and (${pattern}::text is null or session.id::text ilike ${pattern}
        or session.visitor_id::text ilike ${pattern}
        or coalesce(customer.name, '') ilike ${pattern}
        or coalesce(customer.email, '') ilike ${pattern})
    order by session.started_at desc, session.id desc
    limit ${PAGE_SIZE} offset ${offset}
  `;
  const total = numberValue(rows[0]?.total_count);
  return pagination(rows.map(mapSession), total, filters.page);
}

export async function getSessionDetail(id: string | null) {
  if (!id || !UUID_PATTERN.test(id)) return null;
  const [row] = await database()<AdminVisitorSessionRow[]>`
    select session.id, session.visitor_id, session.customer_id,
      customer.name as customer_name, customer.email as customer_email,
      session.started_at::text, session.last_seen_at::text, session.ended_at::text,
      session.device_type, session.browser, session.os, session.landing_path,
      session.referrer, session.is_bot, session.ip_hash is not null as network_identity_recorded,
      (select count(*) from private.activity_events event where event.session_id = session.id)::bigint as event_count,
      (select count(distinct orders.id) from private.orders orders where orders.visitor_session_id = session.id)::bigint as order_count
    from private.visitor_sessions session
    left join private.customers customer on customer.id = session.customer_id
    where session.id = ${id}
  `;
  return row ? mapSession(row) : null;
}

export async function getSessionTimeline(id: string | null, limit = 100) {
  if (!id || !UUID_PATTERN.test(id)) return [];
  const rows = await database()<AdminActivityEventRow[]>`
    select event.id::text, event.visitor_id, event.session_id, event.customer_id,
      coalesce(customer.name, customer.email) as customer_label,
      event.event_type, event.path, event.shop_product_id, product.name as product_name,
      product.slug as product_slug, event.order_id, orders.order_code,
      session.device_type, session.browser, session.os, session.is_bot,
      event.metadata, event.occurred_at::text
    from private.activity_events event
    join private.visitor_sessions session on session.id = event.session_id
    left join private.customers customer on customer.id = event.customer_id
    left join public.shop_products product on product.id = event.shop_product_id
    left join private.orders orders on orders.id = event.order_id
    where event.session_id = ${id}
    order by event.occurred_at asc, event.id asc limit ${Math.min(Math.max(limit, 1), 200)}
  `;
  return rows.map(mapActivity);
}

export async function getVisitorDetail(id: string) {
  if (!UUID_PATTERN.test(id)) return null;
  const [visitor] = await database()<Array<{
    id: string; first_seen_at: string; last_seen_at: string; first_landing_path: string | null;
    first_referrer: string | null; sessions: string; page_views: string; product_views: string;
    orders: string; paid_orders: string;
  }>>`
    select visitor.id, visitor.first_seen_at::text, visitor.last_seen_at::text,
      visitor.first_landing_path, visitor.first_referrer,
      (select count(*) from private.visitor_sessions session where session.visitor_id = visitor.id)::bigint as sessions,
      (select count(*) from private.activity_events event where event.visitor_id = visitor.id and event.event_type = 'PAGE_VIEW')::bigint as page_views,
      (select count(*) from private.activity_events event where event.visitor_id = visitor.id and event.event_type = 'PRODUCT_VIEW')::bigint as product_views,
      (select count(*) from private.orders orders where orders.visitor_id = visitor.id)::bigint as orders,
      (select count(*) from private.orders orders where orders.visitor_id = visitor.id and orders.payment_status = 'PAID')::bigint as paid_orders
    from private.visitors visitor where visitor.id = ${id}
  `;
  if (!visitor) return null;
  const [sessions, timeline, orders, identities] = await Promise.all([
    database()<AdminVisitorSessionRow[]>`
      select session.id, session.visitor_id, session.customer_id,
        customer.name as customer_name, customer.email as customer_email,
        session.started_at::text, session.last_seen_at::text, session.ended_at::text,
        session.device_type, session.browser, session.os, session.landing_path,
        session.referrer, session.is_bot, session.ip_hash is not null as network_identity_recorded,
        (select count(*) from private.activity_events event where event.session_id = session.id)::bigint as event_count,
        (select count(*) from private.orders orders where orders.visitor_session_id = session.id)::bigint as order_count
      from private.visitor_sessions session
      left join private.customers customer on customer.id = session.customer_id
      where session.visitor_id = ${id} order by session.started_at desc limit 50
    `,
    database()<AdminActivityEventRow[]>`
      select event.id::text, event.visitor_id, event.session_id, event.customer_id,
        coalesce(customer.name, customer.email) as customer_label,
        event.event_type, event.path, event.shop_product_id, product.name as product_name,
        product.slug as product_slug, event.order_id, orders.order_code,
        session.device_type, session.browser, session.os, session.is_bot,
        event.metadata, event.occurred_at::text
      from private.activity_events event
      join private.visitor_sessions session on session.id = event.session_id
      left join private.customers customer on customer.id = event.customer_id
      left join public.shop_products product on product.id = event.shop_product_id
      left join private.orders orders on orders.id = event.order_id
      where event.visitor_id = ${id} order by event.occurred_at desc limit 100
    `,
    database()<Array<{ id: string; order_code: string; product_name: string; status: string; sell_price: number; created_at: string }>>`
      select id, order_code, product_name, status, sell_price, created_at::text
      from private.orders where visitor_id = ${id} order by created_at desc limit 50
    `,
    database()<Array<{ customer_id: string; name: string | null; email: string | null }>>`
      select distinct customer.id as customer_id, customer.name, customer.email
      from private.visitor_sessions session
      join private.customers customer on customer.id = session.customer_id
      where session.visitor_id = ${id}
    `,
  ]);
  return {
    visitor: {
      ...visitor,
      sessions: numberValue(visitor.sessions), pageViews: numberValue(visitor.page_views),
      productViews: numberValue(visitor.product_views), orders: numberValue(visitor.orders),
      paidOrders: numberValue(visitor.paid_orders),
    },
    sessions: sessions.map(mapSession),
    timeline: timeline.map(mapActivity),
    orders,
    identities,
  };
}
