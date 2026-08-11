import Link from "next/link";
import { Activity, CheckCircle2, Eye, MousePointerClick, ReceiptText, UsersRound } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { deviceTypeLabel, formatPercent } from "@/components/admin/activity/TrackingShared";
import type { AdminTrackingOverview as OverviewData } from "@/types/tracking";

function Kpi({ icon: Icon, label, value, detail }: { icon: typeof Activity; label: string; value: string | number; detail: string }) {
  return (
    <Card className="min-h-32 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-bold tracking-normal text-slate-950">{value}</p>
        </div>
        <span className="grid h-10 w-10 place-items-center rounded-md bg-blue-50 text-blue-700"><Icon size={20} /></span>
      </div>
      <p className="mt-3 text-xs text-slate-500">{detail}</p>
    </Card>
  );
}

function trendBarHeight(value: number, maximum: number) {
  return value > 0 ? `${Math.max(2, value / maximum * 150)}px` : "0px";
}

function Breakdown({ title, rows }: { title: string; rows: Array<{ label: string; count: number }> }) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const displayLabel = (label: string) => {
    if (title === "Thiết bị") return deviceTypeLabel(label as "MOBILE" | "TABLET" | "DESKTOP" | "UNKNOWN");
    return !label || label === "Unknown" ? "Không xác định" : label;
  };
  return (
    <Card className="p-0">
      <h3 className="border-b border-slate-200 px-4 py-3 text-sm font-bold text-slate-900">{title}</h3>
      <div className="divide-y divide-slate-100 px-4">
        {rows.length ? rows.slice(0, 6).map((row) => (
          <div className="flex items-center justify-between gap-3 py-3 text-sm" key={row.label}>
            <span className="truncate text-slate-700">{displayLabel(row.label)}</span>
            <span className="font-semibold text-slate-950">{row.count} <span className="font-normal text-slate-400">· {formatPercent(total ? row.count / total : 0)}</span></span>
          </div>
        )) : <p className="py-8 text-center text-sm text-slate-500">Chưa có dữ liệu.</p>}
      </div>
    </Card>
  );
}

export function TrackingOverview({ data, excludeBots }: { data: OverviewData; excludeBots: boolean }) {
  const { summary } = data;
  const maxTrendValue = Math.max(1, ...data.trend.flatMap((point) => [point.visitors, point.sessions, point.pageViews]));
  return (
    <div className="space-y-4">
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <Kpi detail={`${summary.sessions && summary.uniqueVisitors ? (summary.sessions / summary.uniqueVisitors).toFixed(2) : "0"} phiên / khách`} icon={UsersRound} label="Khách truy cập" value={summary.uniqueVisitors} />
        <Kpi detail={excludeBots ? "Đã loại phiên bot" : "Đang bao gồm phiên bot"} icon={Activity} label="Phiên truy cập" value={summary.sessions} />
        <Kpi detail={`${summary.uniqueVisitors ? (summary.pageViews / summary.uniqueVisitors).toFixed(1) : "0"} trang / khách`} icon={Eye} label="Lượt xem trang" value={summary.pageViews} />
        <Kpi detail={`${summary.checkoutStarts} lượt bắt đầu checkout`} icon={ReceiptText} label="Đơn được tạo" value={summary.ordersCreated} />
        <Kpi detail={`${formatPercent(summary.checkoutToPaidRate)} checkout → thanh toán`} icon={CheckCircle2} label="Đã thanh toán" value={summary.paymentSuccesses} />
        <Kpi detail="Khách truy cập → tạo đơn" icon={MousePointerClick} label="Tỷ lệ chuyển đổi" value={formatPercent(summary.visitorToOrderRate)} />
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.35fr_0.85fr]">
        <Card className="p-0">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="font-bold text-slate-950">Xu hướng truy cập</h2>
            <p className="mt-1 text-xs text-slate-500">Khách, phiên và lượt xem trang theo ngày</p>
          </div>
          {data.trend.some((point) => point.pageViews || point.sessions || point.visitors) ? (
            <div className="overflow-x-auto p-5">
              <div className="flex min-w-[560px] items-end gap-3 border-b border-slate-200 pb-3" style={{ height: 230 }}>
                {data.trend.map((point) => (
                  <div className="flex h-full min-w-10 flex-1 flex-col justify-end gap-2 text-center" key={point.date} title={`${point.date}: ${point.visitors} khách, ${point.sessions} phiên, ${point.pageViews} lượt xem`}>
                    <span className="text-[11px] font-semibold text-slate-500">{point.pageViews}</span>
                    <div className="mx-auto flex h-[150px] w-full max-w-14 items-end justify-center gap-1">
                      <span className="w-2.5 rounded-t bg-blue-600" style={{ height: trendBarHeight(point.visitors, maxTrendValue) }} />
                      <span className="w-2.5 rounded-t bg-emerald-500" style={{ height: trendBarHeight(point.sessions, maxTrendValue) }} />
                      <span className="w-2.5 rounded-t bg-blue-200" style={{ height: trendBarHeight(point.pageViews, maxTrendValue) }} />
                    </div>
                    <span className="text-[10px] text-slate-500">{new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit" }).format(new Date(`${point.date}T00:00:00`))}</span>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-5 text-xs text-slate-500"><span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-blue-600" /> Khách truy cập</span><span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-emerald-500" /> Phiên truy cập</span><span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-blue-200" /> Lượt xem trang</span></div>
            </div>
          ) : <div className="px-5 py-16 text-center text-sm text-slate-500">Chưa có dữ liệu truy cập trong khoảng thời gian này.</div>}
        </Card>

        <Card className="p-0">
          <div className="border-b border-slate-200 px-5 py-4"><h2 className="font-bold text-slate-950">Phễu chuyển đổi</h2></div>
          <div className="space-y-2 p-4">
            {data.funnel.map((step, index) => (
              <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3" key={step.key} style={{ marginInline: `${index * 8}px` }}>
                <div className="flex items-center justify-between gap-3"><span className="text-sm font-semibold text-slate-800">{step.label}</span><strong className="text-lg text-slate-950">{step.count}</strong></div>
                {step.previousStepRate !== null ? <p className="mt-1 text-xs text-slate-500">{formatPercent(step.previousStepRate)} so với bước trước</p> : <p className="mt-1 text-xs text-slate-500">Điểm bắt đầu</p>}
              </div>
            ))}
          </div>
        </Card>
      </section>

      <Card className="overflow-hidden p-0">
        <div className="border-b border-slate-200 px-5 py-4"><h2 className="font-bold text-slate-950">Sản phẩm được quan tâm</h2></div>
        <div className="overflow-x-auto">
          <table className="min-w-[900px] w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Sản phẩm</th><th className="px-3 py-3">Lượt xem</th><th className="px-3 py-3">Bấm mua</th><th className="px-3 py-3">Bắt đầu checkout</th><th className="px-3 py-3">Đơn hàng</th><th className="px-3 py-3">Thanh toán</th><th className="px-5 py-3">Chuyển đổi</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.topProducts.map((product) => <tr key={product.productId}><td className="px-5 py-3 font-semibold text-slate-900"><Link className="hover:text-blue-700 hover:underline" href={`/admin/products?q=${encodeURIComponent(product.name)}`}>{product.name}</Link></td><td className="px-3 py-3">{product.views}</td><td className="px-3 py-3">{product.buyClicks}</td><td className="px-3 py-3">{product.checkouts}</td><td className="px-3 py-3">{product.orders}</td><td className="px-3 py-3">{product.payments}</td><td className="px-5 py-3 font-semibold">{formatPercent(product.conversionRate)}</td></tr>)}
              {!data.topProducts.length ? <tr><td className="px-5 py-12 text-center text-slate-500" colSpan={7}>Chưa có lượt xem sản phẩm trong khoảng thời gian này.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Card>

      <section className="grid gap-4 md:grid-cols-3">
        <Breakdown rows={data.breakdowns.device} title="Thiết bị" />
        <Breakdown rows={data.breakdowns.browser} title="Trình duyệt" />
        <Breakdown rows={data.breakdowns.os} title="Hệ điều hành" />
      </section>
      {excludeBots && data.botSessions > 0 ? <p className="text-right text-xs text-slate-500">Đã loại {data.botSessions} phiên bot khỏi KPI chính.</p> : null}
    </div>
  );
}
