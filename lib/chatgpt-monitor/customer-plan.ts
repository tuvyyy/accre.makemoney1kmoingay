import "server-only";
import { database } from "@/lib/database";
import type { CustomerPlanStatus } from "./customer-plan-display";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PlanRow = CustomerPlanStatus & { account_id: string };

// Reads only stored results. Opening the page never contacts ChatGPT; at most it
// moves a stale check forward in the queue the monitor worker already drains.
export async function customerPlanStatuses(accountIds: string[]) {
  const ids = [...new Set(accountIds.filter((id) => UUID.test(id)))].slice(0, 50);
  const statuses = new Map<string, CustomerPlanStatus>();
  if (!ids.length) return statuses;
  try {
    const sql = database();
    // Stale = no confirmed check in 6h. attempted_at keeps a failing login from
    // being retried more than hourly however often customers reload.
    await sql`update otp.chatgpt_monitors set next_check_at=now(),updated_at=now()
      where account_id in ${sql(ids)} and enabled and next_check_at>now()
        and (locked_until is null or locked_until<=now())
        and (last_checked_at is null or last_checked_at<now()-interval '6 hours')
        and (attempted_at is null or attempted_at<now()-interval '1 hour')`;
    const rows = await sql<PlanRow[]>`select account_id,last_known_plan as plan,
        case when last_known_plan in ('PLUS','PRO') then period_end::text end as period_end,
        last_checked_at::text as checked_at
      from otp.chatgpt_monitors where account_id in ${sql(ids)}`;
    for (const { account_id, ...status } of rows) statuses.set(account_id, status);
  } catch {
    // Plan status is informational; OTP access must not depend on it.
  }
  return statuses;
}

export async function withCustomerPlans<T extends { account_id: string }>(grants: T[]) {
  const statuses = await customerPlanStatuses(grants.map((grant) => grant.account_id));
  return grants.map((grant) => ({ ...grant, plus: statuses.get(grant.account_id) ?? null }));
}
