import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { EmptyState, Pagination, compactId, deviceTypeLabel, eventLabel, formatAdminDate } from "@/components/admin/activity/TrackingShared";
import type { ActivityFilters, Paginated } from "@/lib/tracking/admin-analytics";
import type { ActivityEventType, AdminActivityEventRow } from "@/types/tracking";
import { maskContact } from "@/lib/utils";

const eventTypes: ActivityEventType[] = ["PAGE_VIEW", "PRODUCT_VIEW", "BUY_CLICK", "CHECKOUT_VIEW", "CHECKOUT_STARTED", "ORDER_CREATED", "PAYMENT_VIEW", "PAYMENT_SUCCESS"];

export function ActivityPanel({ data, filters, params, products }: { data: Paginated<AdminActivityEventRow>; filters: ActivityFilters; params: URLSearchParams; products: Array<{ id: string; name: string }> }) {
  return (
    <div className="space-y-4">
      <form className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3 shadow-soft md:grid-cols-2 xl:grid-cols-[0.8fr_0.8fr_1.1fr_1fr_1fr_auto]" method="get">
        <input name="tab" type="hidden" value="events" /><input name="period" type="hidden" value={filters.range.period} />
        {filters.range.period === "custom" ? <><input name="from" type="hidden" value={filters.range.fromInput} /><input name="to" type="hidden" value={filters.range.toInput} /></> : null}
        {filters.includeBots ? <input name="bots" type="hidden" value="include" /> : null}
        <select className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm" defaultValue={filters.eventType ?? ""} name="event"><option value="">Mọi sự kiện</option>{eventTypes.map((event) => <option key={event} value={event}>{eventLabel(event)}</option>)}</select>
        <select className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm" defaultValue={filters.identity ?? ""} name="identity"><option value="">Mọi loại khách</option><option value="GUEST">Khách vãng lai</option><option value="AUTHENTICATED">Đã đăng nhập</option></select>
        <select className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm" defaultValue={filters.productId ?? ""} name="product"><option value="">Mọi sản phẩm</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select>
        <input className="h-10 rounded-md border border-slate-300 px-3 text-sm" defaultValue={filters.path ?? ""} name="path" placeholder="Đường dẫn trang..." />
        <input className="h-10 rounded-md border border-slate-300 px-3 font-mono text-sm" defaultValue={filters.idSearch ?? ""} name="id" placeholder="ID khách truy cập / phiên..." />
        <button className="h-10 rounded-md bg-slate-900 px-5 text-sm font-semibold text-white" type="submit">Lọc</button>
      </form>
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
        <div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Thời gian</th><th className="px-4 py-3">Khách</th><th className="px-4 py-3">Sự kiện</th><th className="px-4 py-3">Trang / Sản phẩm</th><th className="px-4 py-3">Thiết bị</th><th className="px-4 py-3">Phiên</th><th className="px-4 py-3">Liên quan</th></tr></thead><tbody className="divide-y divide-slate-100">
          {data.rows.map((row) => <tr className="hover:bg-slate-50" key={row.id}><td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatAdminDate(row.occurred_at)}</td><td className="px-4 py-3"><Link className="font-semibold text-slate-900 hover:text-blue-700" href={`/admin/activity/visitors/${row.visitor_id}`}>{row.customer_id ? (row.customer_label?.includes("@") ? maskContact(row.customer_label) : row.customer_label) || "Khách hàng" : `Khách vãng lai · ${compactId(row.visitor_id)}`}</Link>{row.is_bot ? <Badge className="ml-2" tone="gray">Bot</Badge> : null}</td><td className="px-4 py-3 font-semibold text-slate-900">{eventLabel(row.event_type)}</td><td className="max-w-xs px-4 py-3"><span className="block truncate font-medium text-slate-800">{row.product_name || row.path || "-"}</span>{row.product_name && row.path ? <span className="block truncate text-xs text-slate-500">{row.path}</span> : null}</td><td className="px-4 py-3"><span className="block">{deviceTypeLabel(row.device_type)}</span><span className="text-xs text-slate-500">{row.os} · {row.browser}</span></td><td className="px-4 py-3"><Link className="font-mono text-xs text-blue-700 hover:underline" href={`/admin/activity?tab=sessions&session=${row.session_id}`}>{compactId(row.session_id)}</Link></td><td className="px-4 py-3">{row.order_code ? <Link className="font-semibold text-blue-700 hover:underline" href={`/admin/orders/${row.order_code}`}>#{row.order_code}</Link> : "-"}</td></tr>)}
        </tbody></table></div>
        {!data.rows.length ? <EmptyState>Chưa có hoạt động phù hợp bộ lọc.</EmptyState> : null}
        <Pagination data={data} params={params} />
      </section>
    </div>
  );
}
