import { LifeBuoy, Search } from "lucide-react";
import Link from "next/link";
import { SupportModuleHeader } from "@/components/admin/support/SupportModuleHeader";
import { Badge } from "@/components/ui/Badge";
import { getAdminSupportCaseList } from "@/lib/db/support-cases";
import {
  eligibilityLabels,
  eligibilityTones,
  formatSupportDate,
  issueLabels,
  statusLabels,
  statusTones,
} from "@/lib/support-cases/display";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

type Params = Record<string, string | string[] | undefined>;
function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}
function hrefWith(params: URLSearchParams, values: Record<string, string>) {
  const next = new URLSearchParams(params);
  Object.entries(values).forEach(([key, value]) =>
    value ? next.set(key, value) : next.delete(key),
  );
  return `/admin/support?${next}`;
}

export default async function AdminSupportPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  await requireAdminPagePermission("support.read");
  const raw = await searchParams;
  const params = new URLSearchParams();
  Object.entries(raw).forEach(([key, value]) => {
    const item = first(value);
    if (item) params.set(key, item);
  });
  const view = (first(raw.view)?.toUpperCase() ?? "ATTENTION") as
    | "ATTENTION"
    | "PROVIDER"
    | "CUSTOMER"
    | "ALL"
    | "CLOSED";
  const status = first(raw.status)?.toUpperCase() ?? "";
  const supportedStatuses = new Set(["RESOLVED", "REJECTED", "CANCELLED"]);
  const statusFilter = supportedStatuses.has(status) ? status : null;
  const effectiveView = statusFilter ? "ALL" : view;
  const page = Math.max(1, Number(first(raw.page)) || 1);
  const query = first(raw.q)?.trim().slice(0, 160) ?? "";
  const provider = first(raw.provider)?.trim().slice(0, 100) ?? "";
  const resolution = first(raw.resolution)?.trim().slice(0, 80) ?? "";
  const requestKind = first(raw.request_kind)?.trim().toUpperCase() ?? "";
  const issueType = first(raw.issue_type)?.trim().toUpperCase() ?? "";
  const from = first(raw.from)?.trim() ?? "";
  const to = first(raw.to)?.trim() ?? "";
  const rows = await getAdminSupportCaseList({
    page,
    pageSize: 40,
    query,
    provider: provider || null,
    resolution: resolution || null,
    requestKind:
      requestKind === "WARRANTY" || requestKind === "SUPPORT"
        ? requestKind
        : null,
    issueType: issueType || null,
    from: /^\d{4}-\d{2}-\d{2}$/.test(from) ? `${from}T00:00:00.000Z` : null,
    to: /^\d{4}-\d{2}-\d{2}$/.test(to) ? `${to}T23:59:59.999Z` : null,
    view: effectiveView,
    status: statusFilter,
  });
  const total = rows[0]?.total_count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 40));
  const views = [
    ["ATTENTION", "Cần xử lý"],
    ["PROVIDER", "Chờ kho"],
    ["CUSTOMER", "Chờ khách"],
  ] as const;
  const secondaryViews = [
    ["", "Tất cả"],
    ["RESOLVED", "Đã giải quyết"],
    ["REJECTED", "Đã từ chối"],
    ["CANCELLED", "Đã hủy"],
  ] as const;

  return (
    <div className="space-y-4">
      <SupportModuleHeader active={requestKind === "WARRANTY" ? "warranty" : "cases"} />
      <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {views.map(([value, label]) => (
              <Link
                className={`rounded-md px-3 py-2 text-sm font-semibold ${!statusFilter && view === value ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                href={hrefWith(params, { view: value, status: "", page: "1" })}
                key={value}
              >
                {label}
              </Link>
            ))}
            <span className="mx-1 hidden h-6 w-px bg-slate-200 sm:block" />
            {secondaryViews.map(([value, label]) => (
              <Link
                className={`rounded-md border px-3 py-2 text-sm font-semibold ${status === value && (value !== "" || view === "ALL") ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
                href={hrefWith(params, {
                  view: "ALL",
                  status: value,
                  page: "1",
                })}
                key={value || "ALL"}
              >
                {label}
              </Link>
            ))}
          </div>
          <form className="relative w-full max-w-md" method="get">
            <input name="view" type="hidden" value={effectiveView} />
            {statusFilter ? (
              <input name="status" type="hidden" value={statusFilter} />
            ) : null}
            {provider ? (
              <input name="provider" type="hidden" value={provider} />
            ) : null}
            {resolution ? (
              <input name="resolution" type="hidden" value={resolution} />
            ) : null}
            {requestKind ? (
              <input name="request_kind" type="hidden" value={requestKind} />
            ) : null}
            {issueType ? (
              <input name="issue_type" type="hidden" value={issueType} />
            ) : null}
            {from ? <input name="from" type="hidden" value={from} /> : null}
            {to ? <input name="to" type="hidden" value={to} /> : null}
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              size={17}
            />
            <input
              className="h-11 w-full rounded-md border border-slate-200 pl-10 pr-3 text-sm outline-none focus:border-emerald-500"
              defaultValue={query}
              name="q"
              placeholder="Tìm mã BH, mã đơn, khách hàng, sản phẩm..."
            />
          </form>
        </div>
      </section>
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Yêu cầu</th>
                  <th className="px-4 py-3">Khách / Đơn</th>
                  <th className="px-4 py-3">Sản phẩm</th>
                  <th className="px-4 py-3">Bảo hành</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3">Cập nhật</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    className="border-b border-slate-100 last:border-0 hover:bg-slate-50"
                    key={row.id}
                  >
                    <td className="px-4 py-3">
                      <p className="font-mono text-xs text-slate-500">
                        {row.case_code}
                      </p>
                      <p className="mt-1 font-semibold text-slate-900">
                        {issueLabels[row.issue_type]}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">
                        {row.customer_name || "Khách vãng lai"}
                      </p>
                      <p className="mt-1 font-mono text-xs text-slate-500">
                        {row.order_code_snapshot}
                      </p>
                    </td>
                    <td className="max-w-72 px-4 py-3 font-medium text-slate-800">
                      {row.product_name}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={eligibilityTones[row.eligibility_status]}>
                        {eligibilityLabels[row.eligibility_status]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={statusTones[row.status]}>
                        {statusLabels[row.status]}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                      {formatSupportDate(row.updated_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        className="inline-flex rounded-md border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                        href={`/admin/support/${encodeURIComponent(row.case_code)}`}
                      >
                        Xem chi tiết
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-20 text-center text-slate-500">
            <LifeBuoy className="mx-auto text-slate-300" size={36} />
            <p className="mt-3 font-semibold">
              Chưa có yêu cầu phù hợp bộ lọc.
            </p>
          </div>
        )}
        <footer className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
          <span>
            Hiển thị {rows.length} / {total} yêu cầu
          </span>
          <div className="flex gap-2">
            <Link
              aria-disabled={page <= 1}
              className={`rounded-md border px-3 py-2 ${page <= 1 ? "pointer-events-none opacity-40" : "bg-white"}`}
              href={hrefWith(params, { page: String(page - 1) })}
            >
              Trước
            </Link>
            <span className="px-2 py-2">
              {page}/{totalPages}
            </span>
            <Link
              aria-disabled={page >= totalPages}
              className={`rounded-md border px-3 py-2 ${page >= totalPages ? "pointer-events-none opacity-40" : "bg-white"}`}
              href={hrefWith(params, { page: String(page + 1) })}
            >
              Sau
            </Link>
          </div>
        </footer>
      </section>
    </div>
  );
}
