import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSupportCaseList } from "@/lib/db/support-cases";
import {
  SUPPORT_CASE_ISSUE_TYPES,
  SUPPORT_CASE_RESOLUTION_TYPES,
  SUPPORT_CASE_STATUSES,
} from "@/types";

const KINDS = new Set(["SUPPORT", "WARRANTY"]);
const ELIGIBILITY = new Set([
  "ELIGIBLE",
  "EXPIRED",
  "NO_WARRANTY",
  "MANUAL_REVIEW",
  "NOT_DELIVERED",
  "ORDER_INVALID",
]);

function intParam(value: string | null, fallback: number, max: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0
    ? Math.min(parsed, max)
    : fallback;
}

function dateParam(value: string | null) {
  if (!value) return null;
  if (
    !/^\d{4}-\d{2}-\d{2}(?:T.*Z)?$/.test(value) ||
    Number.isNaN(Date.parse(value))
  )
    return undefined;
  return value;
}

export async function GET(request: Request) {
  const authError = await requireAdminApi(request, { permission: "support.read" });
  if (authError) return authError;
  const query = new URL(request.url).searchParams;
  const status = query.get("status");
  const requestKind = query.get("request_kind");
  const issueType = query.get("issue_type");
  const eligibility = query.get("eligibility");
  const q = query.get("q")?.trim().slice(0, 160) || null;
  const provider = query.get("provider")?.trim().slice(0, 100) || null;
  const resolution = query.get("resolution")?.trim().slice(0, 80) || null;
  const from = dateParam(query.get("from")?.trim() || null);
  const to = dateParam(query.get("to")?.trim() || null);
  const requestedView = query.get("view")?.toUpperCase() ?? "ALL";
  const view = ["ATTENTION", "PROVIDER", "CUSTOMER", "ALL", "CLOSED"].includes(
    requestedView,
  )
    ? (requestedView as
        | "ATTENTION"
        | "PROVIDER"
        | "CUSTOMER"
        | "ALL"
        | "CLOSED")
    : "ALL";
  if (status && !SUPPORT_CASE_STATUSES.includes(status as never)) {
    return NextResponse.json(
      { ok: false, message: "Trạng thái không hợp lệ." },
      { status: 400 },
    );
  }
  if (requestKind && !KINDS.has(requestKind))
    return NextResponse.json(
      { ok: false, message: "Loại yêu cầu không hợp lệ." },
      { status: 400 },
    );
  if (issueType && !SUPPORT_CASE_ISSUE_TYPES.includes(issueType as never))
    return NextResponse.json(
      { ok: false, message: "Loại sự cố không hợp lệ." },
      { status: 400 },
    );
  if (eligibility && !ELIGIBILITY.has(eligibility))
    return NextResponse.json(
      { ok: false, message: "Tình trạng bảo hành không hợp lệ." },
      { status: 400 },
    );
  if (
    resolution &&
    !SUPPORT_CASE_RESOLUTION_TYPES.includes(resolution as never)
  )
    return NextResponse.json(
      { ok: false, message: "Kết quả xử lý không hợp lệ." },
      { status: 400 },
    );
  if (from === undefined || to === undefined)
    return NextResponse.json(
      { ok: false, message: "Khoảng thời gian không hợp lệ." },
      { status: 400 },
    );

  const page = intParam(query.get("page"), 1, 100_000);
  const pageSize = intParam(query.get("page_size"), 40, 50);
  const rows = await getAdminSupportCaseList({
    page,
    pageSize,
    status,
    requestKind,
    issueType,
    eligibility,
    resolution,
    from,
    to,
    query: q,
    provider,
    view,
  });
  const total = rows[0]?.total_count ?? 0;
  const data = rows.map((row) => {
    const compact = { ...row };
    delete (compact as Partial<typeof compact>).total_count;
    return compact;
  });
  return NextResponse.json({
    ok: true,
    data,
    pagination: {
      page,
      page_size: pageSize,
      total,
      total_pages: Math.ceil(total / pageSize),
    },
  });
}
