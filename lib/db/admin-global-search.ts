import "server-only";

import {
  ADMIN_GLOBAL_SEARCH_MIN_LENGTH,
  normalizeAdminGlobalSearchQuery,
  type AdminGlobalSearchItem,
  type AdminGlobalSearchKind,
} from "@/lib/admin-global-search";
import { hasDatabaseConfig, withDatabaseReadRetry } from "@/lib/database";

export type AdminGlobalSearchAccess = {
  catalog: boolean;
  customers: boolean;
  finance: boolean;
  fulfillment: boolean;
  orders: boolean;
};

type SearchRow = {
  created_at: string;
  entity_kind: AdminGlobalSearchKind;
  entity_status: string | null;
  id: string;
  matched_by: string;
  order_code: string | null;
  primary_text: string;
  secondary_text: string;
  score: number;
};

function rowHref(row: SearchRow) {
  if (row.entity_kind === "ORDER") return `/admin/orders/${encodeURIComponent(row.order_code ?? row.primary_text.replace(/^#/, ""))}`;
  if (row.entity_kind === "PRODUCT") return `/admin/products?q=${encodeURIComponent(row.primary_text)}`;
  if (row.entity_kind === "CUSTOMER") return `/admin/users?q=${encodeURIComponent(row.primary_text)}`;
  if (row.order_code) return `/admin/orders/${encodeURIComponent(row.order_code)}`;
  return `/admin/payments?focus=${encodeURIComponent(row.id)}#payment-${encodeURIComponent(row.id)}`;
}

export async function searchAdminSystem(
  rawQuery: unknown,
  access: AdminGlobalSearchAccess,
): Promise<AdminGlobalSearchItem[]> {
  const query = normalizeAdminGlobalSearchQuery(rawQuery);
  if (query.length < ADMIN_GLOBAL_SEARCH_MIN_LENGTH || !hasDatabaseConfig()) return [];

  const escaped = query.replace(/[\\%_]/g, "\\$&");
  const searchPattern = `%${escaped}%`;
  const digits = query.replace(/\D/g, "");
  const digitPattern = digits.length >= 4 ? `%${digits}%` : "";
  const payosQuery = /^\d{1,18}$/.test(query) ? query : null;

  const rows = await withDatabaseReadRetry((sql) => sql<SearchRow[]>`
    with payment_hit_candidates as materialized (
      select
        coalesce(payment.matched_order_id, order_by_code.id, order_by_payos.id) as order_id,
        payment.transaction_id,
        payment.created_at
      from private.payment_events payment
      left join private.orders order_by_code on order_by_code.order_code = payment.order_code
      left join private.orders order_by_payos on order_by_payos.payos_order_code = payment.payos_order_code
      where ${access.finance}
        and coalesce(payment.transaction_id, '') ilike ${searchPattern} escape '\\'
      order by payment.created_at desc
      limit 30
    ), payment_order_hits as (
      select distinct on (order_id) order_id, transaction_id
      from payment_hit_candidates
      where order_id is not null
      order by order_id, created_at desc
    ), source_hit_candidates as materialized (
      select job.order_id, job.provider_order_id, job.created_at
      from private.fulfillment_jobs job
      where ${access.fulfillment}
        and job.provider_order_id ilike ${searchPattern} escape '\\'
      union all
      select record.order_id, record.provider_order_id, record.created_at
      from private.order_fulfillment_records record
      where ${access.fulfillment}
        and record.provider_order_id ilike ${searchPattern} escape '\\'
      order by created_at desc
      limit 30
    ), source_order_hits as (
      select distinct on (order_id) order_id, provider_order_id
      from source_hit_candidates
      where order_id is not null
      order by order_id, created_at desc
    ), order_matches as (
      select
        o.id::text as id,
        'ORDER'::text as entity_kind,
        o.order_code as order_code,
        '#' || o.order_code as primary_text,
        concat_ws(' · ', nullif(o.customer_name, ''), nullif(o.product_name, '')) as secondary_text,
        case
          when lower(o.order_code) = lower(${query}) then 'Mã đơn'
          when ${access.finance} and ${payosQuery}::bigint is not null and o.payos_order_code = ${payosQuery}::bigint then 'Mã PayOS'
          when ${access.finance} and lower(coalesce(payment_hit.transaction_id, '')) = lower(${query}) then 'Mã giao dịch PayOS'
          when ${access.fulfillment} and lower(coalesce(source_hit.provider_order_id, '')) = lower(${query}) then 'Mã đơn nguồn'
          when o.customer_contact ilike ${searchPattern} escape '\\' then
            case when o.customer_contact like '%@%' then 'Email' else 'Số điện thoại / liên hệ' end
          when coalesce(customer.email, '') ilike ${searchPattern} escape '\\' then 'Email'
          when ${digitPattern} <> '' and regexp_replace(coalesce(o.customer_contact, ''), '\\D', '', 'g') like ${digitPattern} then 'Số điện thoại'
          when o.product_name ilike ${searchPattern} escape '\\' then 'Sản phẩm trong đơn'
          when ${access.finance} and payment_hit.transaction_id is not null then 'Mã giao dịch PayOS'
          when ${access.fulfillment} and source_hit.provider_order_id is not null then 'Mã đơn nguồn'
          else 'Thông tin đơn'
        end as matched_by,
        o.status::text as entity_status,
        o.created_at,
        case
          when lower(o.order_code) = lower(${query}) then 140
          when ${access.finance} and ${payosQuery}::bigint is not null and o.payos_order_code = ${payosQuery}::bigint then 138
          when ${access.finance} and lower(coalesce(payment_hit.transaction_id, '')) = lower(${query}) then 136
          when ${access.fulfillment} and lower(coalesce(source_hit.provider_order_id, '')) = lower(${query}) then 134
          when o.order_code ilike ${searchPattern} escape '\\' then 120
          when ${access.finance} and payment_hit.transaction_id is not null then 118
          when ${access.fulfillment} and source_hit.provider_order_id is not null then 116
          when o.customer_contact ilike ${searchPattern} escape '\\' or coalesce(customer.email, '') ilike ${searchPattern} escape '\\' then 105
          when ${digitPattern} <> '' and regexp_replace(coalesce(o.customer_contact, ''), '\\D', '', 'g') like ${digitPattern} then 104
          when o.product_name ilike ${searchPattern} escape '\\' then 90
          else 80
        end::int as score
      from private.orders o
      left join private.customers customer on customer.id = o.customer_id
      left join payment_order_hits payment_hit on payment_hit.order_id = o.id
      left join source_order_hits source_hit on source_hit.order_id = o.id
      where ${access.orders} and (
        o.order_code ilike ${searchPattern} escape '\\'
        or o.customer_name ilike ${searchPattern} escape '\\'
        or o.customer_contact ilike ${searchPattern} escape '\\'
        or coalesce(customer.email, '') ilike ${searchPattern} escape '\\'
        or coalesce(customer.contact, '') ilike ${searchPattern} escape '\\'
        or o.product_name ilike ${searchPattern} escape '\\'
        or (${digitPattern} <> '' and regexp_replace(coalesce(o.customer_contact, ''), '\\D', '', 'g') like ${digitPattern})
        or (${access.finance} and ${payosQuery}::bigint is not null and o.payos_order_code = ${payosQuery}::bigint)
        or (${access.finance} and payment_hit.transaction_id is not null)
        or (${access.fulfillment} and source_hit.provider_order_id is not null)
      )
      order by score desc, o.created_at desc
      limit 8
    ), product_matches as (
      select
        product.id::text as id,
        'PRODUCT'::text as entity_kind,
        null::text as order_code,
        product.name as primary_text,
        concat_ws(' · ', nullif(provider.name, ''), nullif(provider_product.external_product_id, '')) as secondary_text,
        case
          when lower(product.name) = lower(${query}) then 'Tên sản phẩm'
          when product.slug ilike ${searchPattern} escape '\\' then 'Slug sản phẩm'
          when coalesce(provider_product.external_product_id, '') ilike ${searchPattern} escape '\\' then 'Mã sản phẩm nguồn'
          else 'Tên sản phẩm nguồn'
        end as matched_by,
        case when product.is_active then 'Đang bán' else 'Đang ẩn' end as entity_status,
        product.updated_at as created_at,
        case
          when lower(product.name) = lower(${query}) then 130
          when product.name ilike ${searchPattern} escape '\\' then 100
          when product.slug ilike ${searchPattern} escape '\\' then 95
          when coalesce(provider_product.external_product_id, '') ilike ${searchPattern} escape '\\' then 92
          else 85
        end::int as score
      from public.shop_products product
      left join private.provider_products provider_product on provider_product.id = product.provider_product_id
      left join private.providers provider on provider.id = provider_product.provider_id
      where ${access.catalog} and (
        product.name ilike ${searchPattern} escape '\\'
        or product.slug ilike ${searchPattern} escape '\\'
        or coalesce(provider_product.name, '') ilike ${searchPattern} escape '\\'
        or coalesce(provider_product.external_product_id, '') ilike ${searchPattern} escape '\\'
      )
      order by score desc, product.updated_at desc
      limit 6
    ), customer_matches as (
      select
        customer.id::text as id,
        'CUSTOMER'::text as entity_kind,
        null::text as order_code,
        coalesce(nullif(customer.name, ''), nullif(customer.email, ''), nullif(customer.contact, ''), 'Khách hàng') as primary_text,
        concat_ws(' · ', nullif(customer.email, ''), nullif(customer.contact, '')) as secondary_text,
        case
          when coalesce(customer.email, '') ilike ${searchPattern} escape '\\' then 'Email'
          when ${digitPattern} <> '' and regexp_replace(coalesce(customer.contact, ''), '\\D', '', 'g') like ${digitPattern} then 'Số điện thoại'
          when coalesce(customer.contact, '') ilike ${searchPattern} escape '\\' then 'Liên hệ'
          else 'Tên khách hàng'
        end as matched_by,
        case
          when not customer.is_active then 'Tạm khóa'
          else 'Đang hoạt động'
        end as entity_status,
        customer.updated_at as created_at,
        case
          when lower(coalesce(customer.email, '')) = lower(${query}) then 132
          when coalesce(customer.email, '') ilike ${searchPattern} escape '\\' then 108
          when ${digitPattern} <> '' and regexp_replace(coalesce(customer.contact, ''), '\\D', '', 'g') like ${digitPattern} then 107
          when coalesce(customer.contact, '') ilike ${searchPattern} escape '\\' then 105
          else 88
        end::int as score
      from private.customers customer
      where ${access.customers} and (
        coalesce(customer.name, '') ilike ${searchPattern} escape '\\'
        or coalesce(customer.email, '') ilike ${searchPattern} escape '\\'
        or coalesce(customer.contact, '') ilike ${searchPattern} escape '\\'
        or (${digitPattern} <> '' and regexp_replace(coalesce(customer.contact, ''), '\\D', '', 'g') like ${digitPattern})
      )
      order by score desc, customer.updated_at desc
      limit 6
    ), payment_matches as (
      select
        payment.id::text as id,
        'PAYMENT'::text as entity_kind,
        coalesce(matched_order.order_code, payment.order_code) as order_code,
        coalesce(nullif(payment.transaction_id, ''), payment.payos_order_code::text, 'Giao dịch PayOS') as primary_text,
        concat_ws(' · ',
          case when coalesce(matched_order.order_code, payment.order_code) is not null
            then 'Đơn #' || coalesce(matched_order.order_code, payment.order_code) end,
          trim(to_char(payment.amount, 'FM999G999G999G990')) || 'đ'
        ) as secondary_text,
        case
          when coalesce(payment.transaction_id, '') ilike ${searchPattern} escape '\\' then 'Mã giao dịch PayOS'
          when ${payosQuery}::bigint is not null and payment.payos_order_code = ${payosQuery}::bigint then 'Mã PayOS'
          else 'Mã đơn trong giao dịch'
        end as matched_by,
        payment.status as entity_status,
        payment.created_at,
        case
          when lower(coalesce(payment.transaction_id, '')) = lower(${query}) then 139
          when ${payosQuery}::bigint is not null and payment.payos_order_code = ${payosQuery}::bigint then 137
          when lower(coalesce(matched_order.order_code, payment.order_code, '')) = lower(${query}) then 125
          else 110
        end::int as score
      from private.payment_events payment
      left join private.orders matched_order on matched_order.id = payment.matched_order_id
      where ${access.finance} and (
        coalesce(payment.transaction_id, '') ilike ${searchPattern} escape '\\'
        or (${payosQuery}::bigint is not null and payment.payos_order_code = ${payosQuery}::bigint)
        or coalesce(payment.order_code, '') ilike ${searchPattern} escape '\\'
        or coalesce(matched_order.order_code, '') ilike ${searchPattern} escape '\\'
      )
      order by score desc, payment.created_at desc
      limit 6
    )
    select * from (
      select * from order_matches
      union all select * from product_matches
      union all select * from customer_matches
      union all select * from payment_matches
    ) matches
    order by score desc, created_at desc
    limit 20
  `);

  return rows.map((row) => ({
    href: rowHref(row),
    id: row.id,
    kind: row.entity_kind,
    matchedBy: row.matched_by,
    meta: row.entity_status,
    subtitle: row.secondary_text,
    title: row.primary_text,
  }));
}
