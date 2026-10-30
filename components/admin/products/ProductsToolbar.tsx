"use client";

import {
  AlertTriangle,
  LoaderCircle,
  Plus,
  Search,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import type { AdminProductListCounts, AdminProductListStatus } from "@/types/products";
import type { Provider } from "@/types/providers";
import { SourceContextBar, type ProviderBalanceView } from "./SourceContextBar";
import { SourceSelector } from "./SourceSelector";

export function ProductsToolbar({
  allBalances,
  balanceLabel,
  balanceLabels,
  balanceLoading,
  counts,
  onCloseBalances,
  onCreate,
  onOpenBalances,
  onProvider,
  onQuery,
  onStatus,
  onSync,
  provider,
  providers,
  query,
  revalidating,
  showAllBalances,
  status,
  syncing,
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
  provider: string;
  providers: Provider[];
  query: string;
  revalidating: boolean;
  showAllBalances: boolean;
  status: AdminProductListStatus;
  syncing: boolean;
}) {
  const secondaryStatus = ["ALL", "HIDDEN", "OUT_OF_STOCK"].includes(status) ? status : "";

  return (
    <div className="space-y-3">
      <h2 className="sr-only">Trung tâm quản lý sản phẩm</h2>

      <section className="overflow-visible rounded-xl border border-slate-200 bg-white shadow-soft">
        {/* Row 1: Status Filter Tabs + Action Button */}
        <div className="flex flex-col gap-3 border-b border-slate-200/80 bg-slate-50/70 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <button
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-xs font-bold transition whitespace-nowrap",
                status === "ACTIVE"
                  ? "bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200/80"
                  : "text-slate-600 hover:text-slate-900 hover:bg-white/60",
              )}
              onClick={() => onStatus("ACTIVE")}
              type="button"
            >
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span>Đang bán</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[11px] tabular-nums",
                  status === "ACTIVE" ? "bg-slate-100 text-slate-700" : "bg-slate-200/60 text-slate-500",
                )}
              >
                {counts.active}
              </span>
            </button>

            <button
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-xs font-bold transition whitespace-nowrap",
                status === "ATTENTION"
                  ? "bg-amber-50 text-amber-900 shadow-2xs ring-1 ring-amber-300"
                  : "text-slate-600 hover:text-slate-900 hover:bg-white/60",
              )}
              onClick={() => onStatus("ATTENTION")}
              type="button"
            >
              <AlertTriangle className={status === "ATTENTION" ? "text-amber-600" : "text-slate-400"} size={14} />
              <span>Cần xử lý</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[11px] tabular-nums",
                  status === "ATTENTION" ? "bg-amber-100 text-amber-800" : "bg-slate-200/60 text-slate-500",
                )}
              >
                {counts.attention}
              </span>
            </button>

            <span aria-hidden className="mx-1 hidden h-5 w-px bg-slate-200 sm:block" />

            <select
              className={cn(
                "h-9 rounded-lg border bg-white px-3 text-xs font-semibold outline-none transition",
                secondaryStatus
                  ? "border-slate-400 text-slate-900 bg-slate-100/60 shadow-2xs"
                  : "border-slate-200 text-slate-600 hover:border-slate-300",
              )}
              onChange={(event) => onStatus(event.target.value as AdminProductListStatus)}
              value={secondaryStatus}
            >
              <option disabled value="">Bộ lọc khác</option>
              <option value="ALL">Tất cả ({counts.all})</option>
              <option value="HIDDEN">Đang ẩn ({counts.hidden})</option>
              <option value="OUT_OF_STOCK">Hết hàng ({counts.outOfStock})</option>
            </select>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              className="h-9 gap-1.5 rounded-lg bg-navy px-3.5 text-xs font-semibold text-white shadow-2xs hover:bg-navy/90"
              onClick={onCreate}
            >
              <Plus size={15} />
              <span>Tạo sản phẩm</span>
            </Button>
          </div>
        </div>

        {/* Row 2: Source Selector + Search Input */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 p-3">
          <div className="w-full sm:w-[240px] shrink-0">
            <SourceSelector
              balanceLabels={balanceLabels}
              onProvider={onProvider}
              provider={provider}
              providers={providers}
              view="SHOP"
            />
          </div>
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
            <Input
              className="h-9 pl-9 pr-9 text-xs rounded-lg border-slate-200 transition focus:border-slate-400"
              onChange={(event) => onQuery(event.target.value)}
              placeholder="Tìm tên, mã hoặc slug sản phẩm..."
              value={query}
            />
            {query ? (
              <button
                aria-label="Xóa tìm kiếm"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                onClick={() => onQuery("")}
                type="button"
              >
                <X size={14} />
              </button>
            ) : revalidating ? (
              <LoaderCircle className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-slate-400" size={14} />
            ) : null}
          </div>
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
    </div>
  );
}
