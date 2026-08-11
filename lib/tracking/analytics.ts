import "server-only";

import { database } from "@/lib/database";
import type { AnalyticsSummary } from "@/types/tracking";

export type AnalyticsRange = { from: Date; to: Date; excludeBots?: boolean };
export type AnalyticsBreakdownRow = { label: string; count: number };
export type AnalyticsTopPage = { path: string; views: number; visitors: number };
export type AnalyticsTopProduct = { productId: string; name: string; views: number; buyClicks: number };

function numberValue(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function getAnalyticsSummary(range: AnalyticsRange): Promise<AnalyticsSummary> {
  const sql = database();
  const [row] = await sql<Record<string, unknown>[]>`
    with scoped as (
      select event.*
      from private.activity_events event
      join private.visitor_sessions session on session.id = event.session_id
      where event.occurred_at >= ${range.from} and event.occurred_at < ${range.to}
        and (${range.excludeBots !== false} = false or session.is_bot = false)
    )
    select
      count(distinct visitor_id)::bigint as unique_visitors,
      count(distinct session_id)::bigint as sessions,
      count(*) filter (where event_type = 'PAGE_VIEW')::bigint as page_views,
      count(*) filter (where event_type = 'PRODUCT_VIEW')::bigint as product_views,
      count(*) filter (where event_type = 'BUY_CLICK')::bigint as buy_clicks,
      count(distinct (session_id, shop_product_id)) filter (where event_type = 'CHECKOUT_STARTED')::bigint as checkout_starts,
      count(distinct order_id) filter (where event_type = 'ORDER_CREATED' and order_id is not null)::bigint as orders_created,
      count(distinct order_id) filter (where event_type = 'PAYMENT_SUCCESS' and order_id is not null)::bigint as payment_successes,
      count(distinct visitor_id) filter (where event_type = 'ORDER_CREATED' and order_id is not null)::bigint as ordering_visitors
    from scoped
  `;
  const uniqueVisitors = numberValue(row.unique_visitors);
  const checkoutStarts = numberValue(row.checkout_starts);
  const ordersCreated = numberValue(row.orders_created);
  const paymentSuccesses = numberValue(row.payment_successes);
  const orderingVisitors = numberValue(row.ordering_visitors);
  return {
    uniqueVisitors,
    sessions: numberValue(row.sessions),
    pageViews: numberValue(row.page_views),
    productViews: numberValue(row.product_views),
    buyClicks: numberValue(row.buy_clicks),
    checkoutStarts,
    ordersCreated,
    paymentSuccesses,
    visitorToOrderRate: uniqueVisitors ? orderingVisitors / uniqueVisitors : 0,
    checkoutToPaidRate: checkoutStarts ? paymentSuccesses / checkoutStarts : 0,
  };
}

export async function getAnalyticsTopPages(range: AnalyticsRange, limit = 20): Promise<AnalyticsTopPage[]> {
  const rows = await database()<Array<{ path: string; views: string; visitors: string }>>`
    select event.path, count(*)::bigint as views, count(distinct event.visitor_id)::bigint as visitors
    from private.activity_events event
    join private.visitor_sessions session on session.id = event.session_id
    where event.event_type = 'PAGE_VIEW' and event.path is not null
      and event.occurred_at >= ${range.from} and event.occurred_at < ${range.to}
      and (${range.excludeBots !== false} = false or session.is_bot = false)
    group by event.path order by views desc limit ${Math.min(Math.max(limit, 1), 100)}
  `;
  return rows.map((row) => ({ path: row.path, views: numberValue(row.views), visitors: numberValue(row.visitors) }));
}

export async function getAnalyticsTopProducts(range: AnalyticsRange, limit = 20): Promise<AnalyticsTopProduct[]> {
  const rows = await database()<Array<{ product_id: string; name: string; views: string; buy_clicks: string }>>`
    select event.shop_product_id as product_id, product.name,
      count(*) filter (where event.event_type = 'PRODUCT_VIEW')::bigint as views,
      count(*) filter (where event.event_type = 'BUY_CLICK')::bigint as buy_clicks
    from private.activity_events event
    join private.visitor_sessions session on session.id = event.session_id
    join public.shop_products product on product.id = event.shop_product_id
    where event.event_type in ('PRODUCT_VIEW', 'BUY_CLICK')
      and event.occurred_at >= ${range.from} and event.occurred_at < ${range.to}
      and (${range.excludeBots !== false} = false or session.is_bot = false)
    group by event.shop_product_id, product.name
    order by views desc, buy_clicks desc limit ${Math.min(Math.max(limit, 1), 100)}
  `;
  return rows.map((row) => ({ productId: row.product_id, name: row.name, views: numberValue(row.views), buyClicks: numberValue(row.buy_clicks) }));
}

export async function getAnalyticsBreakdowns(range: AnalyticsRange) {
  const sql = database();
  const query = async (column: "device_type" | "browser" | "os") => {
    const rows = await sql<Array<{ label: string; count: string }>>`
      select ${sql(column)}::text as label, count(distinct session.id)::bigint as count
      from private.visitor_sessions session
      where session.started_at >= ${range.from} and session.started_at < ${range.to}
        and (${range.excludeBots !== false} = false or session.is_bot = false)
      group by ${sql(column)} order by count desc
    `;
    return rows.map((row) => ({ label: row.label, count: numberValue(row.count) }));
  };
  const [device, browser, os, identity] = await Promise.all([
    query("device_type"), query("browser"), query("os"),
    sql<Array<{ label: string; count: string }>>`
      select case when event.customer_id is null then 'GUEST' else 'AUTHENTICATED' end as label,
        count(distinct event.session_id)::bigint as count
      from private.activity_events event
      join private.visitor_sessions session on session.id = event.session_id
      where event.occurred_at >= ${range.from} and event.occurred_at < ${range.to}
        and (${range.excludeBots !== false} = false or session.is_bot = false)
      group by 1 order by count desc
    `,
  ]);
  return {
    device,
    browser,
    os,
    identity: identity.map((row) => ({ label: row.label, count: numberValue(row.count) })),
  };
}
