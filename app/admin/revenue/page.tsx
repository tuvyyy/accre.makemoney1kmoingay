import Link from "next/link";
import { ChevronLeft, ChevronRight, Eye, RefreshCw, Search } from "lucide-react";
import { ReportCharts, ReportMetrics } from "@/components/admin/AdminAnalyticsWidgets";
import s from "@/components/admin/reports.module.css";
import { Badge } from "@/components/ui/Badge";
import { adminRevenueHref, normalizeAdminRevenueQuery } from "@/lib/admin-revenue-query";
import { getAdminRevenueReport } from "@/lib/db/admin-reporting";
import { getAdminProviders } from "@/lib/db/providers";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

const SOURCE_COLORS = ["var(--jade)", "var(--iris)", "var(--gold)", "var(--sky)", "#ed8b8b", "#6cbec8"];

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
    <div className={s.report}>
      <div className={s.heading}>
        <h2>Báo cáo doanh thu</h2>
        <p>Tính theo ngày tạo đơn · Chỉ gồm đơn đã giao, chưa hoàn tiền</p>
      </div>
      <form key={adminRevenueHref(query, 1)} className={s.filters} method="get">
        <label>Nguồn hàng
          <select defaultValue={query.providerId ?? "all"} name="provider">
            <option value="all">Tất cả nguồn hàng</option>
            {providers.map(provider => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
          </select>
        </label>
        <label>Thanh toán
          <select defaultValue={query.payment ?? "all"} name="payment">
            <option value="all">Tất cả hình thức</option>
            {report.paymentOptions.map(payment => <option key={payment} value={payment}>{payment === "ADMIN_MANUAL" ? "Đơn thủ công" : payment}</option>)}
          </select>
        </label>
        <label>Thời gian
          <select defaultValue={period} name="period">
            <option value="7d">7 ngày qua</option>
            <option value="30d">30 ngày qua</option>
            <option value="all">Toàn bộ dữ liệu</option>
          </select>
        </label>
        <label>Tìm kiếm
          <input defaultValue={query.query} name="q" placeholder="Mã đơn, khách hàng, sản phẩm…" />
        </label>
        <div className={s.tools}>
          <button className={s.primary} type="submit"><Search size={15}/>Lọc</button>
          <Link className={s.action} href="/admin/revenue"><RefreshCw size={14}/>Đặt lại</Link>
        </div>
      </form>
      <ReportMetrics totals={totals} series={report.series} days={report.periodDays}/>
      <ReportCharts series={report.series} providers={report.byProvider} total={totals.revenue} period={period}/>

      <section className={s.tablePanel}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4"><h2 className="font-bold text-ink">Tổng hợp nguồn hàng</h2><span className="text-xs text-slate-500">{byProvider.length} nguồn phát sinh doanh thu</span></div>
        <div className={`table-scroll ${s.ledger}`}><table className="w-full min-w-[980px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Nguồn hàng</th>
              <th className="px-4 py-3">Đơn</th>
              <th className="px-4 py-3">Doanh thu</th>
              <th className="px-4 py-3">Vốn</th>
              <th className="px-4 py-3">Lãi</th>
              <th className="px-4 py-3">DT/đơn</th>
              <th className="px-4 py-3">Vốn/đơn</th>
              <th className="px-4 py-3">Lãi/đơn</th>
            </tr></thead>
          <tbody>{byProvider.map((row) => <tr className="border-t border-slate-100 transition hover:bg-slate-50/80" key={row.providerName}>
              <td data-label="Nguồn hàng" className="px-4 py-3"><span className="flex items-center gap-2 font-semibold text-ink"><i className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: row.color }} />{row.providerName}</span></td>
              <td data-label="Đơn" className="px-4 py-3 text-slate-600">{row.orderCount}</td>
              <td data-label="Doanh thu" className="px-4 py-3 font-semibold text-emerald-700">{formatCurrency(row.revenue)}</td>
              <td data-label="Vốn" className="px-4 py-3 text-slate-600">{formatCurrency(row.providerCost)}</td>
              <td data-label="Lãi" className="px-4 py-3 font-semibold text-violet-700">{formatCurrency(row.profit)}</td>
              <td data-label="DT/đơn" className="px-4 py-3 text-slate-600">{formatCurrency(row.avgRevenue)}</td>
              <td data-label="Vốn/đơn" className="px-4 py-3 text-slate-600">{formatCurrency(row.avgCost)}</td>
              <td data-label="Lãi/đơn" className="px-4 py-3 text-slate-600">{formatCurrency(row.avgProfit)}</td>
            </tr>)}</tbody>
          <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold text-ink">
            <tr>
              <td data-label="Nguồn hàng" className="px-4 py-3">Tổng cộng</td>
              <td data-label="Đơn" className="px-4 py-3">{totals.orderCount}</td>
              <td data-label="Doanh thu" className="px-4 py-3 text-emerald-700">{formatCurrency(totals.revenue)}</td>
              <td data-label="Vốn" className="px-4 py-3 text-slate-600">{formatCurrency(totals.providerCost)}</td>
              <td data-label="Lãi" className="px-4 py-3 text-violet-700">{formatCurrency(totals.profit)}</td>
              <td data-label="DT/đơn" className="px-4 py-3">{formatCurrency(avgRevenue)}</td>
              <td data-label="Vốn/đơn" className="px-4 py-3">{formatCurrency(avgCost)}</td>
              <td data-label="Lãi/đơn" className="px-4 py-3">{formatCurrency(avgProfit)}</td>
            </tr></tfoot>
        </table></div>
        {byProvider.length === 0 ? <p className="px-4 py-10 text-center text-sm text-slate-500">Chưa có dữ liệu doanh thu phù hợp bộ lọc.</p> : null}
      </section>

      <section className={s.tablePanel}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4"><div><h2 className="font-bold text-ink">Chi tiết đơn tính doanh thu</h2><p className="mt-1 text-xs text-slate-500">Giá bán, giá vốn và lợi nhuận gộp của từng đơn.</p></div><span className="text-xs font-semibold text-slate-500">Trang {page}/{totalPages}</span></div>
        <div className={`table-scroll ${s.ledger}`}><table className="w-full min-w-[1040px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Mã đơn</th>
              <th className="px-4 py-3">Nguồn</th>
              <th className="px-4 py-3">Sản phẩm</th>
              <th className="px-4 py-3">Giá bán</th>
              <th className="px-4 py-3">Vốn</th>
              <th className="px-4 py-3">Lãi</th>
              <th className="px-4 py-3">Thanh toán</th>
              <th className="px-4 py-3">Thời gian</th>
              <th className="px-4 py-3 text-right">Thao tác</th>
            </tr></thead>
          <tbody>{report.items.map((order) => <tr className="border-t border-slate-100 transition hover:bg-slate-50/80" key={order.id}>
              <td data-label="Mã đơn" className="px-4 py-3 font-semibold text-ink">{order.order_code}</td>
              <td data-label="Nguồn" className="px-4 py-3"><Badge tone="blue">{providers.find((provider) => provider.id === order.provider_id)?.name ?? "Không rõ nguồn"}</Badge></td>
              <td data-label="Sản phẩm" className="max-w-72 truncate px-4 py-3 text-slate-600" title={order.product_name}>{order.product_name}</td>
              <td data-label="Giá bán" className="px-4 py-3 font-semibold text-emerald-700">{formatCurrency(order.sell_price)}</td>
              <td data-label="Vốn" className="px-4 py-3 text-slate-600">{formatCurrency(order.cost_price)}</td>
              <td data-label="Lãi" className="px-4 py-3 font-semibold text-violet-700">{formatCurrency(order.profit)}</td>
              <td data-label="Thanh toán" className="px-4 py-3 text-slate-600">{order.payment_provider ?? "Đơn thủ công"}</td>
              <td data-label="Thời gian" className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">{formatDateTime(order.created_at)}</td>
              <td data-label="Thao tác" className="px-4 py-3 text-right"><Link aria-label={`Xem đơn ${order.order_code}`} className="inline-grid h-8 w-8 place-items-center rounded-md border border-slate-200 text-slate-600 transition hover:bg-slate-50 hover:text-ink" href={`/admin/orders/${order.order_code}`} title="Xem chi tiết"><Eye size={15} /></Link></td>
            </tr>)}</tbody>
        </table></div>
        {report.items.length === 0 ? <p className="px-4 py-12 text-center text-sm text-slate-500">Không có đơn phù hợp bộ lọc.</p> : null}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500"><span>Hiển thị {report.total === 0 ? 0 : (page - 1) * report.pageSize + 1}-{Math.min(page * report.pageSize, report.total)} / {report.total} đơn</span><div className="flex items-center gap-2"><Link aria-label="Trang trước" aria-disabled={page <= 1} className={`grid h-9 w-9 place-items-center rounded-md border border-slate-200 bg-white ${page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-slate-100"}`} href={adminRevenueHref(query, Math.max(1, page - 1))}><ChevronLeft size={16} /></Link><span className="grid h-9 min-w-9 place-items-center rounded-md border border-amber-500 bg-amber-50 px-2 font-semibold text-amber-700">{page}</span><span className="text-xs">/ {totalPages}</span><Link aria-label="Trang sau" aria-disabled={page >= totalPages} className={`grid h-9 w-9 place-items-center rounded-md border border-slate-200 bg-white ${page >= totalPages ? "pointer-events-none opacity-40" : "hover:bg-slate-100"}`} href={adminRevenueHref(query, Math.min(totalPages, page + 1))}><ChevronRight size={16} /></Link></div></footer>
      </section>
    </div>
  );
}
