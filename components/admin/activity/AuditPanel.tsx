import Link from "next/link";
import { ArrowRight, FileJson2, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import {
  EmptyState, Pagination, actorTypeLabel, auditChangedFields, auditFieldLabel, compactId, entityTypeLabel,
  eventLabel, formatAdminDate, outcomeLabel,
} from "@/components/admin/activity/TrackingShared";
import type { AuditFilters, Paginated } from "@/lib/tracking/admin-analytics";
import type { AuditLogRow } from "@/types/tracking";
import { maskContact } from "@/lib/utils";

function outcomeTone(outcome: AuditLogRow["outcome"]): "green" | "blue" | "amber" | "red" | "gray" {
  if (outcome === "SUCCESS") return "green";
  if (outcome === "FAILURE" || outcome === "DENIED") return "red";
  if (outcome === "DUPLICATE" || outcome === "MISMATCH") return "amber";
  return "gray";
}

function actorLabel(row: AuditLogRow) {
  if (row.actor_type === "SYSTEM") return "Hệ thống";
  if (row.actor_type === "ANONYMOUS") return "Ẩn danh";
  if (row.actor_type === "CUSTOMER" && row.actor_label?.includes("@")) return maskContact(row.actor_label);
  return row.actor_label || actorTypeLabel(row.actor_type);
}

function detailHref(params: URLSearchParams, id: string | null) {
  const next = new URLSearchParams(params);
  if (id) next.set("audit", id); else next.delete("audit");
  return `/admin/activity?${next.toString()}`;
}

function ReadableChanges({ metadata }: { metadata: Record<string, unknown> }) {
  const before = metadata.before && typeof metadata.before === "object" ? metadata.before as Record<string, unknown> : null;
  const after = metadata.after && typeof metadata.after === "object" ? metadata.after as Record<string, unknown> : null;
  const changed = auditChangedFields(metadata);
  if (!before || !after || !changed.length) return null;
  return (
    <section className="mt-5">
      <h4 className="text-sm font-bold text-slate-900">Thay đổi</h4>
      <div className="mt-2 divide-y divide-slate-200 rounded-md border border-slate-200">
        {changed.map((field) => (
          <div className="grid gap-2 px-3 py-3 text-sm sm:grid-cols-[140px_1fr_auto_1fr]" key={field}>
            <strong className="text-slate-700">{auditFieldLabel(field)}</strong>
            <code className="break-all rounded bg-red-50 px-2 py-1 text-red-800">{String(before[field] ?? "-")}</code>
            <ArrowRight className="hidden self-center text-slate-400 sm:block" size={15} />
            <code className="break-all rounded bg-emerald-50 px-2 py-1 text-emerald-800">{String(after[field] ?? "-")}</code>
          </div>
        ))}
      </div>
    </section>
  );
}

export function AuditPanel({
  data, detail, eventTypes, filters, params,
}: {
  data: Paginated<AuditLogRow>;
  detail: AuditLogRow | null;
  eventTypes: string[];
  filters: AuditFilters;
  params: URLSearchParams;
}) {
  return (
    <div className="space-y-4">
      <form className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3 shadow-soft md:grid-cols-2 xl:grid-cols-[1fr_0.8fr_1.1fr_0.8fr_auto]" method="get">
        <input name="tab" type="hidden" value="audit" /><input name="period" type="hidden" value={filters.range.period} />
        {filters.range.period === "custom" ? <><input name="from" type="hidden" value={filters.range.fromInput} /><input name="to" type="hidden" value={filters.range.toInput} /></> : null}
        <input className="h-10 rounded-md border border-slate-300 px-3 text-sm" defaultValue={filters.search ?? ""} name="q" placeholder="Mã đơn, actor, hành động..." />
        <select className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm" defaultValue={filters.actorType ?? ""} name="actor"><option value="">Mọi người thực hiện</option><option value="ADMIN">Quản trị viên</option><option value="CUSTOMER">Khách hàng</option><option value="SYSTEM">Hệ thống</option><option value="ANONYMOUS">Ẩn danh</option></select>
        <select className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm" defaultValue={filters.eventType ?? ""} name="event"><option value="">Mọi hành động</option>{eventTypes.map((event) => <option key={event} value={event}>{eventLabel(event)}</option>)}</select>
        <select className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm" defaultValue={filters.outcome ?? ""} name="outcome"><option value="">Mọi kết quả</option>{["SUCCESS", "FAILURE", "DENIED", "DUPLICATE", "MISMATCH", "UNKNOWN"].map((item) => <option key={item} value={item}>{outcomeLabel(item)}</option>)}</select>
        <button className="h-10 rounded-md bg-slate-900 px-5 text-sm font-semibold text-white" type="submit">Lọc</button>
      </form>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Thời gian</th><th className="px-4 py-3">Người thực hiện</th><th className="px-4 py-3">Hành động</th><th className="px-4 py-3">Đối tượng</th><th className="px-4 py-3">Kết quả</th><th className="px-4 py-3">Liên quan</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.rows.map((row) => (
                <tr className="hover:bg-slate-50" key={row.id}>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatAdminDate(row.created_at)}</td>
                  <td className="px-4 py-3"><strong className="block text-slate-900">{actorLabel(row)}</strong><span className="text-xs text-slate-500">{actorTypeLabel(row.actor_type)}</span></td>
                  <td className="px-4 py-3 font-semibold text-slate-900"><Link className="hover:text-blue-700" href={detailHref(params, row.id)}>{eventLabel(row.event_type)}</Link></td>
                  <td className="px-4 py-3 text-slate-600">{entityTypeLabel(row.entity_type)}{row.entity_id ? <span className="ml-1 font-mono text-xs">{compactId(row.entity_id)}</span> : null}</td>
                  <td className="px-4 py-3"><Badge tone={outcomeTone(row.outcome)}>{outcomeLabel(row.outcome)}</Badge></td>
                  <td className="px-4 py-3">{row.order_code ? <Link className="font-semibold text-blue-700 hover:underline" href={`/admin/orders/${row.order_code}`}>#{row.order_code}</Link> : <Link className="text-slate-500 hover:text-blue-700" href={detailHref(params, row.id)}>Chi tiết</Link>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!data.rows.length ? <EmptyState>Chưa có nhật ký phù hợp bộ lọc.</EmptyState> : null}
        <Pagination data={data} params={params} />
      </section>

      {detail ? (
        <section className="rounded-lg border border-slate-300 bg-white p-5 shadow-soft" id="audit-detail">
          <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase text-blue-700">Chi tiết nhật ký</p><h2 className="mt-1 text-xl font-bold text-slate-950">{eventLabel(detail.event_type)}</h2></div><Link aria-label="Đóng chi tiết" className="rounded-md border border-slate-300 p-2 text-slate-600" href={detailHref(params, null)}><X size={17} /></Link></div>
          <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
            <div><dt className="text-slate-500">Thời gian</dt><dd className="mt-1 font-semibold">{formatAdminDate(detail.created_at)}</dd></div>
            <div><dt className="text-slate-500">Người thực hiện</dt><dd className="mt-1 font-semibold">{actorLabel(detail)} · {actorTypeLabel(detail.actor_type)}</dd></div>
            <div><dt className="text-slate-500">Kết quả</dt><dd className="mt-1"><Badge tone={outcomeTone(detail.outcome)}>{outcomeLabel(detail.outcome)}</Badge></dd></div>
            <div><dt className="text-slate-500">Đối tượng</dt><dd className="mt-1 font-mono text-xs">{entityTypeLabel(detail.entity_type)} · {compactId(detail.entity_id)}</dd></div>
            <div><dt className="text-slate-500">Yêu cầu</dt><dd className="mt-1 font-mono text-xs">{compactId(detail.request_id)}</dd></div>
            <div><dt className="text-slate-500">Phiên</dt><dd className="mt-1 font-mono text-xs">{compactId(detail.visitor_session_id || detail.auth_session_id)}</dd></div>
            <div><dt className="text-slate-500">Khách truy cập</dt><dd className="mt-1 font-mono text-xs">{compactId(detail.visitor_id)}</dd></div>
            <div><dt className="text-slate-500">Đơn hàng</dt><dd className="mt-1">{detail.order_code ? <Link className="font-semibold text-blue-700 hover:underline" href={`/admin/orders/${detail.order_code}`}>#{detail.order_code}</Link> : "-"}</dd></div>
          </dl>
          <ReadableChanges metadata={detail.metadata} />
          <details className="mt-5 rounded-md border border-slate-200 bg-slate-50 p-3"><summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700"><FileJson2 size={16} /> Xem JSON kỹ thuật đã ẩn dữ liệu nhạy cảm</summary><pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-all text-xs text-slate-700">{JSON.stringify(detail.metadata, null, 2)}</pre></details>
        </section>
      ) : null}
    </div>
  );
}
