import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Banknote,
  Boxes,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  CreditCard,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import {
  AnalyticsMetricCard,
  RevenueBarChart,
  RevenueDonut,
  type RevenueSourceRow,
} from "@/components/admin/AdminAnalyticsWidgets";
import { Badge } from "@/components/ui/Badge";
import { getAdminOrders } from "@/lib/db/orders";
import { getAdminProviders } from "@/lib/db/providers";
import { countsTowardRevenue } from "@/lib/revenue";
import { formatCurrency, formatDateTime, getOrderStatusLabel, getOrderStatusTone } from "@/lib/utils";
import type { Order, Provider } from "@/types";

export const dynamic = "force-dynamic";

const SOURCE_COLORS = ["#10b981", "#3b82f6", "#f59e0b", "#8b5cf6", "#ec4899", "#06b6d4"];
const ATTENTION_STATUSES = new Set(["DA_THANH_TOAN", "DANG_XU_LY", "DANG_GOI_API", "LOI_API", "CHO_XU_LY_THU_CONG"]);

type Period = "7d" | "30d" | "all";

function providerLabel(order: Order, providers: Provider[]) {
  return providers.find((provider) => provider.id === order.provider_id)?.name ?? "Không rõ nguồn";
}

function sumOrders(orders: Order[]) {
  const revenue = orders.reduce((total, order) => total + order.sell_price, 0);
  const providerCost = orders.reduce((total, order) => total + order.cost_price, 0);
  return { providerCost, profit: revenue - providerCost, revenue };
}

function withinPeriod(order: Order, period: Period) {
  if (period === "all") return true;
  const start = new Date();
  start.setDate(start.getDate() - (period === "7d" ? 7 : 30));
  return new Date(order.created_at) >= start;
}

function periodLabel(period: Period) {
  if (period === "7d") return "7 ngày qua";
  if (period === "30d") return "30 ngày qua";
  return "Toàn bộ dữ liệu";
}

function periodDays(period: Period, orders: Order[]) {
  if (period === "7d") return 7;
  if (period === "30d") return 30;
  if (orders.length === 0) return 1;
  const earliest = Math.min(...orders.map((order) => Date.parse(order.created_at)));
  return Math.max(1, Math.ceil((Date.now() - earliest) / 86_400_000));
}

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const params = await searchParams;
  const period: Period = params.period === "30d" || params.period === "all" ? params.period : "7d";
  const [orders, providers] = await Promise.all([getAdminOrders(), getAdminProviders()]);
  const periodOrders = orders.filter((order) => withinPeriod(order, period));
  const deliveredOrders = periodOrders.filter(countsTowardRevenue);
  const attentionOrders = orders.filter((order) => ATTENTION_STATUSES.has(order.status));
  const paidOrders = periodOrders.filter((order) => order.payment_status === "PAID" || Boolean(order.paid_at));
  const waitingDelivery = paidOrders.filter((order) => order.status !== "DA_GIAO_HANG" && order.status !== "DA_HUY" && order.status !== "DA_HOAN_TIEN");
  const totals = sumOrders(deliveredOrders);
  const margin = totals.revenue > 0 ? (totals.profit / totals.revenue) * 100 : 0;
  const deliveryRate = paidOrders.length > 0 ? Math.round((deliveredOrders.length / paidOrders.length) * 100) : 0;
  const averageDailyRevenue = totals.revenue / periodDays(period, periodOrders);

  const byProvider: RevenueSourceRow[] = Array.from(
    deliveredOrders.reduce((map, order) => {
      const key = providerLabel(order, providers);
      const current = map.get(key) ?? [];
      current.push(order);
      map.set(key, current);
      return map;
    }, new Map<string, Order[]>()),
  )
    .map(([providerName, providerOrders], index) => ({
      color: SOURCE_COLORS[index % SOURCE_COLORS.length],
      orderCount: providerOrders.length,
      providerName,
      ...sumOrders(providerOrders),
    }))
    .sort((a, b) => b.revenue - a.revenue);

  const recentOrders = [...periodOrders]
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 6);
  const payosOrders = deliveredOrders.filter((order) => order.payment_provider?.toUpperCase() === "PAYOS");
  const payosRevenue = payosOrders.reduce((total, order) => total + order.sell_price, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-end gap-3">
        <form className="flex flex-wrap items-center gap-2" method="get">
          <label className="relative block">
            <CalendarDays className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <select className="h-10 rounded-md border border-slate-200 bg-white pl-9 pr-8 text-sm font-semibold text-ink outline-none focus:border-mint focus:ring-2 focus:ring-mint/20" defaultValue={period} name="period">
              <option value="7d">7 ngày qua</option>
              <option value="30d">30 ngày qua</option>
              <option value="all">Toàn bộ dữ liệu</option>
            </select>
          </label>
          <button className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-sm font-semibold text-ink transition hover:bg-slate-50" type="submit">
            <RefreshCw size={15} /> Làm mới
          </button>
        </form>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AnalyticsMetricCard icon={CircleDollarSign} label="Doanh thu" meta={`${deliveredOrders.length} đơn`} note={`Trung bình/ngày ${formatCurrency(averageDailyRevenue)}`} tone="emerald" value={formatCurrency(totals.revenue)} />
        <AnalyticsMetricCard icon={Banknote} label="Vốn kho" meta={periodLabel(period)} note={`Trung bình/đơn ${formatCurrency(deliveredOrders.length ? totals.providerCost / deliveredOrders.length : 0)}`} tone="amber" value={formatCurrency(totals.providerCost)} />
        <AnalyticsMetricCard icon={TrendingUp} label="Lợi nhuận gộp" meta={`${margin.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`} note={`Doanh thu trừ vốn kho: ${formatCurrency(totals.profit)}`} tone="blue" value={formatCurrency(totals.profit)} />
        <AnalyticsMetricCard icon={CheckCircle2} label="Đơn đã giao" meta={`${deliveryRate}%`} note={`${deliveredOrders.length}/${paidOrders.length} đơn đã thanh toán được giao`} tone="violet" value={String(deliveredOrders.length)} />
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.18fr_0.82fr]">
        <article className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-2"><Activity className="text-blue-600" size={18} /><h2 className="font-bold text-ink">Doanh thu theo nguồn hàng</h2></div>
            <Link className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline" href={`/admin/revenue?period=${period}`}>Đối soát <ArrowRight size={14} /></Link>
          </div>
          <RevenueBarChart rows={byProvider} />
          <div className="border-t border-slate-200 px-5 py-3 text-xs text-slate-500">Tổng doanh thu trong kỳ: <strong className="text-ink">{formatCurrency(totals.revenue)}</strong></div>
        </article>

        <article className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-2"><Boxes className="text-violet-600" size={18} /><h2 className="font-bold text-ink">Tỷ trọng doanh thu</h2></div>
            <span className="text-xs font-medium text-slate-500">{periodLabel(period)}</span>
          </div>
          <RevenueDonut rows={byProvider} total={totals.revenue} />
        </article>
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.18fr_0.82fr]">
        <article className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-2"><CreditCard className="text-blue-600" size={18} /><h2 className="font-bold text-ink">Đơn hàng gần đây</h2></div>
            <Link className="text-xs font-semibold text-blue-700 hover:underline" href="/admin/orders">Xem tất cả</Link>
          </div>
          <div className="table-scroll">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Mã đơn</th><th className="px-4 py-3">Sản phẩm</th><th className="px-4 py-3">Giá trị</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3">Thời gian</th></tr></thead>
              <tbody>{recentOrders.map((order) => <tr className="border-t border-slate-100 transition hover:bg-slate-50/80" key={order.id}><td className="px-4 py-3"><Link className="font-semibold text-ink hover:text-blue-700" href={`/admin/orders/${order.order_code}`}>{order.order_code}</Link></td><td className="max-w-64 truncate px-4 py-3 text-slate-600" title={order.product_name}>{order.product_name}</td><td className="whitespace-nowrap px-4 py-3 font-semibold text-emerald-700">{formatCurrency(order.sell_price)}</td><td className="px-4 py-3"><Badge tone={getOrderStatusTone(order.status)}>{getOrderStatusLabel(order.status)}</Badge></td><td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">{formatDateTime(order.created_at)}</td></tr>)}</tbody>
            </table>
          </div>
          {recentOrders.length === 0 ? <p className="px-4 py-12 text-center text-sm text-slate-500">Chưa có đơn trong kỳ.</p> : null}
        </article>

        <article className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
          <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-4"><AlertTriangle className="text-amber-600" size={18} /><h2 className="font-bold text-ink">Việc cần xử lý</h2></div>
          <div className="divide-y divide-slate-100 px-5">
            <Link className="flex items-center gap-3 py-4" href="/admin/orders"><span className="grid h-10 w-10 place-items-center rounded-md bg-amber-50 text-amber-700"><Clock3 size={18} /></span><span className="min-w-0 flex-1"><strong className="block text-sm text-ink">{attentionOrders.length} đơn cần theo dõi</strong><span className="text-xs text-slate-500">Thanh toán, giao hàng hoặc lỗi API</span></span><Badge tone={attentionOrders.length ? "amber" : "green"}>{attentionOrders.length}</Badge></Link>
            <Link className="flex items-center gap-3 py-4" href="/admin/fulfillment-jobs"><span className="grid h-10 w-10 place-items-center rounded-md bg-blue-50 text-blue-700"><Activity size={18} /></span><span className="min-w-0 flex-1"><strong className="block text-sm text-ink">{waitingDelivery.length} đơn chờ giao</strong><span className="text-xs text-slate-500">Đã thanh toán nhưng chưa hoàn tất</span></span><ArrowRight className="text-slate-400" size={16} /></Link>
            <div className="flex items-center gap-3 py-4"><span className="grid h-10 w-10 place-items-center rounded-md bg-emerald-50 text-emerald-700"><CheckCircle2 size={18} /></span><span className="min-w-0 flex-1"><strong className="block text-sm text-ink">Hiệu suất giao {deliveryRate}%</strong><span className="text-xs text-slate-500">{deliveredOrders.length}/{paidOrders.length} đơn đã thanh toán</span></span><Badge tone="green">{deliveryRate}%</Badge></div>
          </div>
        </article>
      </section>

      <section className="grid gap-4 xl:grid-cols-[0.75fr_1.25fr]">
        <article className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4"><div className="flex items-center gap-2"><CreditCard className="text-blue-600" size={18} /><h2 className="font-bold text-ink">Thanh toán payOS</h2></div><Link className="text-xs font-semibold text-blue-700 hover:underline" href="/admin/payments">Xem chi tiết</Link></div>
          <div className="grid grid-cols-2 divide-x divide-slate-100 p-5 text-center"><div><p className="text-xs text-slate-500">Doanh thu</p><p className="mt-1 text-xl font-bold text-ink">{formatCurrency(payosRevenue)}</p></div><div><p className="text-xs text-slate-500">Giao dịch đã giao</p><p className="mt-1 text-xl font-bold text-emerald-700">{payosOrders.length}</p></div></div>
        </article>
        <article className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4"><div className="flex items-center gap-2"><Boxes className="text-violet-600" size={18} /><h2 className="font-bold text-ink">Nguồn hàng có doanh thu</h2></div><Link className="text-xs font-semibold text-blue-700 hover:underline" href="/admin/providers">Quản lý nguồn</Link></div>
          <div className="grid gap-px bg-slate-100 sm:grid-cols-2">{byProvider.slice(0, 4).map((row) => <div className="bg-white p-4" key={row.providerName}><p className="flex items-center gap-2 truncate text-sm font-semibold text-ink"><i className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: row.color }} />{row.providerName}</p><p className="mt-2 text-base font-bold text-emerald-700">{formatCurrency(row.revenue)}</p><p className="mt-1 text-xs text-slate-500">{row.orderCount} đơn · lãi {formatCurrency(row.profit)}</p></div>)}{byProvider.length === 0 ? <p className="col-span-full bg-white px-5 py-8 text-center text-sm text-slate-500">Chưa có nguồn hàng phát sinh doanh thu.</p> : null}</div>
        </article>
      </section>
    </div>
  );
}
