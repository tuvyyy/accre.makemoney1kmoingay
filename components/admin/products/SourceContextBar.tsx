"use client";

import { LoaderCircle, RefreshCw, WalletCards, X } from "lucide-react";
import s from "./catalog.module.css";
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
      ? `Đã đồng bộ ${new Date(provider.last_synced_at).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day:"2-digit", month:"2-digit", timeZone: "Asia/Ho_Chi_Minh" })}`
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
  syncing, canSync,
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
  syncing: string | null;
  canSync: boolean;
}) {
  const selected = providers.find((item) => item.code === provider);
  const sync = syncPresentation(selected);
  if (provider === "ALL" || provider === "API_ONLY") {
    return <section className={s.context} onKeyDown={event => { if (event.key === "Escape") onCloseBalances(); }}>
      <span><strong className="text-slate-700">{providers.filter((item) => item.is_active && item.type === "API").length}</strong> nguồn đang kết nối</span>
      <button className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white px-2.5 font-semibold text-slate-600 shadow-2xs hover:bg-slate-50 hover:text-ink transition" aria-expanded={showAllBalances} onClick={showAllBalances ? onCloseBalances : onOpenBalances} type="button"><WalletCards size={14} /><span>Số dư các nguồn</span></button>
      {showAllBalances ? <div className="absolute right-0 top-[calc(100%+8px)] z-30 w-[min(420px,calc(100vw-3rem))] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3"><div><p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Tình trạng nguồn</p><p className="mt-0.5 text-sm font-semibold text-ink">Số dư được lấy khi bạn mở bảng này</p></div><button aria-label="Đóng" className="grid h-8 w-8 place-items-center rounded-md text-slate-400 hover:bg-slate-100" onClick={onCloseBalances} type="button"><X size={15} /></button></div>
        <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
          {allBalances ? allBalances.map((item) => <div className="flex items-center gap-3 px-4 py-3" key={item.code}><span className={cn("h-2 w-2 shrink-0 rounded-full", item.status === "OK" ? "bg-emerald-500" : item.status === "ERROR" ? "bg-red-500" : "bg-slate-300")} /><span className="min-w-0 flex-1"><strong className="block truncate text-sm text-slate-700">{item.name}</strong><span className="block text-xs text-slate-400">{item.status === "OK" ? "Bình thường" : item.message}</span></span><strong className="text-sm text-ink">{item.label}</strong></div>) : <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500"><LoaderCircle className="animate-spin" size={16} /> Đang lấy số dư…</div>}
        </div>
      </div> : null}
    </section>;
  }

  return <section className={s.context}>
    <span><WalletCards size={15}/>Số dư <strong>{balanceLoading ? "Đang lấy…" : balanceLabel}</strong></span>
    <span><i className={cn("h-2 w-2 rounded-full", sync.tone)}/>{syncing === provider ? "Đang đồng bộ" : sync.label}</span>
    {canSync && selected?.type === "API" && <button type="button" onClick={onSync} disabled={!!syncing}>
      <RefreshCw size={14} className={syncing === provider ? "animate-spin" : ""}/>Đồng bộ kho
    </button>}
  </section>;
}
