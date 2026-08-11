import "server-only";

import { hasDatabaseConfig, withDatabaseReadRetry } from "@/lib/database";
import { hasCustomerApprovalSchema } from "@/lib/auth/customer-approval-schema";
import type { AdminCustomerSummary, AdminOrderSummary } from "@/types/admin";

export async function getAdminOrderSummary(): Promise<AdminOrderSummary> {
  if (!hasDatabaseConfig()) return { attention: 0, latestCreatedAt: null, latestUpdatedAt: null, total: 0 };
  const [summary] = await withDatabaseReadRetry((sql) => sql<Array<{
    attention: number;
    latest_created_at: string | null;
    latest_updated_at: string | null;
    total: number;
  }>>`
    select count(*)::int as total,
      count(*) filter (
        where status in ('DA_THANH_TOAN', 'DANG_XU_LY', 'DANG_GOI_API', 'LOI_API', 'CHO_XU_LY_THU_CONG')
      )::int as attention,
      max(created_at)::text as latest_created_at,
      max(updated_at)::text as latest_updated_at
    from private.orders
  `);
  return {
    attention: Number(summary?.attention ?? 0),
    latestCreatedAt: summary?.latest_created_at ?? null,
    latestUpdatedAt: summary?.latest_updated_at ?? null,
    total: Number(summary?.total ?? 0),
  };
}

export async function getAdminCustomerSummary(): Promise<AdminCustomerSummary> {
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
  return { total: Number(summary?.total ?? 0), pending: Number(summary?.pending ?? 0) };
}
