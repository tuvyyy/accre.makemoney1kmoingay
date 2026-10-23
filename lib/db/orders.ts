import "server-only";

import { hasDatabaseConfig, withDatabaseReadRetry } from "@/lib/database";
import type { AdminOrderListQuery } from "@/lib/admin-order-list";
import type { AdminOrderIssueKind } from "@/lib/admin-order-operations";
import { decryptDeliveryData } from "@/lib/security/crypto";
import type { FulfillmentJob, Order, OrderRefundRecord, PaymentEvent } from "@/types";

type EncryptedOrderRow = Order & {
  delivery_ciphertext?: Buffer | null;
  delivery_iv?: Buffer | null;
  delivery_auth_tag?: Buffer | null;
  delivery_key_version?: number | null;
};

type AdminOrderListRow = EncryptedOrderRow & {
  issue_kind: AdminOrderIssueKind | null;
  latest_fulfillment_error: string | null;
  latest_fulfillment_status: FulfillmentJob["status"] | null;
  latest_fulfillment_updated_at: string | null;
  latest_reconciliation_status: FulfillmentJob["reconciliation_status"] | null;
};

export type AdminOrderListItem = Order & Pick<AdminOrderListRow,
  | "issue_kind"
  | "latest_fulfillment_error"
  | "latest_fulfillment_status"
  | "latest_fulfillment_updated_at"
  | "latest_reconciliation_status"
>;

export type AdminOrderListCounts = {
  all: number;
  attention: number;
  delivered: number;
  fulfillmentRisk: number;
  manualDelivery: number;
  paidWaiting: number;
  paymentReview: number;
  revenueOrdersToday: number;
  revenueToday: number;
};

export type AdminOrderListResult = {
  counts: AdminOrderListCounts;
  items: AdminOrderListItem[];
  latestUpdatedAt: string | null;
  page: number;
  pageSize: number;
  total: number;
};

function toNumber(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function normalizeAdminOrder(row: EncryptedOrderRow, decryptDelivery = false): Order {
  const safeRow = { ...row };
  delete safeRow.delivery_ciphertext;
  delete safeRow.delivery_iv;
  delete safeRow.delivery_auth_tag;
  delete safeRow.delivery_key_version;
  let deliveryData: Record<string, unknown> | null = null;
  if (decryptDelivery && row.delivery_ciphertext && row.delivery_iv && row.delivery_auth_tag && row.delivery_key_version) {
    deliveryData = decryptDeliveryData({
      ciphertext: row.delivery_ciphertext,
      iv: row.delivery_iv,
      authTag: row.delivery_auth_tag,
      keyVersion: row.delivery_key_version,
    });
  }
  return {
    ...safeRow,
    payment_review_required: Boolean(row.payment_review_required),
    list_price_snapshot: toNumber(row.list_price_snapshot ?? row.sell_price),
    discount_amount: toNumber(row.discount_amount),
    sell_price: toNumber(row.sell_price), cost_price: toNumber(row.cost_price), profit: toNumber(row.profit),
    paid_amount: row.paid_amount == null ? null : toNumber(row.paid_amount),
    payos_order_code: row.payos_order_code == null ? null : toNumber(row.payos_order_code),
    delivery_data: deliveryData,
    payment_raw: null,
    api_result: null,
  };
}

export async function getAdminOrders() {
  if (!hasDatabaseConfig()) return [];
  return (await withDatabaseReadRetry((sql) => sql<EncryptedOrderRow[]>`
    select
      id, order_code, customer_id, customer_name, customer_contact, customer_note,
      product_id, shop_product_id, provider_product_id, provider_id, external_product_id,
      product_name, quantity, list_price_snapshot, discount_amount, voucher_id,
      voucher_code_snapshot, sell_price, cost_price, profit, warranty_policy_snapshot,
      payment_content, payment_provider, payment_status, payment_review_required, payment_review_reason, paid_amount, paid_at,
      status, fulfillment_type, note, delivered_at, warranty_started_at,
      warranty_expires_at, created_at, updated_at
    from private.orders
    order by created_at desc
    limit 500
  `)).map((row) => normalizeAdminOrder(row, false));
}

export async function getAdminOrdersPage(query: AdminOrderListQuery): Promise<AdminOrderListResult> {
  const empty: AdminOrderListResult = {
    counts: { all: 0, attention: 0, delivered: 0, fulfillmentRisk: 0, manualDelivery: 0, paidWaiting: 0, paymentReview: 0, revenueOrdersToday: 0, revenueToday: 0 },
    items: [],
    latestUpdatedAt: null,
    page: query.page,
    pageSize: query.pageSize,
    total: 0,
  };
  if (!hasDatabaseConfig()) return empty;

  const searchPattern = `%${query.query.replace(/[\\%_]/g, "\\$&")}%`;
  const [result] = await withDatabaseReadRetry((sql) => sql<Array<{
    counts: {
      all?: number;
      attention?: number;
      delivered?: number;
      fulfillment_risk?: number;
      manual_delivery?: number;
      paid_waiting?: number;
      payment_review?: number;
      revenue_orders_today?: number;
      revenue_today?: number;
    } | null;
    items: AdminOrderListRow[] | null;
    latest_updated_at: string | null;
    page: number;
    total: number;
  }>>`
    with raw as (
      select
        o.id, o.order_code, o.customer_id, o.customer_name, o.customer_contact, o.customer_note,
        o.product_id, o.shop_product_id, o.provider_product_id, o.provider_id, o.external_product_id,
        o.product_name, o.quantity, o.list_price_snapshot, o.discount_amount, o.voucher_id,
        o.voucher_code_snapshot, o.sell_price, o.cost_price, o.profit, o.warranty_policy_snapshot,
        o.payment_content, o.payment_provider, o.payment_status, o.payment_review_required,
        o.payment_review_reason, o.paid_amount, o.paid_at, o.payos_order_code,
        o.status, o.fulfillment_type, o.note, o.delivered_at, o.warranty_started_at,
        o.warranty_expires_at, o.created_at, o.updated_at,
        p.name as provider_name,
        fj.status as latest_fulfillment_status,
        fj.last_error_safe as latest_fulfillment_error,
        fj.updated_at as latest_fulfillment_updated_at,
        fj.reconciliation_status as latest_reconciliation_status,
        (o.status = 'DA_GIAO_HANG' and o.payment_status is distinct from 'REFUNDED') as counts_toward_revenue
      from private.orders o
      left join private.providers p on p.id = o.provider_id
      left join lateral (
        select status, last_error_safe, updated_at, reconciliation_status
        from private.fulfillment_jobs
        where order_id = o.id
        order by created_at desc, id desc
        limit 1
      ) fj on true
    ), base as (
      select raw.*,
        case
          when payment_review_required = true then 'PAYMENT_REVIEW'
          when latest_fulfillment_status = 'UNKNOWN' then 'FULFILLMENT_UNKNOWN'
          when status = 'LOI_API' or latest_fulfillment_status = 'FAILED_SAFE' then 'FULFILLMENT_FAILED'
          when status in ('CHO_XU_LY_THU_CONG', 'DANG_XU_LY') then 'MANUAL_DELIVERY'
          when status = 'DA_THANH_TOAN' then 'PAID_WAITING'
          when status = 'DANG_GOI_API' and (
            latest_fulfillment_status is null
            or (
              latest_fulfillment_status in ('PENDING', 'PROCESSING')
              and coalesce(latest_fulfillment_updated_at, updated_at) < now() - interval '5 minutes'
            )
          ) then 'PROCESSING_STALLED'
          else null
        end as issue_kind
      from raw
    ), filtered as (
      select * from base
      where (${query.query} = '' or order_code ilike ${searchPattern} escape '\\'
          or customer_name ilike ${searchPattern} escape '\\'
          or customer_contact ilike ${searchPattern} escape '\\'
          or product_name ilike ${searchPattern} escape '\\'
          or payment_content ilike ${searchPattern} escape '\\'
          or coalesce(payos_order_code::text, '') ilike ${searchPattern} escape '\\'
          or coalesce(external_product_id, '') ilike ${searchPattern} escape '\\'
          or coalesce(provider_name, '') ilike ${searchPattern} escape '\\')
        and (${query.work} = 'ALL'
          or (${query.work} = 'ATTENTION' and issue_kind is not null)
          or (${query.work} = 'DELIVERED' and counts_toward_revenue))
        and (${query.status}::text is null or status = ${query.status})
        and (${query.providerId}::uuid is null or provider_id = ${query.providerId}::uuid)
        and (${query.period} = 'ALL'
          or (${query.period} = 'TODAY' and created_at >= date_trunc('day', now()))
          or (${query.period} = '7D' and created_at >= now() - interval '7 days')
          or (${query.period} = '30D' and created_at >= now() - interval '30 days'))
    ), filtered_count as (
      select count(*)::int as total from filtered
    ), paging as (
      select greatest(1, least(
        ${query.page}, greatest(1, ceil(total::numeric / ${query.pageSize})::int)
      ))::int as page
      from filtered_count
    ), paged as (
      select
        id, order_code, customer_id, customer_name, customer_contact, customer_note,
        product_id, shop_product_id, provider_product_id, provider_id, external_product_id,
        product_name, quantity, list_price_snapshot, discount_amount, voucher_id, voucher_code_snapshot,
        sell_price, cost_price, profit, warranty_policy_snapshot, payment_content,
        payment_provider, payment_status, payment_review_required, payment_review_reason,
        paid_amount, paid_at, payos_order_code, status, fulfillment_type, note, delivered_at,
        warranty_started_at, warranty_expires_at, created_at, updated_at, issue_kind,
        latest_fulfillment_status, latest_fulfillment_error, latest_fulfillment_updated_at,
        latest_reconciliation_status
      from filtered
      order by
        case issue_kind
          when 'PAYMENT_REVIEW' then 1
          when 'FULFILLMENT_UNKNOWN' then 1
          when 'FULFILLMENT_FAILED' then 2
          when 'PROCESSING_STALLED' then 2
          else 3
        end,
        case when ${query.work} = 'ATTENTION' then created_at end asc,
        created_at desc, id desc
      limit ${query.pageSize}
      offset (select (page - 1) * ${query.pageSize} from paging)
    )
    select
      coalesce((select jsonb_agg(to_jsonb(paged) order by
        case when ${query.work} = 'ATTENTION' then case paged.issue_kind
          when 'PAYMENT_REVIEW' then 1
          when 'FULFILLMENT_UNKNOWN' then 1
          when 'FULFILLMENT_FAILED' then 2
          when 'PROCESSING_STALLED' then 2
          else 3
        end else 4 end,
        case when ${query.work} = 'ATTENTION' then paged.created_at end asc,
        paged.created_at desc, paged.id desc
      ) from paged), '[]'::jsonb) as items,
      (select total from filtered_count) as total,
      (select page from paging) as page,
      (select max(updated_at)::text from base) as latest_updated_at,
      (select jsonb_build_object(
        'all', count(*)::int,
        'attention', count(*) filter (where issue_kind is not null)::int,
        'delivered', count(*) filter (where counts_toward_revenue)::int,
        'payment_review', count(*) filter (where issue_kind = 'PAYMENT_REVIEW')::int,
        'fulfillment_risk', count(*) filter (where issue_kind in (
          'FULFILLMENT_UNKNOWN', 'FULFILLMENT_FAILED', 'PROCESSING_STALLED'
        ))::int,
        'manual_delivery', count(*) filter (where issue_kind = 'MANUAL_DELIVERY')::int,
        'paid_waiting', count(*) filter (where issue_kind = 'PAID_WAITING')::int,
        'revenue_orders_today', count(*) filter (
          where counts_toward_revenue and coalesce(paid_at, created_at) >= date_trunc('day', now())
        )::int,
        'revenue_today', coalesce(sum(sell_price) filter (
          where counts_toward_revenue and coalesce(paid_at, created_at) >= date_trunc('day', now())
        ), 0)
      ) from base) as counts
  `);

  const counts = result?.counts;
  return {
    counts: {
      all: toNumber(counts?.all),
      attention: toNumber(counts?.attention),
      delivered: toNumber(counts?.delivered),
      fulfillmentRisk: toNumber(counts?.fulfillment_risk),
      manualDelivery: toNumber(counts?.manual_delivery),
      paidWaiting: toNumber(counts?.paid_waiting),
      paymentReview: toNumber(counts?.payment_review),
      revenueOrdersToday: toNumber(counts?.revenue_orders_today),
      revenueToday: toNumber(counts?.revenue_today),
    },
    items: (result?.items ?? []).map((row) => normalizeAdminOrder(row, false) as AdminOrderListItem),
    latestUpdatedAt: result?.latest_updated_at ?? null,
    page: toNumber(result?.page) || 1,
    pageSize: query.pageSize,
    total: toNumber(result?.total),
  };
}

export async function getAdminPaymentEvents(focusId?: string | null) {
  if (!hasDatabaseConfig()) return [];
  const normalizedFocusId = focusId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(focusId)
    ? focusId
    : null;
  return (await withDatabaseReadRetry((sql) => sql<PaymentEvent[]>`
    with selected as (
      (select * from private.payment_events
        order by (review_status = 'PENDING') desc, created_at desc
        limit 200)
      union
      select * from private.payment_events where id = ${normalizedFocusId}::uuid
    )
    select * from selected
    order by (review_status = 'PENDING') desc, created_at desc limit 200
  `)).map((row) => ({
    ...row,
    amount: toNumber(row.amount),
    payos_order_code: row.payos_order_code == null ? null : toNumber(row.payos_order_code),
  }));
}

export async function getAdminPaymentEventsForOrder(order: Order) {
  if (!hasDatabaseConfig()) return [];
  return (await withDatabaseReadRetry((sql) => sql<PaymentEvent[]>`
    select * from private.payment_events
    where order_code = ${order.order_code} or matched_order_id = ${order.id}
      or (${order.payos_order_code}::bigint is not null and payos_order_code = ${order.payos_order_code})
    order by created_at desc limit 50
  `)).map((row) => ({ ...row, amount: toNumber(row.amount) }));
}

export async function getAdminOrderRefundsForOrder(orderId: string) {
  if (!hasDatabaseConfig()) return [];
  return (await withDatabaseReadRetry((sql) => sql<OrderRefundRecord[]>`
    select * from private.order_refund_records
    where order_id = ${orderId}
    order by recorded_at desc
  `)).map((row) => ({ ...row, amount: toNumber(row.amount) }));
}

export async function getAdminFulfillmentJobs() {
  if (!hasDatabaseConfig()) return [];
  return (await withDatabaseReadRetry((sql) => sql<FulfillmentJob[]>`
    select * from private.fulfillment_jobs order by created_at desc limit 200
  `)).map((row) => ({
    ...row,
    attempts: toNumber(row.attempts),
    max_attempts: toNumber(row.max_attempts),
  }));
}

export async function getAdminFulfillmentJobsForOrder(orderId: string) {
  if (!hasDatabaseConfig()) return [];
  return withDatabaseReadRetry((sql) => sql<FulfillmentJob[]>`
    select * from private.fulfillment_jobs where order_id = ${orderId} order by created_at desc limit 20
  `);
}

export async function getOrderByCode(code: string, decryptDelivery = false) {
  if (!hasDatabaseConfig()) return null;
  const [row] = await withDatabaseReadRetry((sql) => sql<EncryptedOrderRow[]>`
    select
      o.*,
      sp.description as product_description
    from private.orders o
    left join public.shop_products sp on sp.id = o.shop_product_id
    where o.order_code = ${code}
    limit 1
  `);
  return row ? normalizeAdminOrder(row, decryptDelivery) : null;
}

export async function getAdminOrderByCode(code: string) {
  return getOrderByCode(code, false);
}
