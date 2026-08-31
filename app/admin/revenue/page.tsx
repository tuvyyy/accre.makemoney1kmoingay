import Link from "next/link";
import {
  Banknote,
  Boxes,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Eye,
  RefreshCw,
  Search,
  TrendingUp,
} from "lucide-react";
import {
  AnalyticsMetricCard,
  RevenueBarChart,
  RevenueDonut,
} from "@/components/admin/AdminAnalyticsWidgets";
import { Badge } from "@/components/ui/Badge";
import { adminRevenueHref, normalizeAdminRevenueQuery, type AdminRevenuePeriod } from "@/lib/admin-revenue-query";
import { getAdminRevenueReport } from "@/lib/db/admin-reporting";
import { getAdminProviders } from "@/lib/db/providers";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

const SOURCE_COLORS = ["#10b981", "#3b82f6", "#f59e0b", "#8b5cf6", "#ec4899", "#06b6d4"];
function periodLabel(period: AdminRevenuePeriod) {
  if (period === "7d") return "7 ngày qua";
  if (period === "30d") return "30 ngày qua";
  return "Toàn bộ dữ liệu";
}

export default async function AdminRevenuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireAdminPagePermission("finance.read");
  const query = normalizeAdminRevenueQuery(await searchParams);
  const [report, providers] = await Promise.all([getAdminRevenueReport(query), getAdminProviders()]);
  const { totals } = report;
  const period = query.period;
  const avgCost = totals.orderCount ? totals.providerCost / totals.orderCount : 0;
  const avgProfit = totals.orderCount ? totals.profit / totals.orderCount : 0;
  const avgRevenue = totals.orderCount ? totals.revenue / totals.orderCount : 0;
  const margin = totals.revenue > 0 ? (totals.profit / totals.revenue) * 100 : 0;
  const byProvider = report.byProvider.map((row, index) => ({
      color: SOURCE_COLORS[index % SOURCE_COLORS.length],
      orderCount: row.orderCount,
      providerCost: row.providerCost,
      providerName: row.providerName,
      profit: row.profit,
      revenue: row.revenue,
      avgCost: row.orderCount ? row.providerCost / row.orderCount : 0,
      avgProfit: row.orderCount ? row.profit / row.orderCount : 0,
      avgRevenue: row.orderCount ? row.revenue / row.orderCount : 0,
    }));
  const page = report.page;
  const totalPages = Math.max(1, Math.ceil(report.total / report.pageSize));

  return (
    <div className="space-y-4">
      <form className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-soft md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-[0.85fr_0.85fr_0.85fr_minmax(260px,1.4fr)_auto_auto]" method="get">
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold uppercase text-slate-400">Nguồn hàng</span>
          <select className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-ink outline-none focus:border-mint focus:ring-2 focus:ring-mint/20" defaultValue={query.providerId ?? "all"} name="provider"><option value="all">Tất cả nguồn hàng</option>{providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}</select>
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold uppercase text-slate-400">Thanh toán</span>
          <select className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-ink outline-none focus:border-mint focus:ring-2 focus:ring-mint/20" defaultValue={query.payment ?? "all"} name="payment"><option value="all">Tất cả hình thức</option>{report.paymentOptions.map((payment) => <option key={payment} value={payment}>{payment === "ADMIN_MANUAL" ? "Đơn thủ công" : payment}</option>)}</select>
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold uppercase text-slate-400">Khoảng thời gian</span>
          <span className="relative block"><CalendarDays className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} /><select className="h-10 w-full rounded-md border border-slate-200 bg-white pl-9 pr-3 text-sm text-ink outline-none focus:border-mint focus:ring-2 focus:ring-mint/20" defaultValue={period} name="period"><option value="7d">7 ngày qua</option><option value="30d">30 ngày qua</option><option value="all">Toàn bộ dữ liệu</option></select></span>
        </label>
        <label className="block xl:col-span-2 2xl:col-span-1">
          <span className="mb-1 block text-[11px] font-semibold uppercase text-slate-400">Tìm kiếm</span>
          <span className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} /><input className="h-10 w-full rounded-md border border-slate-200 bg-white pl-9 pr-3 text-sm text-ink outline-none focus:border-mint focus:ring-2 focus:ring-mint/20" defaultValue={query.query} name="q" placeholder="Mã đơn, khách hàng, sản phẩm..." /></span>
        </label>
        <button className="mt-auto inline-flex h-10 items-center justify-center gap-2 rounded-md bg-ink px-4 text-sm font-semibold text-white transition hover:bg-slate-700" type="submit"><Search size={15} />Lọc</button>
        <Link className="mt-auto inline-flex h-10 items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-4 text-sm font-semibold text-ink transition hover:bg-slate-50" href="/admin/revenue"><RefreshCw size={15} />Đặt lại</Link>
      </form>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AnalyticsMetricCard icon={CircleDollarSign} label="Tổng doanh thu" meta={periodLabel(period)} note={`${totals.orderCount} đơn đã giao`} tone="emerald" value={formatCurrency(totals.revenue)} />
        <AnalyticsMetricCard icon={Banknote} label="Tổng vốn kho" meta={`${totals.orderCount} đơn`} note={`Trung bình ${formatCurrency(avgCost)}/đơn`} tone="amber" value={formatCurrency(totals.providerCost)} />
        <AnalyticsMetricCard icon={TrendingUp} label="Lợi nhuận gộp" meta={`${margin.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`} note={`Trung bình ${formatCurrency(avgProfit)}/đơn`} tone="blue" value={formatCurrency(totals.profit)} />
        <AnalyticsMetricCard icon={CheckCircle2} label="Đơn đã tính" meta="Đã giao" note="Không tính đơn chờ, lỗi, hủy hoặc hoàn tiền" tone="violet" value={String(totals.orderCount)} />
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <article className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4"><div className="flex items-center gap-2"><Boxes className="text-emerald-600" size={18} /><h2 className="font-bold text-ink">Doanh thu theo nguồn hàng</h2></div><span className="text-xs font-semibold text-slate-500">{periodLabel(period)}</span></div>
          <RevenueBarChart rows={byProvider} />
        </article>
        <div className="grid gap-4">
          <article className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
            <div className="border-b border-slate-200 px-5 py-4"><h2 className="font-bold text-ink">Tỷ trọng doanh thu</h2></div>
            <RevenueDonut rows={byProvider} total={totals.revenue} />
          </article>
          <article className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
            <div className="border-b border-slate-200 px-5 py-4"><h2 className="font-bold text-ink">Lợi nhuận theo nguồn</h2></div>
            <div className="grid gap-px bg-slate-100 sm:grid-cols-2">{byProvider.slice(0, 4).map((row) => <div className="bg-white p-4" key={row.providerName}><p className="flex items-center gap-2 truncate text-sm font-semibold text-ink"><i className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: row.color }} />{row.providerName}</p><p className="mt-2 text-lg font-bold text-emerald-700">{formatCurrency(row.profit)}</p><p className="mt-1 text-xs text-slate-500">Vốn {formatCurrency(row.providerCost)}</p></div>)}{byProvider.length === 0 ? <p className="col-span-full bg-white px-5 py-8 text-center text-sm text-slate-500">Chưa có dữ liệu lợi nhuận.</p> : null}</div>
          </article>
        </div>
      </section>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4"><h2 className="font-bold text-ink">Tổng hợp nguồn hàng</h2><span className="text-xs text-slate-500">{byProvider.length} nguồn phát sinh doanh thu</span></div>
        <div className="table-scroll"><table className="w-full min-w-[980px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Nguồn hàng</th><th className="px-4 py-3">Đơn</th><th className="px-4 py-3">Doanh thu</th><th className="px-4 py-3">Vốn</th><th className="px-4 py-3">Lãi</th><th className="px-4 py-3">DT/đơn</th><th className="px-4 py-3">Vốn/đơn</th><th className="px-4 py-3">Lãi/đơn</th></tr></thead><tbody>{byProvider.map((row) => <tr className="border-t border-slate-100 transition hover:bg-slate-50/80" key={row.providerName}><td className="px-4 py-3"><span className="flex items-center gap-2 font-semibold text-ink"><i className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: row.color }} />{row.providerName}</span></td><td className="px-4 py-3 text-slate-600">{row.orderCount}</td><td className="px-4 py-3 font-semibold text-emerald-700">{formatCurrency(row.revenue)}</td><td className="px-4 py-3 text-amber-700">{formatCurrency(row.providerCost)}</td><td className="px-4 py-3 font-semibold text-blue-700">{formatCurrency(row.profit)}</td><td className="px-4 py-3 text-slate-600">{formatCurrency(row.avgRevenue)}</td><td className="px-4 py-3 text-slate-600">{formatCurrency(row.avgCost)}</td><td className="px-4 py-3 text-slate-600">{formatCurrency(row.avgProfit)}</td></tr>)}</tbody><tfoot className="border-t border-slate-200 bg-slate-50 font-semibold text-ink"><tr><td className="px-4 py-3">Tổng cộng</td><td className="px-4 py-3">{totals.orderCount}</td><td className="px-4 py-3 text-emerald-700">{formatCurrency(totals.revenue)}</td><td className="px-4 py-3 text-amber-700">{formatCurrency(totals.providerCost)}</td><td className="px-4 py-3 text-blue-700">{formatCurrency(totals.profit)}</td><td className="px-4 py-3">{formatCurrency(avgRevenue)}</td><td className="px-4 py-3">{formatCurrency(avgCost)}</td><td className="px-4 py-3">{formatCurrency(avgProfit)}</td></tr></tfoot></table></div>
        {byProvider.length === 0 ? <p className="px-4 py-10 text-center text-sm text-slate-500">Chưa có dữ liệu doanh thu phù hợp bộ lọc.</p> : null}
      </section>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4"><div><h2 className="font-bold text-ink">Chi tiết đơn tính doanh thu</h2><p className="mt-1 text-xs text-slate-500">Chỉ hiển thị dữ liệu vận hành an toàn, không hiển thị thông tin giao hàng nhạy cảm.</p></div><span className="text-xs font-semibold text-slate-500">Trang {page}/{totalPages}</span></div>
        <div className="table-scroll"><table className="w-full min-w-[1040px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Mã đơn</th><th className="px-4 py-3">Nguồn</th><th className="px-4 py-3">Sản phẩm</th><th className="px-4 py-3">Giá bán</th><th className="px-4 py-3">Vốn</th><th className="px-4 py-3">Lãi</th><th className="px-4 py-3">Thanh toán</th><th className="px-4 py-3">Thời gian</th><th className="px-4 py-3 text-right">Thao tác</th></tr></thead><tbody>{report.items.map((order) => <tr className="border-t border-slate-100 transition hover:bg-slate-50/80" key={order.id}><td className="px-4 py-3 font-semibold text-ink">{order.order_code}</td><td className="px-4 py-3"><Badge tone="blue">{providers.find((provider) => provider.id === order.provider_id)?.name ?? "Không rõ nguồn"}</Badge></td><td className="max-w-72 truncate px-4 py-3 text-slate-600" title={order.product_name}>{order.product_name}</td><td className="px-4 py-3 font-semibold text-emerald-700">{formatCurrency(order.sell_price)}</td><td className="px-4 py-3 text-amber-700">{formatCurrency(order.cost_price)}</td><td className="px-4 py-3 font-semibold text-blue-700">{formatCurrency(order.profit)}</td><td className="px-4 py-3 text-slate-600">{order.payment_provider ?? "Đơn thủ công"}</td><td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">{formatDateTime(order.created_at)}</td><td className="px-4 py-3 text-right"><Link aria-label={`Xem đơn ${order.order_code}`} className="inline-grid h-8 w-8 place-items-center rounded-md border border-slate-200 text-slate-600 transition hover:bg-slate-50 hover:text-ink" href={`/admin/orders/${order.order_code}`} title="Xem chi tiết"><Eye size={15} /></Link></td></tr>)}</tbody></table></div>
        {report.items.length === 0 ? <p className="px-4 py-12 text-center text-sm text-slate-500">Không có đơn phù hợp bộ lọc.</p> : null}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500"><span>Hiển thị {report.total === 0 ? 0 : (page - 1) * report.pageSize + 1}-{Math.min(page * report.pageSize, report.total)} / {report.total} đơn</span><div className="flex items-center gap-2"><Link aria-disabled={page <= 1} className={`grid h-9 w-9 place-items-center rounded-md border border-slate-200 bg-white ${page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-slate-100"}`} href={adminRevenueHref(query, Math.max(1, page - 1))}><ChevronLeft size={16} /></Link><span className="grid h-9 min-w-9 place-items-center rounded-md border border-amber-500 bg-amber-50 px-2 font-semibold text-amber-700">{page}</span><span className="text-xs">/ {totalPages}</span><Link aria-disabled={page >= totalPages} className={`grid h-9 w-9 place-items-center rounded-md border border-slate-200 bg-white ${page >= totalPages ? "pointer-events-none opacity-40" : "hover:bg-slate-100"}`} href={adminRevenueHref(query, Math.min(totalPages, page + 1))}><ChevronRight size={16} /></Link></div></footer>
      </section>
    </div>
  );
}
