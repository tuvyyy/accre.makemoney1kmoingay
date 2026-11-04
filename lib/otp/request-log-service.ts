import "server-only";
import type { Sql } from "postgres";
import { withDatabaseReadRetry } from "@/lib/database";

// One read model for the old public endpoint and the authenticated customer
// portal. Portal OTP requests are not duplicated into the old audit table.
export function otpRequestEvents(sql: Sql) {
  return sql`
    select 'legacy:' || l.id::text as id, 'LEGACY'::text as source,
      l.event_type::text, l.outcome::text, l.created_at,
      l.metadata->>'email' as email,
      coalesce(l.metadata->>'reason', l.metadata->>'rateLimitType') as reason,
      l.ip_hash, l.user_agent_hash, null::text as customer_id,
      null::text as customer_name, null::text as customer_contact,
      null::text as browser, null::text as os, null::text as device_type,
      null::timestamptz as web_login_at, null::text as session_id
    from otp.audit_logs l
    where l.event_type in ('PUBLIC_OTP_SUCCESS','PUBLIC_OTP_RATE_LIMITED','PUBLIC_OTP_REJECTED')
    union all
    select 'portal:' || e.id::text, 'PORTAL'::text,
      case when e.outcome='SUCCESS' then 'PUBLIC_OTP_SUCCESS'
        when e.reason='RATE_LIMITED' then 'PUBLIC_OTP_RATE_LIMITED'
        else 'PUBLIC_OTP_REJECTED' end,
      e.outcome, e.occurred_at, a.email, e.reason, d.ip_hash, s.user_agent_hash,
      c.id::text, c.name, coalesce(c.phone,c.email,c.contact),
      d.browser,d.os,d.device_type,s.created_at,e.session_id::text
    from private.otp_access_events e
    join private.customers c on c.id=e.customer_id
    left join otp.accounts a on a.id=e.account_id
    left join private.otp_session_details d on d.session_id=e.session_id
    left join private.customer_sessions s on s.id=e.session_id
    where e.event_type='OTP_REQUEST'
  `;
}

export type OtpLogSummary = {
  requests: number;
  successes: number;
  successfulCustomers: number;
  successfulAccounts: number;
};
export type OtpLogFilters = { search: string; result: string; from: string | null; to: string | null; page: number; pageSize: number };

export function parseOtpLogFilters(params: URLSearchParams): OtpLogFilters {
  function bound(value: string | null, fallback: number, max: number) {
    const parsed = Number(value);
    return value && Number.isFinite(parsed) ? Math.min(max, Math.max(1, Math.floor(parsed))) : fallback;
  }
  function date(value: string | null) {
    if (!value) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value)
      throw new Error("Ngày lọc không hợp lệ.");
    return new Date(`${value}T00:00:00+07:00`);
  }
  const from = date(params.get("fromDate"));
  const to = date(params.get("toDate"));
  if (from && to && from > to) throw new Error("Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.");
  const result = params.get("result") || "ALL";
  if (!["ALL","SUCCESS","RATE_LIMITED","NOT_FOUND","ACCOUNT_DISABLED","SECRET_ERROR","DENIED"].includes(result)) throw new Error("Bộ lọc kết quả không hợp lệ.");
  return {
    search: (params.get("search") || "").trim().slice(0, 255), result,
    from: from?.toISOString() ?? null,
    to: to ? new Date(to.getTime() + 86400000).toISOString() : null,
    page: bound(params.get("page"), 1, 10000), pageSize: bound(params.get("pageSize"), 50, 100),
  };
}

export async function getOtpRequestLogs(filters: OtpLogFilters) {
  const pattern = `%${filters.search.replace(/[\\%_]/g, "\\$&")}%`;
  const [row] = await withDatabaseReadRetry(sql => sql<{ total: number; items: unknown[]; summary: OtpLogSummary }[]>`
    with events as (${otpRequestEvents(sql)}), scoped as (
      select * from events
      where (${filters.search}='' or email ilike ${pattern} or customer_name ilike ${pattern} or customer_contact ilike ${pattern})
        and (${filters.from}::timestamptz is null or created_at>=${filters.from}::timestamptz)
        and (${filters.to}::timestamptz is null or created_at<${filters.to}::timestamptz)
    ), filtered as (
      select * from scoped where ${filters.result}='ALL'
        or (${filters.result}='SUCCESS' and event_type='PUBLIC_OTP_SUCCESS')
        or (${filters.result}='RATE_LIMITED' and event_type='PUBLIC_OTP_RATE_LIMITED')
        or (${filters.result}='NOT_FOUND' and reason in ('ACCOUNT_NOT_FOUND','LOOKUP_FAILED'))
        or (${filters.result}='ACCOUNT_DISABLED' and reason in ('ACCOUNT_DISABLED','ACCOUNT_DEAD'))
        or (${filters.result}='SECRET_ERROR' and reason in ('MISSING_TOTP_SECRET','SECRET_DECRYPTION_ERROR','TOTP_GENERATION_ERROR','SECRET_UNAVAILABLE'))
        or (${filters.result}='DENIED' and event_type='PUBLIC_OTP_REJECTED')
    ), paged as (
      select * from filtered order by created_at desc,id desc limit ${filters.pageSize} offset ${(filters.page-1)*filters.pageSize}
    )
    select (select count(*)::int from filtered) as total,
      coalesce((select jsonb_agg(to_jsonb(paged) order by created_at desc,id desc) from paged),'[]'::jsonb) as items,
      (select jsonb_build_object(
        'requests',count(*),
        'successes',count(*) filter(where event_type='PUBLIC_OTP_SUCCESS'),
        'successfulCustomers',count(distinct customer_id) filter(where event_type='PUBLIC_OTP_SUCCESS'),
        'successfulAccounts',count(distinct lower(email)) filter(where event_type='PUBLIC_OTP_SUCCESS')
      ) from scoped) as summary
  `);
  return { items: row?.items ?? [], total: Number(row?.total ?? 0), summary: row?.summary ?? { requests: 0, successes: 0, successfulCustomers: 0, successfulAccounts: 0 }, page: filters.page, pageSize: filters.pageSize, updatedAt: new Date().toISOString() };
}
