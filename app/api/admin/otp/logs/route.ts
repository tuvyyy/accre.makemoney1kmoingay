import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { withDatabaseReadRetry } from "@/lib/database";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authError = await requireAdminApi(request, { permission: "dashboard.read" });
  if (authError) return authError;

  const { searchParams } = new URL(request.url);
  const resultFilter = searchParams.get("result") || "ALL";
  const search = searchParams.get("search")?.trim().toLowerCase() || "";
  const fromDate = searchParams.get("fromDate") || null;
  const toDate = searchParams.get("toDate") || null;
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get("pageSize") || "50", 10)));
  const offset = (page - 1) * pageSize;

  const searchPattern = `%${search.replace(/[%_\\]/g, "\\$&")}%`;

  const rows = await withDatabaseReadRetry((sql) => sql<Array<{
    total_count: number;
    items: unknown[];
  }>>`
    with base as (
      select
        l.id,
        l.event_type,
        l.outcome,
        l.created_at::text,
        l.ip_hash,
        l.user_agent_hash,
        l.metadata->>'email' as email,
        coalesce(l.metadata->>'reason', l.metadata->>'rateLimitType') as reason
      from otp.audit_logs l
      where l.event_type in ('PUBLIC_OTP_SUCCESS', 'PUBLIC_OTP_RATE_LIMITED', 'PUBLIC_OTP_REJECTED')
        and (${search} = '' or lower(coalesce(l.metadata->>'email', '')) ilike ${searchPattern} escape '\\')
        and (${fromDate}::timestamptz is null or l.created_at >= ${fromDate}::timestamptz)
        and (${toDate}::timestamptz is null or l.created_at <= ${toDate}::timestamptz)
        and (
          ${resultFilter} = 'ALL'
          or (${resultFilter} = 'SUCCESS' and l.event_type = 'PUBLIC_OTP_SUCCESS')
          or (${resultFilter} = 'RATE_LIMITED' and l.event_type = 'PUBLIC_OTP_RATE_LIMITED')
          or (${resultFilter} = 'NOT_FOUND' and coalesce(l.metadata->>'reason', '') in ('ACCOUNT_NOT_FOUND', 'LOOKUP_FAILED'))
          or (${resultFilter} = 'ACCOUNT_DISABLED' and coalesce(l.metadata->>'reason', '') in ('ACCOUNT_DISABLED', 'ACCOUNT_DEAD'))
          or (${resultFilter} = 'SECRET_ERROR' and coalesce(l.metadata->>'reason', '') in ('MISSING_TOTP_SECRET', 'SECRET_DECRYPTION_ERROR', 'TOTP_GENERATION_ERROR'))
        )
    ), paged as (
      select * from base
      order by created_at desc
      limit ${pageSize} offset ${offset}
    )
    select
      (select count(*)::int from base) as total_count,
      coalesce(jsonb_agg(to_jsonb(paged)), '[]'::jsonb) as items
    from paged
  `);

  const result = rows[0] || { total_count: 0, items: [] };

  return NextResponse.json({
    items: result.items || [],
    total: Number(result.total_count || 0),
    page,
    pageSize,
  });
}
