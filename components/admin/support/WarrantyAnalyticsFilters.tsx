import { Filter, RotateCcw } from "lucide-react";
import Link from "next/link";
import type { WarrantyAnalyticsFilterOption, WarrantyAnalyticsFilters, WarrantyAnalyticsPeriod } from "@/types";

export function WarrantyAnalyticsFiltersForm({
  filters, period, providers, products,
}: {
  filters: WarrantyAnalyticsFilters;
  period: WarrantyAnalyticsPeriod;
  providers: WarrantyAnalyticsFilterOption[];
  products: WarrantyAnalyticsFilterOption[];
}) {
  return <form className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-soft md:grid-cols-2 xl:grid-cols-[0.8fr_1fr_1fr_1.4fr_1fr_1fr_auto_auto]" method="get">
    <label><span className="mb-1 block text-[11px] font-bold uppercase text-slate-400">Khoảng thời gian</span><select className="h-10 w-full rounded-md border border-slate-200 px-3 text-sm" defaultValue={period} name="period"><option value="7d">7 ngày</option><option value="30d">30 ngày</option><option value="90d">90 ngày</option><option value="this_month">Tháng này</option><option value="last_month">Tháng trước</option><option value="custom">Tùy chọn</option></select></label>
    <label><span className="mb-1 block text-[11px] font-bold uppercase text-slate-400">Nguồn</span><select className="h-10 w-full rounded-md border border-slate-200 px-3 text-sm" defaultValue={filters.providerCode ?? ""} name="provider"><option value="">Tất cả nguồn</option>{providers.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
    <label><span className="mb-1 block text-[11px] font-bold uppercase text-slate-400">Trạng thái nguồn</span><select className="h-10 w-full rounded-md border border-slate-200 px-3 text-sm" defaultValue={filters.providerState} name="provider_state"><option value="ALL">Tất cả nguồn</option><option value="ACTIVE">Đang hoạt động</option><option value="ARCHIVED">Đã lưu trữ</option></select></label>
    <label><span className="mb-1 block text-[11px] font-bold uppercase text-slate-400">Sản phẩm shop</span><select className="h-10 w-full rounded-md border border-slate-200 px-3 text-sm" defaultValue={filters.shopProductId ?? ""} name="product"><option value="">Tất cả sản phẩm</option>{products.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
    <label><span className="mb-1 block text-[11px] font-bold uppercase text-slate-400">Từ ngày</span><input className="h-10 w-full rounded-md border border-slate-200 px-3 text-sm" defaultValue={filters.from.slice(0, 10)} name="from" type="date" /></label>
    <label><span className="mb-1 block text-[11px] font-bold uppercase text-slate-400">Đến ngày</span><input className="h-10 w-full rounded-md border border-slate-200 px-3 text-sm" defaultValue={new Date(new Date(filters.to).getTime() - 1).toISOString().slice(0, 10)} name="to" type="date" /></label>
    <button className="mt-auto inline-flex h-10 items-center justify-center gap-2 rounded-md bg-slate-900 px-4 text-sm font-bold text-white" type="submit"><Filter size={15} />Lọc</button>
    <Link className="mt-auto inline-flex h-10 items-center justify-center gap-2 rounded-md border border-slate-200 px-4 text-sm font-bold text-slate-700" href="/admin/support/analytics"><RotateCcw size={15} />Đặt lại</Link>
  </form>;
}
