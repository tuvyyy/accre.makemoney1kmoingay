"use client";

import { LoaderCircle, RefreshCw, WalletCards, X } from "lucide-react";
import { cn } from "@/lib/utils";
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
    return <section className="relative flex min-h-9 flex-wrap items-center gap-3 px-1 text-xs text-slate-500">
      <span><strong className="text-slate-700">{providers.filter((item) => item.is_active).length}</strong> nguồn đang kết nối</span>
      <button className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white px-2.5 font-semibold text-slate-600 shadow-2xs hover:bg-slate-50 hover:text-ink transition" onClick={onOpenBalances} type="button"><WalletCards size={14} /><span>Số dư các nguồn</span></button>
      {showAllBalances ? <div className="absolute right-4 top-[calc(100%+8px)] z-30 w-[min(420px,calc(100vw-3rem))] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3"><div><p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Tình trạng nguồn</p><p className="mt-0.5 text-sm font-semibold text-ink">Số dư được lấy khi bạn mở bảng này</p></div><button aria-label="Đóng" className="grid h-8 w-8 place-items-center rounded-md text-slate-400 hover:bg-slate-100" onClick={onCloseBalances} type="button"><X size={15} /></button></div>
        <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
          {allBalances ? allBalances.map((item) => <div className="flex items-center gap-3 px-4 py-3" key={item.code}><span className={cn("h-2 w-2 shrink-0 rounded-full", item.status === "OK" ? "bg-emerald-500" : item.status === "ERROR" ? "bg-red-500" : "bg-slate-300")} /><span className="min-w-0 flex-1"><strong className="block truncate text-sm text-slate-700">{item.name}</strong><span className="block text-xs text-slate-400">{item.status === "OK" ? "Bình thường" : item.message}</span></span><strong className="text-sm text-ink">{item.label}</strong></div>) : <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500"><LoaderCircle className="animate-spin" size={16} /> Đang lấy số dư…</div>}
        </div>
      </div> : null}
    </section>;
  }

  return <section className="flex min-h-[48px] flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2 text-xs shadow-2xs">
    <div className="min-w-40"><strong className="block text-xs font-bold text-ink">{selected?.name ?? provider}</strong><span className="mt-0.5 block font-mono text-[10px] text-slate-400">{provider}</span></div>
    <div><span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">Ví</span><strong className="mt-0.5 block text-xs font-bold text-slate-700">{selected?.type === "MANUAL" ? "Kho thủ công" : balanceLoading ? "Đang lấy…" : balanceLabel}</strong></div>
    <div><span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">Đồng bộ</span><span className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700"><span className={cn("h-1.5 w-1.5 rounded-full", sync.tone)} />{syncing ? "Đang đồng bộ" : sync.label}</span></div>
    {selected?.type !== "MANUAL" ? <button className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs transition disabled:opacity-50" disabled={syncing} onClick={onSync} type="button">{syncing ? <LoaderCircle className="animate-spin" size={13} /> : <RefreshCw size={13} />}<span>Đồng bộ</span></button> : null}
  </section>;
}
