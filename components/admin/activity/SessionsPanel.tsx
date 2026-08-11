import Link from "next/link";
import { ExternalLink, MonitorSmartphone, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState, Pagination, compactId, deviceTypeLabel, eventLabel, formatAdminDate, referrerLabel } from "@/components/admin/activity/TrackingShared";
import { maskContact } from "@/lib/utils";
import type { Paginated, SessionFilters } from "@/lib/tracking/admin-analytics";
import type { AdminActivityEventRow, AdminVisitorSessionRow } from "@/types/tracking";

function status(session: AdminVisitorSessionRow) {
  if (session.is_bot) return { label: "Bot", tone: "gray" as const };
  if (session.customer_id) return { label: "Đã đăng nhập", tone: "green" as const };
  return { label: "Khách vãng lai", tone: "blue" as const };
}

function sessionHref(params: URLSearchParams, id: string | null) {
  const next = new URLSearchParams(params);
  if (id) next.set("session", id); else next.delete("session");
  return `/admin/activity?${next.toString()}`;
}

function customerLabel(session: AdminVisitorSessionRow) {
  if (!session.customer_id) return `Khách vãng lai · ${compactId(session.visitor_id)}`;
  if (session.customer_name) return session.customer_name;
  return session.customer_email ? maskContact(session.customer_email) : "Khách hàng";
}

export function SessionsPanel({ data, detail, filters, params, timeline }: { data: Paginated<AdminVisitorSessionRow>; detail: AdminVisitorSessionRow | null; filters: SessionFilters; params: URLSearchParams; timeline: AdminActivityEventRow[] }) {
  return (
    <div className="space-y-4">
      <form className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3 shadow-soft md:grid-cols-2 xl:grid-cols-[1fr_0.8fr_1.4fr_auto]" method="get">
        <input name="tab" type="hidden" value="sessions" /><input name="period" type="hidden" value={filters.range.period} />
        {filters.range.period === "custom" ? <><input name="from" type="hidden" value={filters.range.fromInput} /><input name="to" type="hidden" value={filters.range.toInput} /></> : null}
        {filters.includeBots && filters.status !== "BOT" ? <input name="bots" type="hidden" value="include" /> : null}
        <select className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm" defaultValue={filters.status ?? ""} name="status"><option value="">Mọi trạng thái</option><option value="GUEST">Khách vãng lai</option><option value="AUTHENTICATED">Đã đăng nhập</option><option value="BOT">Bot</option></select>
        <select className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm" defaultValue={filters.device ?? ""} name="device"><option value="">Mọi thiết bị</option><option value="MOBILE">Điện thoại</option><option value="DESKTOP">Máy tính</option><option value="TABLET">Máy tính bảng</option><option value="UNKNOWN">Không xác định</option></select>
        <input className="h-10 rounded-md border border-slate-300 px-3 text-sm" defaultValue={filters.search ?? ""} name="q" placeholder="Khách truy cập, phiên, khách hàng..." />
        <button className="h-10 rounded-md bg-slate-900 px-5 text-sm font-semibold text-white" type="submit">Lọc</button>
      </form>
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
        <div className="overflow-x-auto"><table className="w-full min-w-[980px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Khách</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3">Thiết bị</th><th className="px-4 py-3">Landing page</th><th className="px-4 py-3">Bắt đầu</th><th className="px-4 py-3">Hoạt động cuối</th><th className="px-4 py-3">Sự kiện</th><th className="px-4 py-3">Đơn</th></tr></thead><tbody className="divide-y divide-slate-100">
          {data.rows.map((row) => { const state = status(row); return <tr className="hover:bg-slate-50" key={row.id}><td className="px-4 py-3"><Link className="font-semibold text-slate-900 hover:text-blue-700" href={sessionHref(params, row.id)}>{customerLabel(row)}</Link><Link className="mt-1 block font-mono text-[11px] text-slate-500 hover:text-blue-700" href={`/admin/activity/visitors/${row.visitor_id}`}>Khách truy cập {compactId(row.visitor_id)}</Link></td><td className="px-4 py-3"><Badge tone={state.tone}>{state.label}</Badge></td><td className="px-4 py-3"><span className="block font-medium text-slate-800">{deviceTypeLabel(row.device_type)}</span><span className="text-xs text-slate-500">{row.os} · {row.browser}</span></td><td className="max-w-[220px] truncate px-4 py-3 text-slate-600">{row.landing_path || "/"}</td><td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatAdminDate(row.started_at)}</td><td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatAdminDate(row.last_seen_at)}</td><td className="px-4 py-3 font-semibold">{row.event_count}</td><td className="px-4 py-3 font-semibold">{row.order_count}</td></tr>; })}
        </tbody></table></div>
        {!data.rows.length ? <EmptyState>Chưa có phiên truy cập phù hợp bộ lọc.</EmptyState> : null}
        <Pagination data={data} params={params} />
      </section>

      {detail ? (
        <section className="overflow-hidden rounded-lg border border-slate-300 bg-white shadow-soft" id="session-detail">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4"><div><p className="text-xs font-bold uppercase text-blue-700">Chi tiết phiên</p><h2 className="mt-1 text-xl font-bold text-slate-950">{customerLabel(detail)}</h2></div><Link aria-label="Đóng chi tiết" className="rounded-md border border-slate-300 p-2 text-slate-600" href={sessionHref(params, null)}><X size={17} /></Link></div>
          <div className="grid gap-5 p-5 xl:grid-cols-[0.75fr_1.25fr]">
            <div>
              <div className="flex items-center gap-3 rounded-md bg-slate-50 p-4"><span className="grid h-11 w-11 place-items-center rounded-md bg-blue-100 text-blue-700"><MonitorSmartphone size={21} /></span><div><strong className="block text-slate-950">{deviceTypeLabel(detail.device_type)}</strong><span className="text-sm text-slate-500">{detail.os} · {detail.browser}</span></div></div>
              <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
                <div><dt className="text-slate-500">Khách truy cập</dt><dd className="mt-1 font-mono text-xs"><Link className="text-blue-700 hover:underline" href={`/admin/activity/visitors/${detail.visitor_id}`}>{compactId(detail.visitor_id)}</Link></dd></div>
                <div><dt className="text-slate-500">Phiên</dt><dd className="mt-1 font-mono text-xs">{compactId(detail.id)}</dd></div>
                <div><dt className="text-slate-500">Bắt đầu</dt><dd className="mt-1 font-semibold">{formatAdminDate(detail.started_at)}</dd></div>
                <div><dt className="text-slate-500">Hoạt động cuối</dt><dd className="mt-1 font-semibold">{formatAdminDate(detail.last_seen_at)}</dd></div>
                <div><dt className="text-slate-500">Trang đầu tiên</dt><dd className="mt-1 break-all font-medium">{detail.landing_path || "/"}</dd></div>
                <div><dt className="text-slate-500">Nguồn truy cập</dt><dd className="mt-1 break-all font-medium">{referrerLabel(detail.referrer)}</dd></div>
              </dl>
            </div>
            <div>
              <h3 className="font-bold text-slate-950">Dòng hoạt động</h3>
              <div className="mt-3 space-y-0 border-l-2 border-slate-200 pl-5">
                {timeline.map((event) => <div className="relative pb-5" key={event.id}><span className="absolute -left-[27px] top-1.5 h-3 w-3 rounded-full border-2 border-white bg-blue-600 ring-1 ring-blue-200" /><time className="text-xs font-medium text-slate-500">{formatAdminDate(event.occurred_at)}</time><p className="mt-1 text-sm font-semibold text-slate-900">{eventLabel(event.event_type)}</p><p className="mt-1 text-sm text-slate-600">{event.product_name || event.path || ""}</p>{event.order_code ? <Link className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline" href={`/admin/orders/${event.order_code}`}>#{event.order_code} <ExternalLink size={13} /></Link> : null}</div>)}
                {!timeline.length ? <p className="pb-5 text-sm text-slate-500">Phiên này chưa có sự kiện.</p> : null}
              </div>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
