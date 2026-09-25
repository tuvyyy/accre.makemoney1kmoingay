import "server-only";

import {
  type DatabaseTransaction,
  withDatabaseReadRetry,
} from "@/lib/database";
import { hashToken } from "@/lib/security/crypto";
import type {
  AdminSupportCaseDetail,
  AdminSupportCaseListItem,
  Order,
  OrderFulfillmentRecord,
  ProviderSupportContact,
  ReplacementSourceProduct,
  SupportCase,
  SupportCaseEvent,
  SupportCaseIssueType,
  SupportCaseReplacement,
  SupportCaseRequestKind,
  WarrantyEligibilityStatus,
} from "@/types";

export type PublicSupportCaseRow = {
  support_case: SupportCase;
  product_name: string;
  events: SupportCaseEvent[];
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function safeUuid(value: string | null | undefined) {
  return value && UUID_PATTERN.test(value) ? value : null;
}

export type SupportCaseOrderContext = {
  order: Order;
  fulfillment: OrderFulfillmentRecord | null;
};

export async function lockOrderAndLatestFulfillment(
  tx: DatabaseTransaction,
  orderCode: string,
): Promise<SupportCaseOrderContext | null> {
  const [order] = await tx<Order[]>`
    select * from private.orders where order_code = ${orderCode} for update
  `;
  if (!order) return null;
  const [fulfillment] = await tx<OrderFulfillmentRecord[]>`
    select * from private.order_fulfillment_records
    where order_id = ${order.id}
    order by delivered_at desc, created_at desc, id desc
    limit 1
  `;
  return { order, fulfillment: fulfillment ?? null };
}

export async function findActiveSupportCase(
  tx: DatabaseTransaction,
  orderId: string,
  issueType: SupportCaseIssueType,
) {
  const [supportCase] = await tx<SupportCase[]>`
    select * from private.support_cases
    where order_id = ${orderId} and issue_type = ${issueType}
      and status in ('NEW', 'IN_REVIEW', 'WAITING_PROVIDER', 'WAITING_CUSTOMER')
    order by created_at desc limit 1
  `;
  return supportCase ?? null;
}

export async function insertSupportCase(
  tx: DatabaseTransaction,
  input: {
    caseCode: string;
    order: Order;
    fulfillment: OrderFulfillmentRecord | null;
    requestKind: SupportCaseRequestKind;
    issueType: SupportCaseIssueType;
    subject: string | null;
    description: string;
    eligibility: WarrantyEligibilityStatus;
  },
) {
  const [supportCase] = await tx<SupportCase[]>`
    insert into private.support_cases (
      case_code, order_id, order_code_snapshot, customer_id,
      target_fulfillment_record_id, request_kind, issue_type,
      subject, description, eligibility_status, customer_last_message_at
    ) values (
      ${input.caseCode}, ${input.order.id}, ${input.order.order_code}, ${input.order.customer_id},
      ${input.fulfillment?.id ?? null}, ${input.requestKind}, ${input.issueType},
      ${input.subject}, ${input.description}, ${input.eligibility}, now()
    ) on conflict do nothing
    returning *
  `;
  return supportCase;
}

export async function insertSupportCaseEvent(
  tx: DatabaseTransaction,
  input: {
    caseId: string;
    eventType: SupportCaseEvent["event_type"];
    actorType: SupportCaseEvent["actor_type"];
    actorId?: string | null;
    visibility: SupportCaseEvent["visibility"];
    message?: string | null;
    metadata?: Record<string, unknown>;
  },
) {
  const [event] = await tx<SupportCaseEvent[]>`
    insert into private.support_case_events (
      case_id, event_type, actor_type, actor_id, visibility, message, metadata
    ) values (
      ${input.caseId}, ${input.eventType}, ${input.actorType}, ${safeUuid(input.actorId)},
      ${input.visibility}, ${input.message ?? null},
      ${tx.json(JSON.parse(JSON.stringify(input.metadata ?? {})))}
    ) returning *
  `;
  return event;
}

export async function getSupportCaseByCodeForCustomer(
  caseCode: string,
  customerId: string,
) {
  const [supportCase] = await withDatabaseReadRetry(
    (sql) => sql<SupportCase[]>`
    select * from private.support_cases
    where case_code = ${caseCode} and customer_id = ${customerId}
    limit 1
  `,
  );
  return supportCase ?? null;
}

export async function getSupportCaseByCodeForOrder(
  caseCode: string,
  orderId: string,
) {
  const [supportCase] = await withDatabaseReadRetry(
    (sql) => sql<SupportCase[]>`
    select * from private.support_cases
    where case_code = ${caseCode} and order_id = ${orderId}
    limit 1
  `,
  );
  return supportCase ?? null;
}

export async function getAuthorizedSupportOrderId(input: {
  orderCode: string;
  customerId?: string | null;
  accessToken?: string | null;
}) {
  const tokenHash = input.accessToken ? hashToken(input.accessToken) : null;
  const [row] = await withDatabaseReadRetry(
    (sql) => sql<Array<{ id: string }>>`
    select order_row.id
    from private.orders order_row
    where order_row.order_code = ${input.orderCode}
      and (
        (${input.customerId ?? null}::uuid is not null and order_row.customer_id = ${input.customerId ?? null})
        or (${tokenHash}::text is not null and exists (
          select 1 from private.order_access_tokens access_token
          where access_token.order_id = order_row.id and access_token.token_hash = ${tokenHash}
            and access_token.revoked_at is null and access_token.expires_at > now()
        ))
      )
    limit 1
  `,
  );
  return row?.id ?? null;
}

export async function getCustomerSupportCases(customerId: string) {
  return withDatabaseReadRetry(
    (sql) => sql<SupportCase[]>`
    select * from private.support_cases
    where customer_id = ${customerId}
    order by created_at desc limit 100
  `,
  );
}

export async function getSupportCasesByOrderId(orderId: string) {
  return withDatabaseReadRetry(
    (sql) => sql<SupportCase[]>`
    select * from private.support_cases
    where order_id = ${orderId}
    order by created_at desc limit 100
  `,
  );
}

export async function getPublicSupportCaseRows(input: {
  customerId?: string | null;
  orderId?: string | null;
  caseCode?: string | null;
}) {
  return withDatabaseReadRetry(
    (sql) => sql<PublicSupportCaseRow[]>`
    select row_to_json(support_case)::jsonb as support_case,
      order_row.product_name,
      coalesce(timeline.events, '[]'::jsonb) as events
    from private.support_cases support_case
    join private.orders order_row on order_row.id = support_case.order_id
    left join lateral (
      select jsonb_agg(row_to_json(event_row) order by event_row.created_at, event_row.id) as events
      from private.support_case_events event_row
      where event_row.case_id = support_case.id and event_row.visibility = 'CUSTOMER'
    ) timeline on true
    where (${input.customerId ?? null}::uuid is null or support_case.customer_id = ${input.customerId ?? null})
      and (${input.orderId ?? null}::uuid is null or support_case.order_id = ${input.orderId ?? null})
      and (${input.caseCode ?? null}::text is null or support_case.case_code = ${input.caseCode ?? null})
    order by support_case.created_at desc
    limit 100
  `,
  );
}

export async function getCustomerVisibleSupportEvents(caseId: string) {
  return withDatabaseReadRetry(
    (sql) => sql<SupportCaseEvent[]>`
    select * from private.support_case_events
    where case_id = ${caseId} and visibility = 'CUSTOMER'
    order by created_at, id
  `,
  );
}

export async function getAdminSupportCaseList(input: {
  page: number;
  pageSize: number;
  status?: string | null;
  requestKind?: string | null;
  issueType?: string | null;
  eligibility?: string | null;
  resolution?: string | null;
  provider?: string | null;
  from?: string | null;
  to?: string | null;
  query?: string | null;
  view?: "ATTENTION" | "PROVIDER" | "CUSTOMER" | "ALL" | "CLOSED";
}) {
  const offset = (input.page - 1) * input.pageSize;
  const search = input.query
    ? `%${input.query.replace(/[\\%_]/g, "\\$&")}%`
    : null;
  const provider = input.provider
    ? `%${input.provider.replace(/[\\%_]/g, "\\$&")}%`
    : null;
  return withDatabaseReadRetry(
    (sql) => sql<AdminSupportCaseListItem[]>`
    with recursive fulfillment_roots as (
      select id, id as root_id
      from private.order_fulfillment_records
      where record_type = 'ORIGINAL'
      union all
      select child.id, parent.root_id
      from private.order_fulfillment_records child
      join fulfillment_roots parent on child.replacement_of_id = parent.id
    )
    select support_case.*, order_row.product_name, order_row.customer_name, order_row.customer_contact,
      original_fulfillment.provider_name_snapshot, original_fulfillment.provider_order_id,
      count(*) over()::int as total_count
    from private.support_cases support_case
    join private.orders order_row on order_row.id = support_case.order_id
    left join fulfillment_roots roots on roots.id = support_case.target_fulfillment_record_id
    left join private.order_fulfillment_records original_fulfillment on original_fulfillment.id = roots.root_id
    where (${input.status ?? null}::text is null or support_case.status = ${input.status ?? null})
      and (${input.from ?? null}::timestamptz is null or support_case.created_at >= ${input.from ?? null}::timestamptz)
      and (${input.to ?? null}::timestamptz is null or support_case.created_at < ${input.to ?? null}::timestamptz)
      and (${input.view ?? "ALL"} = 'ALL'
        or (${input.view ?? "ALL"} = 'ATTENTION' and support_case.status in ('NEW', 'IN_REVIEW'))
        or (${input.view ?? "ALL"} = 'PROVIDER' and support_case.status = 'WAITING_PROVIDER')
        or (${input.view ?? "ALL"} = 'CUSTOMER' and support_case.status = 'WAITING_CUSTOMER')
        or (${input.view ?? "ALL"} = 'CLOSED' and support_case.status in ('RESOLVED', 'REJECTED', 'CANCELLED')))
      and (${input.requestKind ?? null}::text is null or support_case.request_kind = ${input.requestKind ?? null})
      and (${input.issueType ?? null}::text is null or support_case.issue_type = ${input.issueType ?? null})
      and (${input.eligibility ?? null}::text is null or support_case.eligibility_status = ${input.eligibility ?? null})
      and (${input.resolution ?? null}::text is null or support_case.resolution_type = ${input.resolution ?? null})
      and (${provider}::text is null or original_fulfillment.provider_name_snapshot ilike ${provider} escape '\\'
        or original_fulfillment.provider_code_snapshot ilike ${provider} escape '\\')
      and (${search}::text is null
        or support_case.case_code ilike ${search} escape '\\'
        or support_case.order_code_snapshot ilike ${search} escape '\\'
        or order_row.customer_name ilike ${search} escape '\\'
        or order_row.customer_contact ilike ${search} escape '\\'
        or order_row.product_name ilike ${search} escape '\\'
        or original_fulfillment.provider_name_snapshot ilike ${search} escape '\\'
        or original_fulfillment.provider_order_id ilike ${search} escape '\\')
    order by support_case.created_at desc
    limit ${input.pageSize} offset ${offset}
  `,
  );
}

export async function getAdminSupportCaseDetail(
  caseCode: string,
): Promise<AdminSupportCaseDetail | null> {
  const [row] = await withDatabaseReadRetry(
    (readSql) => readSql<
      Array<{
        support_case: SupportCase;
        order_data: AdminSupportCaseDetail["order"];
        fulfillment: OrderFulfillmentRecord | null;
      }>
    >`
    select row_to_json(support_case)::jsonb as support_case,
      jsonb_build_object(
        'id', order_row.id, 'order_code', order_row.order_code,
        'customer_name', order_row.customer_name, 'customer_contact', order_row.customer_contact,
        'product_name', order_row.product_name, 'sell_price', order_row.sell_price,
        'status', order_row.status,
        'fulfillment_type', order_row.fulfillment_type::text,
        'shop_product_id', order_row.shop_product_id,
        'delivered_at', order_row.delivered_at, 'warranty_started_at', order_row.warranty_started_at,
        'warranty_expires_at', order_row.warranty_expires_at,
        'warranty_policy_snapshot', order_row.warranty_policy_snapshot
      ) as order_data,
      case when fulfillment.id is null then null else
        row_to_json(fulfillment)::jsonb || jsonb_build_object(
          'provider_archived', source_provider.archived_at is not null
        )
      end as fulfillment
    from private.support_cases support_case
    join private.orders order_row on order_row.id = support_case.order_id
    left join private.order_fulfillment_records fulfillment
      on fulfillment.id = support_case.target_fulfillment_record_id
    left join private.providers source_provider on source_provider.id = fulfillment.provider_id
    where support_case.case_code = ${caseCode} limit 1
  `,
  );
  if (!row) return null;

  const providerId = row.fulfillment?.provider_id ?? null;
  const eventsPromise = withDatabaseReadRetry(
    (readSql) => readSql<SupportCaseEvent[]>`
    select * from (
      select * from private.support_case_events where case_id = ${row.support_case.id}
      order by created_at desc, id desc limit 300
    ) recent_events
    order by created_at, id
  `,
  );
  const contactsPromise: Promise<ProviderSupportContact[]> = providerId
    ? withDatabaseReadRetry(
        async (readSql) => readSql<ProviderSupportContact[]>`
        select * from private.provider_support_contacts
        where provider_id = ${providerId} and is_active = true
        order by is_primary desc, created_at limit 1
      `,
      )
    : Promise.resolve([]);
  type FulfillmentHistoryRow = OrderFulfillmentRecord & {
    inventory_display_hint: string | null;
    replacement_reason: string | null;
  };
  const historyPromise = withDatabaseReadRetry(
    (readSql) => readSql<FulfillmentHistoryRow[]>`
    select fulfillment.*,
      coalesce(replacement_item.display_hint, original_item.display_hint) as inventory_display_hint,
      replacement.reason as replacement_reason
    from private.order_fulfillment_records fulfillment
    left join private.support_case_replacements replacement
      on replacement.fulfillment_record_id = fulfillment.id
    left join private.product_inventory_items replacement_item
      on replacement_item.id = replacement.inventory_item_id
    left join private.product_inventory_items original_item
      on fulfillment.record_type = 'ORIGINAL'
      and original_item.delivered_order_id = fulfillment.order_id
    where fulfillment.order_id = ${row.support_case.order_id}
    order by fulfillment.delivered_at, fulfillment.created_at, fulfillment.id
  `,
  );
  const replacementsPromise = withDatabaseReadRetry(
    (readSql) => readSql<SupportCaseReplacement[]>`
    select id, case_id, order_id, replacement_of_fulfillment_record_id,
      replacement_source_type, inventory_item_id, fulfillment_record_id, selection_strategy, reason,
      sequence_number,
      provider_id, provider_product_id, provider_code_snapshot, provider_name_snapshot,
      provider_product_name_snapshot, external_product_id_snapshot, status, idempotency_key,
      provider_order_id, cost_price_snapshot, warranty_policy_snapshot, warranty_started_at,
      warranty_expires_at, attempts, last_error_code, last_error_safe, created_at, updated_at, completed_at
    from private.support_case_replacements where case_id = ${row.support_case.id}
    order by sequence_number
  `,
  );
  const [events, contacts, history, replacements] = await Promise.all([
    eventsPromise,
    contactsPromise,
    historyPromise,
    replacementsPromise,
  ]);
  const fulfillment = row.fulfillment;
  const providerArchived = Boolean(
    fulfillment && "provider_archived" in fulfillment
      ? (
          fulfillment as OrderFulfillmentRecord & {
            provider_archived?: boolean;
          }
        ).provider_archived
      : false,
  );
  return {
    case: row.support_case,
    order: row.order_data,
    source: {
      fulfillment_record_id: fulfillment?.id ?? null,
      record_type: fulfillment?.record_type ?? null,
      provider_name: fulfillment?.provider_name_snapshot ?? null,
      provider_code: fulfillment?.provider_code_snapshot ?? null,
      provider_archived: providerArchived,
      provider_product_name:
        fulfillment?.provider_product_name_snapshot ?? null,
      external_product_id: fulfillment?.external_product_id_snapshot ?? null,
      provider_order_id: fulfillment?.provider_order_id ?? null,
      cost_price: fulfillment ? Number(fulfillment.cost_price_snapshot) : null,
      delivered_at: fulfillment?.delivered_at ?? null,
      support_contact: contacts[0]
        ? {
            id: contacts[0].id,
            label: contacts[0].label,
            channel: contacts[0].channel,
            value: contacts[0].value,
            url: contacts[0].url,
            note: contacts[0].note,
          }
        : null,
    },
    fulfillment_history: history.map((record) => ({
      id: record.id,
      record_type: record.record_type,
      replacement_of_id: record.replacement_of_id,
      provider_name: record.provider_name_snapshot,
      provider_product_name: record.provider_product_name_snapshot,
      provider_order_id: record.provider_order_id,
      external_product_id: record.external_product_id_snapshot,
      cost_price: Number(record.cost_price_snapshot),
      warranty_policy: record.warranty_policy_snapshot,
      delivered_at: record.delivered_at,
      inventory_display_hint: record.inventory_display_hint,
      replacement_reason: record.replacement_reason,
    })),
    replacements: replacements.map((replacement) => ({
      ...replacement,
      cost_price_snapshot: Number(replacement.cost_price_snapshot),
      attempts: Number(replacement.attempts),
    })),
    events,
  };
}

let cachedSupportAttention: { count: number; expiresAt: number } | null = null;

export async function getSupportAttentionCount(forceFresh = false) {
  const now = Date.now();
  if (!forceFresh && cachedSupportAttention && now < cachedSupportAttention.expiresAt) {
    return cachedSupportAttention.count;
  }
  const [row] = await withDatabaseReadRetry(
    (sql) => sql<Array<{ count: number }>>`
    select count(*)::int as count from private.support_cases
    where status in ('NEW', 'IN_REVIEW')
  `,
  );
  const count = Number(row?.count ?? 0);
  cachedSupportAttention = { count, expiresAt: now + 15_000 };
  return count;
}

export async function searchReplacementSourceProducts(input: {
  query: string;
  providerId?: string | null;
  limit?: number;
}): Promise<ReplacementSourceProduct[]> {
  const query = input.query.trim().slice(0, 100);
  const pattern = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
  const limit = Math.min(30, Math.max(1, input.limit ?? 20));
  return withDatabaseReadRetry(
    (sql) => sql<ReplacementSourceProduct[]>`
    select provider.id as provider_id, provider.code as provider_code, provider.name as provider_name,
      product.id as provider_product_id, product.external_product_id,
      product.name as product_name, product.cost_price,
      case when coalesce(product.raw_data->>'stock', product.raw_data->>'quantity', product.raw_data->'stats'->>'available', '') ~ '^[0-9]+([.][0-9]+)?$'
        then coalesce(product.raw_data->>'stock', product.raw_data->>'quantity', product.raw_data->'stats'->>'available')::numeric
        else null end as stock_quantity,
      case
        when coalesce(product.raw_data->>'stock', product.raw_data->>'quantity', product.raw_data->'stats'->>'available', '') ~ '^[0-9]+([.][0-9]+)?$'
          and coalesce(product.raw_data->>'stock', product.raw_data->>'quantity', product.raw_data->'stats'->>'available')::numeric <= 0 then 'OUT_OF_STOCK'
        when lower(coalesce(product.raw_data->>'inStock', product.raw_data->>'in_stock', '')) = 'false' then 'OUT_OF_STOCK'
        else 'AVAILABLE' end as stock_status
    from private.provider_products product
    join private.providers provider on provider.id = product.provider_id
    where provider.is_active = true and provider.archived_at is null
      and provider.type = 'API' and product.is_active = true and product.archived_at is null
      and (${input.providerId ?? null}::uuid is null or provider.id = ${input.providerId ?? null})
      and (${query} = '' or product.name ilike ${pattern} escape '\\'
        or coalesce(product.external_product_id, '') ilike ${pattern} escape '\\')
    order by case when product.name ilike ${query ? `${query}%` : "%"} then 0 else 1 end,
      provider.name, product.name
    limit ${limit}
  `,
  ).then((rows) =>
    rows.map((row) => ({
      ...row,
      cost_price: Number(row.cost_price),
      stock_quantity:
        row.stock_quantity === null ? null : Number(row.stock_quantity),
    })),
  );
}
