"use client";

import { AlertTriangle, ArrowLeft, LoaderCircle, PackagePlus, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import type { AdminProductListCounts, AdminProductListStatus, AdminProductView } from "@/types/products";
import type { Provider } from "@/types/providers";
import { SourceContextBar, type ProviderBalanceView } from "./SourceContextBar";
import { SourceSelector } from "./SourceSelector";

export function ProductsToolbar({
  allBalances, balanceLabel, balanceLabels, balanceLoading, counts, onCloseBalances, onCreate,
  onOpenBalances, onProvider, onQuery, onStatus, onSync, onView, provider, providers, query,
  revalidating, showAllBalances, status, syncing, view,
}: {
  allBalances: ProviderBalanceView[] | null;
  balanceLabel: string;
  balanceLabels: Record<string, string | undefined>;
  balanceLoading: boolean;
  counts: AdminProductListCounts;
  onCloseBalances: () => void;
  onCreate: () => void;
  onOpenBalances: () => void;
  onProvider: (provider: string) => void;
  onQuery: (query: string) => void;
  onStatus: (status: AdminProductListStatus) => void;
  onSync: () => void;
  onView: (view: AdminProductView) => void;
  provider: string;
  providers: Provider[];
  query: string;
  revalidating: boolean;
  showAllBalances: boolean;
  status: AdminProductListStatus;
  syncing: boolean;
  view: AdminProductView;
}) {
  const sourceView = view === "SOURCE";
  const secondaryStatus = ["ALL", "HIDDEN", "OUT_OF_STOCK"].includes(status) ? status : "";
  const primaryAction = sourceView
    ? { icon: <ArrowLeft size={16} />, label: "Danh sách shop", run: () => onView("SHOP") }
    : provider === "OWN_STORE"
      ? { icon: <Plus size={16} />, label: "Thêm sản phẩm", run: onCreate }
      : { icon: <PackagePlus size={16} />, label: "Thêm từ kho", run: () => onView("SOURCE") };

  return <div className="space-y-4">
    <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <h1 className="text-2xl font-bold uppercase text-ink">{sourceView ? "Thêm từ kho" : "Sản phẩm"}</h1>
        <p className="mt-1 text-sm text-slate-500">{sourceView ? "Chọn sản phẩm nguồn để đưa vào shop." : "Quản lý sản phẩm, nguồn hàng và cấu hình bán."}</p>
      </div>
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row lg:w-[min(760px,65%)] lg:justify-end">
        <SourceSelector balanceLabels={balanceLabels} onProvider={onProvider} provider={provider} providers={providers} view={view} />
        <div className="relative min-w-0 flex-1 lg:max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
          <Input className="h-10 pl-9 pr-9" onChange={(event) => onQuery(event.target.value)} placeholder={sourceView ? "Tìm sản phẩm nguồn..." : "Tìm tên hoặc mã..."} value={query} />
          {revalidating ? <LoaderCircle className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-slate-400" size={15} /> : null}
        </div>
        <Button className="h-10 whitespace-nowrap" onClick={primaryAction.run}>{primaryAction.icon}{primaryAction.label}</Button>
      </div>
    </header>

    <SourceContextBar
      allBalances={allBalances}
      balanceLabel={balanceLabel}
      balanceLoading={balanceLoading}
      counts={counts}
      onCloseBalances={onCloseBalances}
      onOpenBalances={onOpenBalances}
      onSync={onSync}
      provider={provider}
      providers={providers}
      showAllBalances={showAllBalances}
      syncing={syncing}
    />

    {sourceView ? <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
      {(["ALL", "AVAILABLE", "RECENT"] as AdminProductListStatus[]).map((value) => <button className={cn("h-9 rounded-md px-3 text-sm font-semibold", status === value ? "bg-ink text-white" : "text-slate-600 hover:bg-slate-100")} key={value} onClick={() => onStatus(value)} type="button">{value === "ALL" ? "Tất cả" : value === "AVAILABLE" ? "Còn hàng" : "Mới cập nhật"}</button>)}
    </div> : <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
      <button className={cn("inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm font-semibold", status === "ACTIVE" ? "bg-ink text-white" : "text-slate-600 hover:bg-slate-100")} onClick={() => onStatus("ACTIVE")} type="button"><span className={cn("h-2 w-2 rounded-full", status === "ACTIVE" ? "bg-emerald-400" : "bg-emerald-500")} /> Đang bán <span className="tabular-nums">{counts.active}</span></button>
      <button className={cn("inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm font-semibold", status === "ATTENTION" ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200" : "text-slate-600 hover:bg-slate-100")} onClick={() => onStatus("ATTENTION")} type="button"><AlertTriangle size={14} /> Cần xử lý <span className="tabular-nums">{counts.attention}</span></button>
      <span aria-hidden className="mx-1 h-6 w-px bg-slate-200" />
      <select className="h-9 rounded-md border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-600 outline-none hover:border-slate-300" onChange={(event) => onStatus(event.target.value as AdminProductListStatus)} value={secondaryStatus}>
        <option disabled value="">Bộ lọc khác</option>
        <option value="ALL">Tất cả {counts.all}</option>
        <option value="HIDDEN">Đang ẩn {counts.hidden}</option>
        <option value="OUT_OF_STOCK">Hết hàng {counts.outOfStock}</option>
      </select>
    </div>}
  </div>;
}
