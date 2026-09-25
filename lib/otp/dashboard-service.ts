import "server-only";
import { withDatabaseReadRetry } from "@/lib/database";

export type DashboardMetrics = {
  totalAccounts: number;
  activeAccounts: number;
  disabledAccounts: number;
  deadAccounts: number;
  otpRequestsToday: number;
  failedRequestsToday: number;
  recentRequests: {
    id: string;
    email: string;
    eventType: string;
    outcome: string;
    reason: string | null;
    createdAt: string;
    ipHash: string | null;
  }[];
};

export async function getDashboardMetrics(): Promise<DashboardMetrics> {
  return withDatabaseReadRetry(async (sql) => {
    // 1. Account counts by status
    const [accountCounts] = await sql<{
      total: string;
      active: string;
      disabled: string;
      dead: string;
    }[]>`
      select
        count(*)::text as total,
        count(*) filter (where status = 'ACTIVE')::text as active,
        count(*) filter (where status = 'DISABLED')::text as disabled,
        count(*) filter (where status = 'DEAD')::text as dead
      from otp.accounts
    `;

    // 2. Today's request counts (since midnight UTC or local day)
    const [requestCounts] = await sql<{
      total_today: string;
      failed_today: string;
    }[]>`
      select
        count(*)::text as total_today,
        count(*) filter (where event_type in ('PUBLIC_OTP_RATE_LIMITED', 'PUBLIC_OTP_REJECTED') or outcome in ('FAILURE', 'DENIED'))::text as failed_today
      from otp.audit_logs
      where event_type in ('PUBLIC_OTP_SUCCESS', 'PUBLIC_OTP_RATE_LIMITED', 'PUBLIC_OTP_REJECTED')
        and created_at >= current_date
    `;

    // 3. Last 10 OTP requests
    const recentLogs = await sql<{
      id: string;
      event_type: string;
      outcome: string;
      email: string | null;
      reason: string | null;
      ip_hash: string | null;
      created_at: Date;
    }[]>`
      select
        id,
        event_type,
        outcome,
        metadata->>'email' as email,
        coalesce(metadata->>'reason', metadata->>'rateLimitType') as reason,
        ip_hash,
        created_at
      from otp.audit_logs
      where event_type in ('PUBLIC_OTP_SUCCESS', 'PUBLIC_OTP_RATE_LIMITED', 'PUBLIC_OTP_REJECTED')
      order by created_at desc
      limit 10
    `;

    return {
      totalAccounts: Number(accountCounts?.total ?? 0),
      activeAccounts: Number(accountCounts?.active ?? 0),
      disabledAccounts: Number(accountCounts?.disabled ?? 0),
      deadAccounts: Number(accountCounts?.dead ?? 0),
      otpRequestsToday: Number(requestCounts?.total_today ?? 0),
      failedRequestsToday: Number(requestCounts?.failed_today ?? 0),
      recentRequests: recentLogs.map((log) => {
        let createdAtStr = new Date().toISOString();
        try {
          if (log.created_at) {
            createdAtStr = new Date(log.created_at as unknown as string | number | Date).toISOString();
          }
        } catch {
          // fallback to now
        }
        return {
          id: log.id,
          email: log.email || "—",
          eventType: log.event_type,
          outcome: log.outcome,
          reason: log.reason,
          createdAt: createdAtStr,
          ipHash: log.ip_hash ? `${log.ip_hash.substring(0, 8)}...` : "—",
        };
      }),
    };
  });
}
