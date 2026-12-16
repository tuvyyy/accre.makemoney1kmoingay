import Link from "next/link";
import { ArrowUpRight, ArrowRight, CircleCheck, Clock3, CreditCard, ListChecks, RefreshCw } from "lucide-react";
import { ReportCharts, ReportMetrics } from "@/components/admin/AdminAnalyticsWidgets";
import s from "@/components/admin/reports.module.css";
import { Badge } from "@/components/ui/Badge";
import type { AdminRevenuePeriod } from "@/lib/admin-revenue-query";
import { getAdminDashboardReport } from "@/lib/db/admin-reporting";
import { formatCurrency, formatDateTime, getOrderStatusLabel, getOrderStatusTone } from "@/lib/utils";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";
import { hasAdminPermission } from "@/lib/auth/rbac";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const session = await requireAdminPagePermission("dashboard.read");
  const params = await searchParams;
  const period: AdminRevenuePeriod = params.period === "30d" || params.period === "all" ? params.period : "7d";
  const report = await getAdminDashboardReport(period);
  const { totals, paidOrders } = report;
  const rate = paidOrders ? Math.round(totals.orderCount * 100 / paidOrders) : 0;
  const canView = (permission: Parameters<typeof hasAdminPermission>[1]) => hasAdminPermission(session.role, permission);
  return <div className={s.report}>
    <div className={s.heading}>
      <h2>Tổng quan kinh doanh</h2>
      <div className={s.tools}>
        <div className={s.switch} aria-label="Kỳ báo cáo">
          {([["7d","7 ngày"], ["30d","30 ngày"], ["all","Tất cả"]] as const).map(([key,label]) =>
            <Link key={key} href={`/admin?period=${key}`} aria-current={period === key ? "page" : undefined} scroll={false}>{label}</Link>)}
        </div>
        <form method="get"><input type="hidden" name="period" value={period}/>
          <button className={s.action} type="submit" aria-label="Làm mới" title="Làm mới"><RefreshCw size={16}/></button>
        </form>
      </div>
    </div>
    <ReportMetrics totals={totals} series={report.series} days={report.periodDays} paidOrders={paidOrders}/>
    <ReportCharts series={report.series} providers={report.byProvider} total={totals.revenue} period={period}/>
    <section className={s.charts}>
      <article className={s.panel}>
        <header><h2>Đơn hàng gần đây</h2>
          {canView("orders.read") && <Link href="/admin/orders?work=ALL">Xem tất cả <ArrowUpRight size={15}/></Link>}
        </header>
        {report.recentOrders.length ? <div className={s.recent}>
          <table>
            <thead><tr><th>Mã đơn</th><th>Sản phẩm</th><th>Giá trị</th><th>Trạng thái</th></tr></thead>
            <tbody>{report.recentOrders.map(order => <tr key={order.id}>
              <td>{canView("orders.read") ? <Link href={`/admin/orders/${order.order_code}`}>{order.order_code}</Link> : order.order_code}
                <small>{formatDateTime(order.created_at)}</small></td>
              <td title={order.product_name}>{order.product_name}</td>
              <td>{formatCurrency(order.sell_price)}</td>
              <td><Badge tone={getOrderStatusTone(order.status)}>{getOrderStatusLabel(order.status)}</Badge></td>
            </tr>)}</tbody>
          </table>
        </div> : <div className={s.empty}><ListChecks/>Chưa có đơn trong kỳ này.</div>}
      </article>
      <div className={s.stack}>
        <article className={s.panel}>
          <header><h2>Xử lý đơn hàng</h2></header>
          <div className={s.tasks}>
            {canView("orders.read") && <Link href="/admin/orders"><Clock3 size={17}/>Cần theo dõi<b>{report.attentionOrders}</b><ArrowRight size={15}/></Link>}
            {canView("fulfillment.read") && <Link href="/admin/fulfillment-jobs"><ListChecks size={17}/>Đang chờ giao<b>{report.waitingDelivery}</b><ArrowRight size={15}/></Link>}
            <p><CircleCheck size={17}/>Tỷ lệ giao hàng<b>{paidOrders ? rate + "%" : "—"}</b></p>
          </div>
        </article>
        <article className={s.panel}>
          <header><h2>Thanh toán payOS</h2>{canView("finance.read") && <Link href="/admin/payments"><CreditCard size={16}/> Chi tiết</Link>}</header>
          <div className={s.pay}><strong>{formatCurrency(report.payosRevenue)}</strong><span>{report.payosOrders} đơn đã giao</span></div>
        </article>
      </div>
    </section>
    <article className={s.panel}>
      <header><h2>Hiệu quả từng nguồn hàng</h2>{canView("finance.read") && <Link href={`/admin/revenue?period=${period}`}>Đối soát <ArrowUpRight size={15}/></Link>}</header>
      <div className={s.breakdown}>{report.byProvider.map((row,i) => <div key={row.providerId ?? i}>
        <b>{row.providerName}</b><strong>{formatCurrency(row.revenue)}</strong>
        <span>{row.orderCount} đơn · Lãi {formatCurrency(row.profit)}</span>
      </div>)}{!report.byProvider.length && <p>Chưa có nguồn hàng phát sinh doanh thu.</p>}</div>
      {canView("providers.read") && <Link className={s.manage} href="/admin/providers">Quản lý nguồn hàng <ArrowRight size={15}/></Link>}
    </article>
  </div>;
}
