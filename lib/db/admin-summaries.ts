import "server-only";

import { hasDatabaseConfig, withDatabaseReadRetry } from "@/lib/database";
import { hasCustomerApprovalSchema } from "@/lib/auth/customer-approval-schema";
import type { AdminCustomerSummary, AdminOrderSummary } from "@/types/admin";

let cachedOrderSummary: { data: AdminOrderSummary; expiresAt: number } | null = null;
let cachedCustomerSummary: { data: AdminCustomerSummary; expiresAt: number } | null = null;

export async function getAdminOrderSummary(forceFresh = false): Promise<AdminOrderSummary> {
  const now = Date.now();
  if (!forceFresh && cachedOrderSummary && now < cachedOrderSummary.expiresAt) {
    return cachedOrderSummary.data;
  }
  if (!hasDatabaseConfig()) return { attention: 0, latestCreatedAt: null, latestUpdatedAt: null, total: 0 };
  const [summary] = await withDatabaseReadRetry((sql) => sql<Array<{
    attention: number;
    latest_created_at: string | null;
    latest_updated_at: string | null;
    total: number;
  }>>`
    with order_queue as (
      select o.*,
        case
          when o.payment_review_required = true then true
          when fj.status = 'UNKNOWN' then true
          when o.status = 'LOI_API' or fj.status = 'FAILED_SAFE' then true
          when o.status in ('CHO_XU_LY_THU_CONG', 'DANG_XU_LY', 'DA_THANH_TOAN') then true
          when o.status = 'DANG_GOI_API' and (
            fj.status is null
            or (fj.status in ('PENDING', 'PROCESSING') and coalesce(fj.updated_at, o.updated_at) < now() - interval '5 minutes')
          ) then true
          else false
        end as needs_attention
      from private.orders o
      left join lateral (
        select status, updated_at
        from private.fulfillment_jobs
        where order_id = o.id
        order by created_at desc, id desc
        limit 1
      ) fj on true
    )
    select count(*)::int as total,
      count(*) filter (where needs_attention)::int as attention,
      max(created_at)::text as latest_created_at,
      max(updated_at)::text as latest_updated_at
    from order_queue
  `);
  const result: AdminOrderSummary = {
    attention: Number(summary?.attention ?? 0),
    latestCreatedAt: summary?.latest_created_at ?? null,
    latestUpdatedAt: summary?.latest_updated_at ?? null,
    total: Number(summary?.total ?? 0),
  };
  cachedOrderSummary = { data: result, expiresAt: now + 15_000 };
  return result;
}

export async function getAdminCustomerSummary(forceFresh = false): Promise<AdminCustomerSummary> {
  const now = Date.now();
  if (!forceFresh && cachedCustomerSummary && now < cachedCustomerSummary.expiresAt) {
    return cachedCustomerSummary.data;
  }
  if (!hasDatabaseConfig()) return { total: 0, pending: 0 };
  let summary: { total: number; pending: number } | undefined;
  if (await hasCustomerApprovalSchema()) {
    [summary] = await withDatabaseReadRetry((sql) => sql<Array<{ total: number; pending: number }>>`
      select count(*)::int as total, count(*) filter (where approval_status = 'PENDING')::int as pending
      from private.customers where password_hash is not null
    `);
  } else {
    [summary] = await withDatabaseReadRetry((sql) => sql<Array<{ total: number; pending: number }>>`
      select count(*)::int as total, count(*) filter (where is_active = false)::int as pending
      from private.customers where password_hash is not null
    `);
  }
  const result: AdminCustomerSummary = { total: Number(summary?.total ?? 0), pending: Number(summary?.pending ?? 0) };
  cachedCustomerSummary = { data: result, expiresAt: now + 15_000 };
  return result;
}
