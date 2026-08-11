"use client";

import { LoaderCircle, RefreshCw, WalletCards, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AdminProductListCounts } from "@/types/products";
import type { Provider } from "@/types/providers";

export type ProviderBalanceView = {
  code: string;
  label: string;
  message: string;
  name: string;
  status: "OK" | "ERROR" | "SKIPPED";
};

function syncPresentation(provider: Provider | undefined) {
  if (!provider) return { label: "Chưa có dữ liệu", tone: "bg-slate-300" };
  if (provider.last_sync_status === "RUNNING") return { label: "Đang đồng bộ", tone: "bg-blue-500" };
  if (provider.last_sync_status === "FAILED") return { label: "Đồng bộ lỗi", tone: "bg-red-500" };
  if (provider.last_sync_status === "SUCCESS") return {
    label: provider.last_synced_at
      ? `Đã sync ${new Date(provider.last_synced_at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}`
      : "Đồng bộ thành công",
    tone: "bg-emerald-500",
  };
  return { label: "Chưa đồng bộ", tone: "bg-slate-300" };
}

export function SourceContextBar({
  allBalances,
  balanceLabel,
  balanceLoading,
  counts,
  onCloseBalances,
  onOpenBalances,
  onSync,
  provider,
  providers,
  showAllBalances,
  syncing,
}: {
  allBalances: ProviderBalanceView[] | null;
  balanceLabel: string;
  balanceLoading: boolean;
  counts: AdminProductListCounts;
  onCloseBalances: () => void;
  onOpenBalances: () => void;
  onSync: () => void;
  provider: string;
  providers: Provider[];
  showAllBalances: boolean;
  syncing: boolean;
}) {
  const selected = providers.find((item) => item.code === provider);
  const sync = syncPresentation(selected);
  if (provider === "ALL") {
    return <section className="relative flex min-h-[60px] flex-wrap items-center gap-x-8 gap-y-2 rounded-lg border border-slate-200 bg-white px-4 py-3">
      <div className="min-w-48"><strong className="block text-sm text-ink">Tất cả nguồn</strong><span className="mt-0.5 block text-xs text-slate-500">{providers.filter((item) => item.is_active).length} nguồn đang kết nối</span></div>
      <button className="ml-auto inline-flex h-9 items-center gap-2 rounded-md border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={onOpenBalances} type="button"><WalletCards size={15} /> Xem số dư</button>
      {showAllBalances ? <div className="absolute right-4 top-[calc(100%+8px)] z-30 w-[min(420px,calc(100vw-3rem))] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3"><div><p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Tình trạng nguồn</p><p className="mt-0.5 text-sm font-semibold text-ink">Số dư được lấy khi bạn mở bảng này</p></div><button aria-label="Đóng" className="grid h-8 w-8 place-items-center rounded-md text-slate-400 hover:bg-slate-100" onClick={onCloseBalances} type="button"><X size={15} /></button></div>
        <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
          {allBalances ? allBalances.map((item) => <div className="flex items-center gap-3 px-4 py-3" key={item.code}><span className={cn("h-2 w-2 shrink-0 rounded-full", item.status === "OK" ? "bg-emerald-500" : item.status === "ERROR" ? "bg-red-500" : "bg-slate-300")} /><span className="min-w-0 flex-1"><strong className="block truncate text-sm text-slate-700">{item.name}</strong><span className="block text-xs text-slate-400">{item.status === "OK" ? "Bình thường" : item.message}</span></span><strong className="text-sm text-ink">{item.label}</strong></div>) : <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500"><LoaderCircle className="animate-spin" size={16} /> Đang lấy số dư…</div>}
        </div>
      </div> : null}
    </section>;
  }

  return <section className="flex min-h-[60px] flex-wrap items-center gap-x-8 gap-y-2 rounded-lg border border-slate-200 bg-white px-4 py-3">
    <div className="min-w-44"><strong className="block text-sm text-ink">{selected?.name ?? provider}</strong><span className="mt-0.5 block font-mono text-[11px] text-slate-400">{provider}</span></div>
    <div><span className="block text-[11px] font-semibold uppercase text-slate-400">Ví</span><strong className="mt-0.5 block text-sm text-slate-700">{selected?.type === "MANUAL" ? "Kho thủ công" : balanceLoading ? "Đang lấy…" : balanceLabel}</strong></div>
    <div><span className="block text-[11px] font-semibold uppercase text-slate-400">Đồng bộ</span><span className="mt-1 flex items-center gap-2 text-sm font-semibold text-slate-700"><span className={cn("h-2 w-2 rounded-full", sync.tone)} />{syncing ? "Đang đồng bộ" : sync.label}</span></div>
    <div><span className="block text-[11px] font-semibold uppercase text-slate-400">Đang bán</span><strong className="mt-0.5 block text-sm text-slate-700">{counts.active}</strong></div>
    {selected?.type !== "MANUAL" ? <button className="ml-auto inline-flex h-9 items-center gap-2 rounded-md border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50" disabled={syncing} onClick={onSync} type="button">{syncing ? <LoaderCircle className="animate-spin" size={15} /> : <RefreshCw size={15} />} Đồng bộ</button> : null}
  </section>;
}
