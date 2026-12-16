import "server-only";

import type { AdminRevenuePeriod, AdminRevenueQuery } from "@/lib/admin-revenue-query";
import { hasDatabaseConfig, withDatabaseReadRetry } from "@/lib/database";
import { normalizeAdminOrder } from "@/lib/db/orders";
import type { Order } from "@/types";

export type AdminRevenueTotals = {
  orderCount: number;
  profit: number;
  providerCost: number;
  revenue: number;
};

export type AdminRevenueProviderRow = AdminRevenueTotals & {
  providerId: string | null;
  providerName: string;
};

export type RevenuePoint = AdminRevenueTotals & { date: string };
type Bucket = { date: string; order_count: number; revenue: number; provider_cost: number; profit: number };

// Keep the rolling report boundaries, including partial first and last days.
// The database supplies the end date in Vietnam time for both reports.
export function revenueSeries(period: AdminRevenuePeriod, today: string, buckets: Bucket[]): RevenuePoint[] {
  if (!today || !buckets.length) return [];
  const monthly = period === "all";
  const byDate = new Map(buckets.map(row => [row.date, row]));
  const cursor = new Date(monthly ? buckets[0].date : today);
  if (!monthly) cursor.setUTCDate(cursor.getUTCDate() - (period === "7d" ? 7 : 30));
  const result: RevenuePoint[] = [];
  while (cursor.toISOString().slice(0, 10) <= today) {
    const date = cursor.toISOString().slice(0, 10);
    result.push({ date, ...normalizeTotals(byDate.get(date)) });
    if (monthly) cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    else cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}

export type AdminRevenueReport = {
  series: RevenuePoint[];
  byProvider: AdminRevenueProviderRow[];
  items: Order[];
  page: number;
  pageSize: number;
  paymentOptions: string[];
  periodDays: number;
  total: number;
  totals: AdminRevenueTotals;
};

export type AdminDashboardReport = {
  series: RevenuePoint[];
  attentionOrders: number;
  byProvider: AdminRevenueProviderRow[];
  paidOrders: number;
  payosOrders: number;
  payosRevenue: number;
  periodDays: number;
  recentOrders: Order[];
  totals: AdminRevenueTotals;
  waitingDelivery: number;
};

function toNumber(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeTotals(value: Partial<Record<"order_count" | "provider_cost" | "profit" | "revenue", unknown>> | null | undefined): AdminRevenueTotals {
  return {
    orderCount: toNumber(value?.order_count),
    profit: toNumber(value?.profit),
    providerCost: toNumber(value?.provider_cost),
    revenue: toNumber(value?.revenue),
  };
}

function normalizeProviders(rows: Array<{
  order_count: number;
  profit: number;
  provider_cost: number;
  provider_id: string | null;
  provider_name: string;
  revenue: number;
}> | null | undefined): AdminRevenueProviderRow[] {
  return (rows ?? []).map((row) => ({
    orderCount: toNumber(row.order_count),
    profit: toNumber(row.profit),
    providerCost: toNumber(row.provider_cost),
    providerId: row.provider_id,
    providerName: row.provider_name,
    revenue: toNumber(row.revenue),
  }));
}

export async function getAdminRevenueReport(query: AdminRevenueQuery): Promise<AdminRevenueReport> {
  const empty: AdminRevenueReport = {
    series: [], byProvider: [], items: [], page: 1, pageSize: query.pageSize,
    paymentOptions: [], periodDays: query.period === "30d" ? 30 : query.period === "7d" ? 7 : 1,
    total: 0, totals: normalizeTotals(null),
  };
  if (!hasDatabaseConfig()) return empty;
  const searchPattern = `%${query.query.replace(/[\\%_]/g, "\\$&")}%`;

  const [result] = await withDatabaseReadRetry((sql) => sql<Array<{
    today: string;
    series: Bucket[] | null;
    by_provider: Array<{
      order_count: number; profit: number; provider_cost: number;
      provider_id: string | null; provider_name: string; revenue: number;
    }> | null;
    items: Order[] | null;
    page: number;
    payment_options: string[] | null;
    period_days: number;
    total: number;
    totals: { order_count: number; profit: number; provider_cost: number; revenue: number } | null;
  }>>`
    with delivered as (
      select o.*, coalesce(p.name, 'Không rõ nguồn') as provider_name,
        coalesce(o.payment_provider, 'ADMIN_MANUAL') as payment_method
      from private.orders o
      left join private.providers p on p.id = o.provider_id
      where o.status = 'DA_GIAO_HANG'
        and o.payment_status is distinct from 'REFUNDED'
        and (${query.period} = 'all'
          or (${query.period} = '7d' and o.created_at >= now() - interval '7 days')
          or (${query.period} = '30d' and o.created_at >= now() - interval '30 days'))
    ), filtered as (
      select * from delivered
      where (${query.providerId}::uuid is null or provider_id = ${query.providerId}::uuid)
        and (${query.payment}::text is null or payment_method = ${query.payment})
        and (${query.query} = '' or order_code ilike ${searchPattern} escape '\\'
          or customer_name ilike ${searchPattern} escape '\\'
          or customer_contact ilike ${searchPattern} escape '\\'
          or product_name ilike ${searchPattern} escape '\\')
    ), series as (
      select date_trunc(${query.period === "all" ? "month" : "day"}, created_at at time zone 'Asia/Ho_Chi_Minh')::date as date,
        count(*) as order_count, sum(sell_price) as revenue, sum(cost_price) as provider_cost,
        sum(sell_price - cost_price) as profit
      from filtered group by 1
    ), filtered_count as (
      select count(*)::int as total from filtered
    ), paging as (
      select greatest(1, least(
        ${query.page}, greatest(1, ceil(total::numeric / ${query.pageSize})::int)
      ))::int as page
      from filtered_count
    ), paged as (
      select id, order_code, customer_id, customer_name, customer_contact, customer_note,
        product_id, shop_product_id, provider_product_id, provider_id, external_product_id,
        product_name, list_price_snapshot, discount_amount, voucher_id, voucher_code_snapshot,
        sell_price, cost_price, profit, warranty_policy_snapshot, payment_content,
        payment_provider, payment_status, payment_review_required, payment_review_reason,
        paid_amount, paid_at, payos_order_code, status, fulfillment_type, note, delivered_at,
        warranty_started_at, warranty_expires_at, created_at, updated_at
      from filtered
      order by created_at desc, id desc
      limit ${query.pageSize}
      offset (select (page - 1) * ${query.pageSize} from paging)
    )
    select
      coalesce((select jsonb_agg(to_jsonb(paged) order by paged.created_at desc, paged.id desc) from paged), '[]'::jsonb) as items,
      (now() at time zone 'Asia/Ho_Chi_Minh')::date::text as today,
      (select jsonb_agg(to_jsonb(series) order by series.date) from series) as series,
      (select total from filtered_count) as total,
      (select page from paging) as page,
      (select jsonb_build_object(
        'order_count', count(*)::int,
        'revenue', coalesce(sum(sell_price), 0),
        'provider_cost', coalesce(sum(cost_price), 0),
        'profit', coalesce(sum(sell_price - cost_price), 0)
      ) from filtered) as totals,
      coalesce((select jsonb_agg(to_jsonb(provider_totals) order by provider_totals.revenue desc) from (
        select provider_id, provider_name, count(*)::int as order_count,
          coalesce(sum(sell_price), 0) as revenue,
          coalesce(sum(cost_price), 0) as provider_cost,
          coalesce(sum(sell_price - cost_price), 0) as profit
        from filtered group by provider_id, provider_name
      ) provider_totals), '[]'::jsonb) as by_provider,
      coalesce((select jsonb_agg(payment_method order by payment_method) from (
        select distinct payment_method from delivered
      ) payments), '[]'::jsonb) as payment_options,
      case when ${query.period} = '7d' then 7 when ${query.period} = '30d' then 30 else greatest(1,
        ceil(extract(epoch from (now() - coalesce((select min(created_at) from filtered), now()))) / 86400)::int
      ) end as period_days
  `);

  return {
    series: revenueSeries(query.period, result?.today ?? "", result?.series ?? []),
    byProvider: normalizeProviders(result?.by_provider),
    items: (result?.items ?? []).map((row) => normalizeAdminOrder(row, false)),
    page: toNumber(result?.page) || 1,
    pageSize: query.pageSize,
    paymentOptions: result?.payment_options ?? [],
    periodDays: Math.max(1, toNumber(result?.period_days)),
    total: toNumber(result?.total),
    totals: normalizeTotals(result?.totals),
  };
}

export async function getAdminDashboardReport(period: AdminRevenuePeriod): Promise<AdminDashboardReport> {
  const periodDays = period === "7d" ? 7 : period === "30d" ? 30 : 1;
  const empty: AdminDashboardReport = {
    series: [], attentionOrders: 0, byProvider: [], paidOrders: 0, payosOrders: 0,
    payosRevenue: 0, periodDays, recentOrders: [], totals: normalizeTotals(null), waitingDelivery: 0,
  };
  if (!hasDatabaseConfig()) return empty;

  const [result] = await withDatabaseReadRetry((sql) => sql<Array<{
    today: string;
    series: Bucket[] | null;
    attention_orders: number;
    by_provider: Array<{
      order_count: number; profit: number; provider_cost: number;
      provider_id: string | null; provider_name: string; revenue: number;
    }> | null;
    paid_orders: number;
    payos_orders: number;
    payos_revenue: number;
    period_days: number;
    recent_orders: Order[] | null;
    totals: { order_count: number; profit: number; provider_cost: number; revenue: number } | null;
    waiting_delivery: number;
  }>>`
    with period_orders as (
      select o.*, coalesce(p.name, 'Không rõ nguồn') as provider_name
      from private.orders o
      left join private.providers p on p.id = o.provider_id
      where ${period} = 'all'
        or (${period} = '7d' and o.created_at >= now() - interval '7 days')
        or (${period} = '30d' and o.created_at >= now() - interval '30 days')
    ), delivered as (
      select * from period_orders
      where status = 'DA_GIAO_HANG' and payment_status is distinct from 'REFUNDED'
    ), series as (
      select date_trunc(${period === "all" ? "month" : "day"}, created_at at time zone 'Asia/Ho_Chi_Minh')::date as date,
        count(*) as order_count, sum(sell_price) as revenue, sum(cost_price) as provider_cost,
        sum(sell_price - cost_price) as profit
      from delivered group by 1
    ), recent as (
      select id, order_code, customer_id, customer_name, customer_contact, customer_note,
        product_id, shop_product_id, provider_product_id, provider_id, external_product_id,
        product_name, list_price_snapshot, discount_amount, voucher_id, voucher_code_snapshot,
        sell_price, cost_price, profit, warranty_policy_snapshot, payment_content,
        payment_provider, payment_status, payment_review_required, payment_review_reason,
        paid_amount, paid_at, payos_order_code, status, fulfillment_type, note, delivered_at,
        warranty_started_at, warranty_expires_at, created_at, updated_at
      from period_orders order by created_at desc, id desc limit 6
    )
    select
      (now() at time zone 'Asia/Ho_Chi_Minh')::date::text as today,
      (select jsonb_agg(to_jsonb(series) order by series.date) from series) as series,
      (select count(*)::int from private.orders where payment_review_required = true or status in (
        'DA_THANH_TOAN', 'DANG_XU_LY', 'DANG_GOI_API', 'LOI_API', 'CHO_XU_LY_THU_CONG'
      )) as attention_orders,
      (select count(*)::int from period_orders where payment_status = 'PAID' or paid_at is not null) as paid_orders,
      (select count(*)::int from period_orders where (payment_status = 'PAID' or paid_at is not null)
        and status not in ('DA_GIAO_HANG', 'DA_HUY', 'DA_HOAN_TIEN')) as waiting_delivery,
      (select jsonb_build_object(
        'order_count', count(*)::int,
        'revenue', coalesce(sum(sell_price), 0),
        'provider_cost', coalesce(sum(cost_price), 0),
        'profit', coalesce(sum(sell_price - cost_price), 0)
      ) from delivered) as totals,
      coalesce((select jsonb_agg(to_jsonb(provider_totals) order by provider_totals.revenue desc) from (
        select provider_id, provider_name, count(*)::int as order_count,
          coalesce(sum(sell_price), 0) as revenue,
          coalesce(sum(cost_price), 0) as provider_cost,
          coalesce(sum(sell_price - cost_price), 0) as profit
        from delivered group by provider_id, provider_name
      ) provider_totals), '[]'::jsonb) as by_provider,
      coalesce((select jsonb_agg(to_jsonb(recent) order by recent.created_at desc, recent.id desc) from recent), '[]'::jsonb) as recent_orders,
      (select count(*)::int from delivered where upper(coalesce(payment_provider, '')) = 'PAYOS') as payos_orders,
      (select coalesce(sum(sell_price), 0) from delivered where upper(coalesce(payment_provider, '')) = 'PAYOS') as payos_revenue,
      case when ${period} = '7d' then 7 when ${period} = '30d' then 30 else greatest(1,
        ceil(extract(epoch from (now() - coalesce((select min(created_at) from period_orders), now()))) / 86400)::int
      ) end as period_days
  `);

  return {
    series: revenueSeries(period, result?.today ?? "", result?.series ?? []),
    attentionOrders: toNumber(result?.attention_orders),
    byProvider: normalizeProviders(result?.by_provider),
    paidOrders: toNumber(result?.paid_orders),
    payosOrders: toNumber(result?.payos_orders),
    payosRevenue: toNumber(result?.payos_revenue),
    periodDays: Math.max(1, toNumber(result?.period_days)),
    recentOrders: (result?.recent_orders ?? []).map((row) => normalizeAdminOrder(row, false)),
    totals: normalizeTotals(result?.totals),
    waitingDelivery: toNumber(result?.waiting_delivery),
  };
}
