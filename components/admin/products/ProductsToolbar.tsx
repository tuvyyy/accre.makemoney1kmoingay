"use client";

import {
  AlertTriangle,
  Boxes,
  LoaderCircle,
  PackagePlus,
  Plus,
  Search,
} from "lucide-react";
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

  return <div className="space-y-3">
    <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-700">Danh mục cửa hàng</p>
        <h1 className="mt-1 text-2xl font-bold text-ink">Quản lý sản phẩm</h1>
        <p className="mt-1 text-sm text-slate-500">Theo dõi giá, tồn kho và kênh bán tại một nơi.</p>
      </div>
      <Button className="h-10 self-start lg:self-auto" onClick={onCreate}><Plus size={16} />Tạo sản phẩm</Button>
    </header>

    <nav aria-label="Chế độ quản lý sản phẩm" className="inline-flex w-full rounded-md border border-slate-200 bg-slate-100 p-1 sm:w-auto">
      <button
        className={cn("inline-flex h-9 flex-1 items-center justify-center gap-2 rounded px-4 text-sm font-bold transition sm:flex-none", !sourceView ? "bg-white text-ink shadow-sm" : "text-slate-500 hover:text-slate-800")}
        onClick={() => onView("SHOP")}
        type="button"
      >
        <Boxes size={15} /> Danh mục bán {!sourceView ? <span className="tabular-nums text-slate-400">{counts.all}</span> : null}
      </button>
      <button
        className={cn("inline-flex h-9 flex-1 items-center justify-center gap-2 rounded px-4 text-sm font-bold transition sm:flex-none", sourceView ? "bg-white text-ink shadow-sm" : "text-slate-500 hover:text-slate-800")}
        onClick={() => onView("SOURCE")}
        type="button"
      >
        <PackagePlus size={15} /> Nhập từ nguồn
      </button>
    </nav>

    <section className="overflow-visible rounded-lg border border-slate-200 bg-white">
      <div className="grid gap-2 p-3 md:grid-cols-[minmax(190px,260px)_minmax(240px,1fr)]">
        <SourceSelector balanceLabels={balanceLabels} onProvider={onProvider} provider={provider} providers={providers} view={view} />
        <div className="relative min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
          <Input
            className="h-10 pl-9 pr-9"
            onChange={(event) => onQuery(event.target.value)}
            placeholder={sourceView ? "Tìm tên hoặc mã sản phẩm nguồn" : "Tìm tên, mã hoặc slug sản phẩm"}
            value={query}
          />
          {revalidating ? <LoaderCircle className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-slate-400" size={15} /> : null}
        </div>
      </div>

      <div className="border-t border-slate-100 px-3 py-2.5">
        {sourceView ? <div className="flex flex-wrap items-center gap-2">
          {(["ALL", "AVAILABLE", "RECENT"] as AdminProductListStatus[]).map((value) => <button
            className={cn("h-8 rounded-md px-3 text-sm font-semibold", status === value ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}
            key={value}
            onClick={() => onStatus(value)}
            type="button"
          >{value === "ALL" ? "Tất cả" : value === "AVAILABLE" ? "Còn hàng" : "Mới cập nhật"}</button>)}
        </div> : <div className="flex flex-wrap items-center gap-2">
          <button className={cn("inline-flex h-8 items-center gap-2 rounded-md px-3 text-sm font-semibold", status === "ACTIVE" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")} onClick={() => onStatus("ACTIVE")} type="button"><span className="h-2 w-2 rounded-full bg-emerald-500" />Đang bán <span className="tabular-nums">{counts.active}</span></button>
          <button className={cn("inline-flex h-8 items-center gap-2 rounded-md px-3 text-sm font-semibold", status === "ATTENTION" ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200" : "text-slate-600 hover:bg-slate-100")} onClick={() => onStatus("ATTENTION")} type="button"><AlertTriangle size={14} />Cần xử lý <span className="tabular-nums">{counts.attention}</span></button>
          <span aria-hidden className="mx-1 hidden h-5 w-px bg-slate-200 sm:block" />
          <select className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-sm font-semibold text-slate-600 outline-none hover:border-slate-300" onChange={(event) => onStatus(event.target.value as AdminProductListStatus)} value={secondaryStatus}>
            <option disabled value="">Bộ lọc khác</option>
            <option value="ALL">Tất cả ({counts.all})</option>
            <option value="HIDDEN">Đang ẩn ({counts.hidden})</option>
            <option value="OUT_OF_STOCK">Hết hàng ({counts.outOfStock})</option>
          </select>
        </div>}
      </div>
    </section>

    <SourceContextBar
      allBalances={allBalances}
      balanceLabel={balanceLabel}
      balanceLoading={balanceLoading}
      onCloseBalances={onCloseBalances}
      onOpenBalances={onOpenBalances}
      onSync={onSync}
      provider={provider}
      providers={providers}
      showAllBalances={showAllBalances}
      syncing={syncing}
    />
  </div>;
}
