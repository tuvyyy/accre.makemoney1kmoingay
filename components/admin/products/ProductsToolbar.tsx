"use client";

import { AlertTriangle, Boxes, Database, Eye, EyeOff, LoaderCircle, PackageOpen, Search, Store, Warehouse, X } from "lucide-react";
import { Input } from "@/components/ui/Input";
import type { AdminProductListCounts, AdminProductListStatus } from "@/types/products";
import type { Provider } from "@/types/providers";
import { SourceContextBar, type ProviderBalanceView } from "./SourceContextBar";
import { SourceSelector } from "./SourceSelector";
import s from "./catalog.module.css";

const filters = [
  { id: "ALL", key: "all", label: "Tất cả", icon: Boxes, color: "var(--sky)" },
  { id: "ACTIVE", key: "active", label: "Đang bán", icon: Eye, color: "var(--jade)" },
  { id: "HIDDEN", key: "hidden", label: "Đang ẩn", icon: EyeOff, color: "var(--sub)" },
  { id: "OUT_OF_STOCK", key: "outOfStock", label: "Hết hàng", icon: PackageOpen, color: "var(--gold)" },
  { id: "ATTENTION", key: "attention", label: "Cần xử lý", icon: AlertTriangle, color: "#e76858" },
] as const;

export function ProductsToolbar({
  allBalances,
  balanceLabel,
  balanceLabels,
  balanceLoading,
  counts, canReadProviders, canSync, onSwitch,
  onCloseBalances,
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
  counts: AdminProductListCounts | null;
  canReadProviders: boolean;
  canSync: boolean;
  onSwitch: (tab: "SHOP" | "OWN" | "API") => void;
  onCloseBalances: () => void;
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
  syncing: string | null;
}) {
  const own = provider === "OWN_STORE";
  const shop = provider === "ALL";
  const api = !own && !shop;
  return <section className={s.toolbar} aria-label="Lọc sản phẩm">
    <div className={s.controls}>
      <div className={s.tabs}>
        <button type="button" aria-pressed={shop} onClick={() => onSwitch("SHOP")}><Store size={16}/>Gian hàng</button>
        <button type="button" aria-pressed={own} onClick={() => onSwitch("OWN")}><Warehouse size={16}/>Kho của tôi</button>
        <button type="button" aria-pressed={api} onClick={() => onSwitch("API")}><Database size={16}/>Nguồn API</button>
      </div>
      {api && <SourceSelector balanceLabels={balanceLabels} onProvider={onProvider} provider={provider} providers={providers} view="SHOP"/>}
      <div className={s.search}>
        <Search size={16}/>
        <Input aria-label="Tìm sản phẩm" maxLength={120} value={query} onChange={event => onQuery(event.target.value)}
          placeholder={shop ? "Tìm sản phẩm trong cả hai kho…" : own ? "Tìm tên hoặc đường dẫn sản phẩm…" : "Tìm tên, mã nguồn hoặc đường dẫn…"}/>
        {query ? <button aria-label="Xóa tìm kiếm" type="button" onClick={() => onQuery("")}><X size={15}/></button>
          : revalidating && <LoaderCircle className="animate-spin" size={15}/>}
      </div>
    </div>
    {shop && <p className={s.explain}>Mỗi dòng là một sản phẩm riêng. Đổi giá hoặc ẩn một dòng chỉ áp dụng cho sản phẩm đó.</p>}
    {api && canReadProviders && <SourceContextBar
      allBalances={allBalances} balanceLabel={balanceLabel} balanceLoading={balanceLoading}
      onCloseBalances={onCloseBalances} onOpenBalances={onOpenBalances} onSync={onSync}
      provider={provider} providers={providers} showAllBalances={showAllBalances}
      syncing={syncing} canSync={canSync}
    />}
    <div className={s.filters} role="group" aria-label="Trạng thái sản phẩm">
      {filters.map(({id, key, label, icon: Icon, color}) =>
        <button type="button" key={id} aria-pressed={status === id} onClick={() => onStatus(id)}>
          <span style={{color}}><Icon size={18}/></span>
          <span>{label}<b>{counts ? counts[key].toLocaleString("vi-VN") : "—"}</b></span>
        </button>)}
    </div>
  </section>;
}
