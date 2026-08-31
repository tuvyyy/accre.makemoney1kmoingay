import Link from "next/link";
import { ArrowLeft, ExternalLink, MonitorSmartphone, UserRoundSearch } from "lucide-react";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { compactId, deviceTypeLabel, eventLabel, formatAdminDate, orderStatusLabel } from "@/components/admin/activity/TrackingShared";
import { CopyButton } from "@/components/shop/CopyButton";
import { getVisitorDetail } from "@/lib/tracking/admin-analytics";
import { hasTrackingSchema } from "@/lib/tracking/schema";
import { formatCurrency, maskContact } from "@/lib/utils";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

export default async function AdminVisitorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPagePermission("audit.read");
  const { id } = await params;
  if (!await hasTrackingSchema()) notFound();
  const data = await getVisitorDetail(id);
  if (!data) notFound();

  return (
    <div className="space-y-4">
      <header className="border-b border-slate-200 pb-4">
        <Link className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-950" href="/admin/activity?tab=sessions"><ArrowLeft size={16} /> Quay lại phiên truy cập</Link>
        <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <div><p className="flex items-center gap-2 text-xs font-bold uppercase text-emerald-700"><UserRoundSearch size={15} /> Khách truy cập</p><h1 className="mt-1 text-3xl font-bold text-slate-950">Khách truy cập {compactId(data.visitor.id)}</h1><p className="mt-1 text-sm text-slate-500">Định danh này đại diện cho một hồ sơ trình duyệt tương đối, không khẳng định là một người duy nhất.</p></div>
          <CopyButton label="Sao chép ID" value={data.visitor.id} />
        </div>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        {[
          ["Lần đầu", formatAdminDate(data.visitor.first_seen_at)],
          ["Lần cuối", formatAdminDate(data.visitor.last_seen_at)],
          ["Phiên", data.visitor.sessions],
          ["Lượt xem trang", data.visitor.pageViews],
          ["Xem sản phẩm", data.visitor.productViews],
          ["Đơn / Đã thanh toán", `${data.visitor.orders} / ${data.visitor.paidOrders}`],
        ].map(([label, value]) => <article className="rounded-lg border border-slate-200 bg-white p-4 shadow-soft" key={label}><p className="text-xs font-semibold text-slate-500">{label}</p><p className="mt-2 text-xl font-bold text-slate-950">{value}</p></article>)}
      </section>

      {data.identities.length ? <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-soft"><h2 className="font-bold text-slate-950">Tài khoản khách hàng đã xuất hiện</h2><div className="mt-3 flex flex-wrap gap-2">{data.identities.map((identity) => <Badge key={identity.customer_id} tone="green">{identity.name || (identity.email ? maskContact(identity.email) : compactId(identity.customer_id))}</Badge>)}</div><p className="mt-3 text-xs text-slate-500">Chỉ hiển thị liên kết được ghi nhận khi đăng nhập, không suy đoán từ IP hay thiết bị.</p></section> : null}

      <section className="grid gap-4 xl:grid-cols-[0.9fr_1.1fr]">
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft"><h2 className="border-b border-slate-200 px-5 py-4 font-bold text-slate-950">Các phiên truy cập</h2><div className="divide-y divide-slate-100">{data.sessions.map((session) => <Link className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50" href={`/admin/activity?tab=sessions&session=${session.id}`} key={session.id}><div className="flex min-w-0 items-center gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-blue-50 text-blue-700"><MonitorSmartphone size={18} /></span><div className="min-w-0"><strong className="block truncate text-sm text-slate-900">{deviceTypeLabel(session.device_type)} · {session.os} · {session.browser}</strong><span className="text-xs text-slate-500">{formatAdminDate(session.started_at)} → {formatAdminDate(session.last_seen_at)}</span></div></div><span className="text-xs font-semibold text-slate-600">{session.event_count} sự kiện · {session.order_count} đơn</span></Link>)}{!data.sessions.length ? <p className="px-5 py-10 text-center text-sm text-slate-500">Chưa ghi nhận phiên truy cập.</p> : null}</div></div>
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft"><h2 className="border-b border-slate-200 px-5 py-4 font-bold text-slate-950">Đơn liên quan</h2><div className="divide-y divide-slate-100">{data.orders.map((order) => <Link className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50" href={`/admin/orders/${order.order_code}`} key={order.id}><div className="min-w-0"><strong className="block text-sm text-blue-700">#{order.order_code}</strong><span className="block truncate text-xs text-slate-500">{order.product_name}</span></div><div className="text-right"><strong className="block text-sm text-slate-900">{formatCurrency(order.sell_price)}</strong><span className="inline-flex items-center gap-1 text-xs text-slate-500">{orderStatusLabel(order.status)} <ExternalLink size={11} /></span></div></Link>)}{!data.orders.length ? <p className="px-5 py-10 text-center text-sm text-slate-500">Chưa có đơn hàng liên quan.</p> : null}</div></div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-soft"><h2 className="font-bold text-slate-950">Hoạt động gần nhất qua các phiên</h2><div className="mt-4 border-l-2 border-slate-200 pl-5">{data.timeline.map((event) => <div className="relative pb-5" key={event.id}><span className="absolute -left-[27px] top-1.5 h-3 w-3 rounded-full border-2 border-white bg-blue-600 ring-1 ring-blue-200" /><div className="flex flex-wrap items-center gap-2"><time className="text-xs text-slate-500">{formatAdminDate(event.occurred_at)}</time><Link className="font-mono text-[11px] text-blue-700 hover:underline" href={`/admin/activity?tab=sessions&session=${event.session_id}`}>Phiên {compactId(event.session_id)}</Link></div><p className="mt-1 text-sm font-semibold text-slate-900">{eventLabel(event.event_type)}</p><p className="text-sm text-slate-600">{event.product_name || event.path || ""}</p>{event.order_code ? <Link className="text-sm font-semibold text-blue-700 hover:underline" href={`/admin/orders/${event.order_code}`}>#{event.order_code}</Link> : null}</div>)}{!data.timeline.length ? <p className="pb-5 text-sm text-slate-500">Chưa có hoạt động được ghi nhận.</p> : null}</div></section>
    </div>
  );
}
