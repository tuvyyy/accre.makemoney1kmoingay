"use client";

import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clipboard,
  ExternalLink,
  Eye,
  EyeOff,
  LoaderCircle,
  MoreHorizontal,
  PackageOpen,
  PackagePlus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  WalletCards,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { csrfHeader } from "@/lib/client/csrf";
import { moneyInputHint, parseMoneyInput } from "@/lib/money";
import { cn, formatCurrency, getStockStatusLabel } from "@/lib/utils";
import { normalizeWarrantyPolicy, WARRANTY_OPTIONS } from "@/lib/warranty";
import type { Product, Provider } from "@/types";

type WorkspaceView = "SHOP" | "SOURCE";
type ShopFilter = "ACTIVE" | "ATTENTION" | "ALL" | "HIDDEN" | "OUT_OF_STOCK";
type SourceFilter = "ALL" | "AVAILABLE" | "RECENT";
type DrawerTab = "SOURCE" | "SHOP";
type Toast = { tone: "success" | "error"; text: string };
type EditorState = { mode: "CREATE" } | { mode: "EDIT"; productId: string } | null;
type ProviderBalance = {
  amount?: number;
  amountText?: string;
  code: string;
  currency?: string;
  message: string;
  name: string;
  status: "OK" | "ERROR" | "SKIPPED";
  vndAmount?: number;
};
type Draft = {
  compareAtPrice: string;
  description: string;
  isActive: boolean;
  name: string;
  sellPrice: string;
  supportLevel: string;
  warrantyPolicy: string;
};

const PAGE_SIZE = 40;

const emptyDraft: Draft = {
  compareAtPrice: "",
  description: "",
  isActive: true,
  name: "",
  sellPrice: "",
  supportLevel: "STANDARD",
  warrantyPolicy: "Không bảo hành",
};

function providerCode(product: Product) {
  return product.provider?.code ?? product.provider_product?.provider?.code ?? "UNKNOWN";
}

function providerName(product: Product) {
  return product.provider?.name ?? product.provider_product?.provider?.name ?? "Không rõ nguồn";
}

function draftFromProduct(product: Product): Draft {
  return {
    compareAtPrice: product.compare_at_price ? String(product.compare_at_price) : "",
    description: product.description ?? "",
    isActive: product.is_active,
    name: product.name,
    sellPrice: String(product.sell_price ?? ""),
    supportLevel: product.support_level ?? "",
    warrantyPolicy: normalizeWarrantyPolicy(product.warranty_policy),
  };
}

function textOrNull(value: string) {
  return value.trim() || null;
}

function hasKnownCost(product: Product | null | undefined) {
  return Boolean(product && product.cost_price_known !== false && product.cost_price != null);
}

function marginOf(sellPrice: number, costPrice: number) {
  return sellPrice > 0 ? ((sellPrice - costPrice) / sellPrice) * 100 : 0;
}

function formatDateTime(value?: string | null) {
  if (!value) return "Chưa có";
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString("vi-VN") : "Chưa có";
}

function stockPresentation(product: Product) {
  if (typeof product.stock_quantity === "number" && Number.isFinite(product.stock_quantity)) {
    return {
      primary: new Intl.NumberFormat("vi-VN").format(product.stock_quantity),
      secondary: product.stock_quantity <= 0 ? "Hết hàng" : null,
      tone: product.stock_quantity <= 0 ? "amber" as const : "default" as const,
    };
  }
  if (product.stock_known === false || product.stock_status === "UNKNOWN") {
    return { primary: "—", secondary: "Nguồn không cung cấp số lượng tồn kho.", tone: "muted" as const };
  }
  if (product.stock_status === "AVAILABLE") {
    return { primary: "Còn hàng", secondary: null, tone: "default" as const };
  }
  return { primary: getStockStatusLabel(product.stock_status), secondary: null, tone: "amber" as const };
}

function attentionReasons(product: Product, providers: Provider[]) {
  if (!product.is_active) return [];
  const reasons: string[] = [];
  const provider = providers.find((item) => item.code === providerCode(product));
  if (["OUT_OF_STOCK", "DISABLED"].includes(product.stock_status)) {
    reasons.push("Nguồn đã hết hàng hoặc khóa sản phẩm nhưng shop vẫn đang bán");
  }
  if (hasKnownCost(product) && Number(product.sell_price) <= Number(product.cost_price)) {
    reasons.push("Giá bán không cao hơn giá vốn");
  }
  if (!product.provider_product_id || !product.provider_id || !product.provider) {
    reasons.push("Mất liên kết với sản phẩm nguồn");
  }
  if (product.provider_product?.is_active === false) reasons.push("Sản phẩm nguồn không còn hoạt động");
  if (provider?.is_active === false) reasons.push("Nguồn hàng đang tắt");
  return reasons;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function readRawValue(raw: unknown, paths: string[][]) {
  for (const path of paths) {
    let current: unknown = raw;
    for (const key of path) {
      const record = asRecord(current);
      current = record?.[key];
      if (current === undefined || current === null) break;
    }
    if (typeof current === "string" && current.trim()) return current.trim();
    if (typeof current === "number" || typeof current === "boolean") return String(current);
  }
  return null;
}

function sourceDescription(product: Product) {
  return readRawValue(product.provider_product?.raw_data, [
    ["description_raw"], ["description"], ["details"], ["detail"], ["product_description"],
  ]);
}

function sourceWarranty(product: Product) {
  return readRawValue(product.provider_product?.raw_data, [
    ["warranty"], ["warranty_policy"], ["warrantyText"], ["warranty_text"], ["warranty_days"],
  ]);
}

function sourceCategory(product: Product) {
  return readRawValue(product.provider_product?.raw_data, [
    ["category_name"], ["category"], ["category", "name"], ["product_type"],
  ]);
}

function balanceText(balance?: ProviderBalance) {
  if (!balance) return "Đang tải…";
  if (balance.status === "ERROR") return "Không lấy được";
  if (balance.status === "SKIPPED") {
    return /thiếu|chưa cấu hình|đang tắt/iu.test(balance.message) ? "Chưa cấu hình" : "Không hỗ trợ";
  }
  if (typeof balance.vndAmount === "number") return formatCurrency(balance.vndAmount);
  if (balance.amountText) return balance.amountText;
  if (typeof balance.amount === "number") {
    return balance.currency === "VND" ? formatCurrency(balance.amount) : `${balance.amount.toLocaleString("vi-VN")} ${balance.currency ?? ""}`.trim();
  }
  return "Không lấy được";
}

function StatusPill({ children, tone = "gray" }: { children: React.ReactNode; tone?: "green" | "gray" | "red" | "amber" }) {
  return (
    <span className={cn(
      "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset",
      tone === "green" && "bg-emerald-50 text-emerald-700 ring-emerald-200",
      tone === "amber" && "bg-amber-50 text-amber-800 ring-amber-200",
      tone === "red" && "bg-red-50 text-red-700 ring-red-200",
      tone === "gray" && "bg-slate-100 text-slate-600 ring-slate-200",
    )}>{children}</span>
  );
}

function Pager({ page, pages, setPage }: { page: number; pages: number; setPage: (page: number) => void }) {
  return (
    <div className="flex items-center gap-2">
      <button aria-label="Trang trước" className="grid h-9 w-9 place-items-center rounded-md border border-slate-200 text-slate-500 disabled:opacity-40" disabled={page <= 1} onClick={() => setPage(page - 1)} type="button"><ChevronLeft size={16} /></button>
      <span className="min-w-24 text-center text-sm text-slate-500">Trang {page} / {pages}</span>
      <button aria-label="Trang sau" className="grid h-9 w-9 place-items-center rounded-md border border-slate-200 text-slate-500 disabled:opacity-40" disabled={page >= pages} onClick={() => setPage(page + 1)} type="button"><ChevronRight size={16} /></button>
    </div>
  );
}

function ReadOnlyField({ children, label, mono = false }: { children: React.ReactNode; label: string; mono?: boolean }) {
  return (
    <div className="min-h-[64px] border-b border-slate-200 py-3 last:border-b-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className={cn("mt-1.5 break-words text-sm leading-5 text-slate-700", mono && "font-mono text-xs")}>{children}</dd>
    </div>
  );
}

function SourceSelector({
  activeProvider,
  balances,
  onChange,
  options,
  showAll,
}: {
  activeProvider: string;
  balances: ProviderBalance[] | null;
  onChange: (code: string) => void;
  options: Array<{ code: string; name: string }>;
  showAll: boolean;
}) {
  const [search, setSearch] = useState("");
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const active = activeProvider === "ALL" ? { code: "ALL", name: "Tất cả nguồn" } : options.find((item) => item.code === activeProvider);
  const visible = options.filter((item) => item.name.toLocaleLowerCase("vi").includes(search.trim().toLocaleLowerCase("vi")));

  return (
    <details className="group relative" ref={detailsRef}>
      <summary className="flex h-11 min-w-52 cursor-pointer list-none items-center justify-between gap-3 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-ink hover:border-slate-400">
        <span className="truncate">{active?.name ?? "Chọn nguồn"}</span><ChevronDown className="text-slate-400 transition group-open:rotate-180" size={16} />
      </summary>
      <div className="absolute right-0 top-12 z-50 w-80 rounded-lg border border-slate-200 bg-white p-2 shadow-xl">
        <div className="relative mb-2"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} /><Input className="h-9 pl-9" onChange={(event) => setSearch(event.target.value)} placeholder="Tìm nguồn…" value={search} /></div>
        <div className="max-h-72 overflow-y-auto">
          {showAll ? <button className={cn("flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm", activeProvider === "ALL" ? "bg-slate-100 font-bold text-ink" : "text-slate-600 hover:bg-slate-50")} onClick={() => { onChange("ALL"); detailsRef.current?.removeAttribute("open"); }} type="button"><span>Tất cả nguồn</span><span className="text-xs text-slate-400">Tổng quan</span></button> : null}
          {visible.map((option) => {
            const balance = balances?.find((item) => item.code === option.code);
            return <button className={cn("flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm", activeProvider === option.code ? "bg-slate-100 font-bold text-ink" : "text-slate-600 hover:bg-slate-50")} key={option.code} onClick={() => { onChange(option.code); detailsRef.current?.removeAttribute("open"); }} type="button"><span className="truncate">{option.name}</span><span className="shrink-0 text-xs font-normal text-slate-400">{option.code === "OWN_STORE" ? "Không hỗ trợ số dư" : balanceText(balance)}</span></button>;
          })}
        </div>
      </div>
    </details>
  );
}

export function AdminProductsWorkspace({
  initialProvider = "ALL",
  initialView = "SHOP",
  products,
  providers,
}: {
  initialProvider?: string;
  initialView?: WorkspaceView;
  products: Product[];
  providers: Provider[];
}) {
  const initialSource = initialProvider !== "ALL" ? initialProvider : providers.find((provider) => provider.code !== "OWN_STORE")?.code ?? "ALL";
  const [localProducts, setLocalProducts] = useState(products);
  const [localProviders, setLocalProviders] = useState(providers);
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>(initialView);
  const [activeProvider, setActiveProvider] = useState(initialView === "SOURCE" ? initialSource : initialProvider);
  const [shopFilter, setShopFilter] = useState<ShopFilter>("ACTIVE");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("ALL");
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<EditorState>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("SHOP");
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [initialDraft, setInitialDraft] = useState<Draft>(emptyDraft);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [syncingProvider, setSyncingProvider] = useState<string | null>(null);
  const [loadingProductId, setLoadingProductId] = useState<string | null>(null);
  const [showRawData, setShowRawData] = useState(false);
  const [balances, setBalances] = useState<ProviderBalance[] | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(true);
  const detailRequest = useRef(0);

  const providerOptions = useMemo(() => {
    const map = new Map(localProviders.map((provider) => [provider.code, provider.name]));
    for (const product of localProducts) map.set(providerCode(product), providerName(product));
    return Array.from(map, ([code, name]) => ({ code, name })).filter((item) => item.code !== "UNKNOWN").sort((a, b) => a.name.localeCompare(b.name, "vi"));
  }, [localProducts, localProviders]);
  const sourceProviderOptions = providerOptions.filter((provider) => provider.code !== "OWN_STORE");
  const selectedProvider = localProviders.find((provider) => provider.code === activeProvider) ?? null;
  const selectedBalance = balances?.find((balance) => balance.code === activeProvider);

  const scopedProducts = useMemo(() => activeProvider === "ALL" ? localProducts : localProducts.filter((product) => providerCode(product) === activeProvider), [activeProvider, localProducts]);
  const counts = useMemo(() => ({
    all: scopedProducts.length,
    active: scopedProducts.filter((product) => product.is_active).length,
    attention: scopedProducts.filter((product) => attentionReasons(product, localProviders).length > 0).length,
    hidden: scopedProducts.filter((product) => !product.is_active).length,
    out: scopedProducts.filter((product) => product.stock_status === "OUT_OF_STOCK").length,
  }), [localProviders, scopedProducts]);

  const filteredShopProducts = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("vi");
    return scopedProducts
      .filter((product) => {
        if (shopFilter === "ACTIVE") return product.is_active;
        if (shopFilter === "HIDDEN") return !product.is_active;
        if (shopFilter === "OUT_OF_STOCK") return product.stock_status === "OUT_OF_STOCK";
        if (shopFilter === "ATTENTION") return attentionReasons(product, localProviders).length > 0;
        return true;
      })
      .filter((product) => !term || [product.name, product.slug, product.external_product_id, product.provider_product?.name].some((value) => value?.toLocaleLowerCase("vi").includes(term)))
      .sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.name.localeCompare(b.name, "vi"));
  }, [localProviders, query, scopedProducts, shopFilter]);

  const filteredSourceProducts = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("vi");
    const newestSourceUpdate = scopedProducts.reduce((latest, product) => {
      const timestamp = new Date(product.provider_product?.updated_at ?? product.updated_at).getTime();
      return Number.isFinite(timestamp) ? Math.max(latest, timestamp) : latest;
    }, 0);
    const recentLimit = newestSourceUpdate - 7 * 24 * 60 * 60 * 1000;
    return scopedProducts
      .filter((product) => sourceFilter !== "AVAILABLE" || product.stock_status === "AVAILABLE")
      .filter((product) => sourceFilter !== "RECENT" || new Date(product.provider_product?.updated_at ?? product.updated_at).getTime() >= recentLimit)
      .filter((product) => !term || [product.name, product.slug, product.external_product_id, product.provider_product?.name].some((value) => value?.toLocaleLowerCase("vi").includes(term)))
      .sort((a, b) => Number(a.is_active) - Number(b.is_active) || a.name.localeCompare(b.name, "vi"));
  }, [query, scopedProducts, sourceFilter]);

  const currentList = workspaceView === "SHOP" ? filteredShopProducts : filteredSourceProducts;
  const pages = Math.max(1, Math.ceil(currentList.length / PAGE_SIZE));
  const safePage = Math.min(page, pages);
  const visibleProducts = currentList.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const selectedProducts = localProducts.filter((product) => selectedIds.has(product.id));
  const editingProduct = editor?.mode === "EDIT" ? localProducts.find((product) => product.id === editor.productId) ?? null : null;
  const editingProvider = editingProduct ? localProviders.find((provider) => provider.code === providerCode(editingProduct)) : null;
  const draftSellPrice = parseMoneyInput(draft.sellPrice) ?? 0;
  const draftCostPrice = hasKnownCost(editingProduct) ? Number(editingProduct?.cost_price) : null;
  const draftProfit = draftCostPrice == null ? null : draftSellPrice - draftCostPrice;
  const draftMargin = draftCostPrice == null ? null : marginOf(draftSellPrice, draftCostPrice);
  const isDirty = JSON.stringify(draft) !== JSON.stringify(initialDraft);

  function notify(next: Toast) {
    setToast(next);
    window.setTimeout(() => setToast((current) => current?.text === next.text ? null : current), 3000);
  }

  function resetListState() {
    setPage(1);
    setQueryInput("");
    setQuery("");
    setSelectedIds(new Set());
  }

  function navigateView(view: WorkspaceView) {
    const nextProvider = view === "SOURCE" && (activeProvider === "ALL" || activeProvider === "OWN_STORE") ? initialSource : activeProvider;
    setWorkspaceView(view);
    setActiveProvider(nextProvider);
    setShopFilter("ACTIVE");
    setSourceFilter("ALL");
    resetListState();
    const params = new URLSearchParams();
    if (view === "SOURCE") params.set("view", "source");
    if (nextProvider !== "ALL") params.set("provider", nextProvider);
    window.history.pushState(null, "", `/admin/products${params.size ? `?${params}` : ""}`);
  }

  function changeProvider(code: string) {
    setActiveProvider(code);
    resetListState();
    const params = new URLSearchParams();
    if (workspaceView === "SOURCE") params.set("view", "source");
    if (code !== "ALL") params.set("provider", code);
    window.history.replaceState(null, "", `/admin/products${params.size ? `?${params}` : ""}`);
  }

  async function loadBalances(forceRefresh = false) {
    setBalanceLoading(true);
    try {
      const suffix = forceRefresh ? "&refresh_balances=true" : "";
      const response = await fetch(`/api/admin/providers?include_balances=true${suffix}`, { cache: "no-store" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message ?? "Không thể lấy số dư nguồn");
      if (Array.isArray(payload.data)) setLocalProviders(payload.data);
      if (Array.isArray(payload.balances)) setBalances(payload.balances);
    } catch (error) {
      if (forceRefresh) notify({ tone: "error", text: error instanceof Error ? error.message : "Không thể lấy số dư nguồn" });
    } finally {
      setBalanceLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(queryInput), 300);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/admin/providers?include_balances=true", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message ?? "Không thể lấy số dư nguồn");
        if (Array.isArray(payload.data)) setLocalProviders(payload.data);
        if (Array.isArray(payload.balances)) setBalances(payload.balances);
      })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === "AbortError")) console.warn("Could not load provider balances");
      })
      .finally(() => {
        if (!controller.signal.aborted) setBalanceLoading(false);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const view = params.get("view") === "source" ? "SOURCE" : "SHOP";
      setWorkspaceView(view);
      setActiveProvider(params.get("provider") ?? (view === "SOURCE" ? initialSource : "ALL"));
      resetListState();
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [initialSource]);

  useEffect(() => {
    if (!editor) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || busy) return;
      if (isDirty) setConfirmDiscard(true);
      else setEditor(null);
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", onKeyDown); };
  }, [busy, editor, isDirty]);

  async function reloadProducts() {
    const response = await fetch("/api/admin/products", { cache: "no-store" });
    const payload = await response.json().catch(() => ({}));
    if (response.ok && Array.isArray(payload.data)) setLocalProducts(payload.data);
  }

  async function refreshProviders() {
    const response = await fetch("/api/admin/providers", { cache: "no-store" });
    const payload = await response.json().catch(() => ({}));
    if (response.ok && Array.isArray(payload.data)) setLocalProviders(payload.data);
    return Array.isArray(payload.data) ? payload.data as Provider[] : [];
  }

  async function syncProvider(code = activeProvider) {
    if (code === "ALL" || code === "OWN_STORE" || syncingProvider) return;
    setSyncingProvider(code);
    const response = await fetch("/api/admin/providers", {
      body: JSON.stringify({ provider_code: code }),
      headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
      method: "POST",
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.ok) {
      setSyncingProvider(null);
      notify({ tone: "error", text: payload.message ?? `Không thể đồng bộ ${code}` });
      return;
    }
    for (let attempt = 0; attempt < 40; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 1500));
      const nextProviders = await refreshProviders();
      const next = nextProviders.find((provider) => provider.code === code);
      if (next?.last_sync_status === "SUCCESS") {
        await Promise.all([reloadProducts(), loadBalances(true)]);
        setSyncingProvider(null);
        notify({ tone: "success", text: next.last_sync_message ?? `Đã đồng bộ ${next.name}` });
        return;
      }
      if (next?.last_sync_status === "FAILED") {
        setSyncingProvider(null);
        notify({ tone: "error", text: next.last_sync_message ?? `Không thể đồng bộ ${next.name}` });
        return;
      }
    }
    setSyncingProvider(null);
    notify({ tone: "error", text: "Đồng bộ đang mất nhiều thời gian. Dữ liệu cũ vẫn được giữ nguyên." });
  }

  async function openEditor(product: Product, tab: DrawerTab = "SHOP") {
    const initial = draftFromProduct(product);
    setDraft(initial);
    setInitialDraft(initial);
    setDrawerTab(tab);
    setShowRawData(false);
    setConfirmDiscard(false);
    setEditor({ mode: "EDIT", productId: product.id });
    if (providerCode(product) === "OWN_STORE") return;
    const requestId = ++detailRequest.current;
    setLoadingProductId(product.id);
    try {
      const response = await fetch(`/api/admin/products?id=${encodeURIComponent(product.id)}`, { cache: "no-store" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.data) throw new Error(payload.message ?? "Không thể tải dữ liệu nguồn");
      if (detailRequest.current !== requestId) return;
      const detailed = payload.data as Product;
      const nextDraft = draftFromProduct(detailed);
      setLocalProducts((current) => current.map((item) => item.id === detailed.id ? detailed : item));
      setDraft(nextDraft);
      setInitialDraft(nextDraft);
    } catch (error) {
      if (detailRequest.current === requestId) notify({ tone: "error", text: error instanceof Error ? error.message : "Không thể tải chi tiết sản phẩm" });
    } finally {
      if (detailRequest.current === requestId) setLoadingProductId(null);
    }
  }

  function openCreate() {
    setDraft(emptyDraft);
    setInitialDraft(emptyDraft);
    setDrawerTab("SHOP");
    setShowRawData(false);
    setConfirmDiscard(false);
    setEditor({ mode: "CREATE" });
  }

  function requestCloseEditor() {
    if (busy) return;
    if (isDirty) setConfirmDiscard(true);
    else setEditor(null);
  }

  async function patchProduct(product: Product, patch: Record<string, unknown>, message: string, closeEditor = false) {
    setBusy(true);
    const response = await fetch("/api/admin/products", {
      body: JSON.stringify({ product_id: product.id, ...patch }),
      headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
      method: "PATCH",
    });
    const payload = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok || !payload.ok) {
      notify({ tone: "error", text: payload.message ?? "Không thể cập nhật sản phẩm" });
      return false;
    }
    setLocalProducts((current) => current.map((item) => item.id === product.id ? { ...item, ...patch } as Product : item));
    if (closeEditor) setEditor(null);
    notify({ tone: "success", text: message });
    return true;
  }

  async function addFromSource(product: Product) {
    const added = await patchProduct(product, { is_active: true }, `Đã thêm ${product.name} vào shop`);
    if (added) await openEditor({ ...product, is_active: true });
  }

  async function bulkVisibility(ids: string[], isActive: boolean, message: string) {
    if (!ids.length) return false;
    setBusy(true);
    const response = await fetch("/api/admin/products", {
      body: JSON.stringify({ bulk_action: "visibility", bulk_is_active: isActive, product_ids: ids }),
      headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
      method: "PATCH",
    });
    const payload = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok || !payload.ok) {
      notify({ tone: "error", text: payload.message ?? "Không thể cập nhật sản phẩm đã chọn" });
      return false;
    }
    const selected = new Set(ids);
    setLocalProducts((current) => current.map((product) => selected.has(product.id) ? { ...product, is_active: isActive } : product));
    setSelectedIds(new Set());
    notify({ tone: "success", text: message });
    return true;
  }

  async function saveEditor() {
    const sellPrice = parseMoneyInput(draft.sellPrice);
    const compareAtPrice = draft.compareAtPrice.trim() ? parseMoneyInput(draft.compareAtPrice) : null;
    if (!draft.name.trim() || sellPrice == null) return notify({ tone: "error", text: "Tên và giá sản phẩm chưa hợp lệ" });
    if (compareAtPrice != null && compareAtPrice <= sellPrice) return notify({ tone: "error", text: "Giá gốc phải lớn hơn giá bán" });
    const common = {
      compare_at_price: compareAtPrice,
      description: textOrNull(draft.description),
      is_active: draft.isActive,
      name: draft.name.trim(),
      sell_price: sellPrice,
      support_level: textOrNull(draft.supportLevel),
      warranty_policy: textOrNull(draft.warrantyPolicy),
    };
    if (editor?.mode === "EDIT" && editingProduct) {
      await patchProduct(editingProduct, common, `Đã lưu ${draft.name.trim()}`, true);
      return;
    }
    setBusy(true);
    const response = await fetch("/api/admin/products", {
      body: JSON.stringify(common),
      headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
      method: "POST",
    });
    const payload = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok || !payload.ok) return notify({ tone: "error", text: payload.message ?? "Không thể tạo sản phẩm" });
    if (payload.data?.product) setLocalProducts((current) => [payload.data.product, ...current]);
    else await reloadProducts();
    setEditor(null);
    setActiveProvider("OWN_STORE");
    setWorkspaceView("SHOP");
    setShopFilter("ACTIVE");
    notify({ tone: "success", text: "Đã tạo sản phẩm trong Kho của tôi" });
  }

  async function deleteProduct(product: Product) {
    if (!window.confirm(`Xóa vĩnh viễn “${product.name}”?`)) return;
    setBusy(true);
    const response = await fetch("/api/admin/products", {
      body: JSON.stringify({ product_id: product.id }),
      headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
      method: "DELETE",
    });
    const payload = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok || !payload.ok) return notify({ tone: "error", text: payload.message ?? "Không thể xóa sản phẩm" });
    setLocalProducts((current) => current.filter((item) => item.id !== product.id));
    notify({ tone: "success", text: "Đã xóa sản phẩm" });
  }

  const selectableVisibleProducts = workspaceView === "SOURCE" ? visibleProducts.filter((product) => !product.is_active) : visibleProducts;
  const allVisibleSelected = selectableVisibleProducts.length > 0 && selectableVisibleProducts.every((product) => selectedIds.has(product.id));
  const activeProviderSyncing = syncingProvider === activeProvider;
  const sourceStatus = selectedProvider?.last_sync_status ?? "NEVER";
  const sourceStatusTone = sourceStatus === "SUCCESS" ? "text-emerald-700" : sourceStatus === "FAILED" ? "text-red-700" : "text-slate-500";
  const sourceStatusLabel = sourceStatus === "SUCCESS" ? "Thành công" : sourceStatus === "FAILED" ? "Thất bại" : sourceStatus === "RUNNING" ? "Đang đồng bộ" : "Chưa đồng bộ";

  return (
    <div className="space-y-4">
      {toast ? <div className={cn("fixed right-5 top-5 z-[160] flex max-w-sm items-center gap-3 rounded-md px-4 py-3 text-sm font-semibold text-white shadow-2xl", toast.tone === "success" ? "bg-emerald-600" : "bg-red-600")}>{toast.tone === "success" ? <Check size={17} /> : <AlertTriangle size={17} />}{toast.text}</div> : null}

      <header className="flex flex-col gap-4 border-b border-slate-200 pb-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-ink">{workspaceView === "SHOP" ? "Sản phẩm" : "Thêm từ kho"}</h1>
          <p className="mt-1 text-sm text-slate-500">{workspaceView === "SHOP" ? "Quản lý sản phẩm, nguồn hàng và cấu hình bán." : "Chọn sản phẩm nguồn để đưa vào shop."}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SourceSelector activeProvider={activeProvider} balances={balances} onChange={changeProvider} options={workspaceView === "SHOP" ? providerOptions : sourceProviderOptions} showAll={workspaceView === "SHOP"} />
          <div className="relative min-w-64 flex-1 xl:w-80"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} /><Input className="pl-9 pr-9" onChange={(event) => { setQueryInput(event.target.value); setPage(1); }} placeholder="Tìm tên hoặc mã sản phẩm…" value={queryInput} />{queryInput ? <button aria-label="Xóa tìm kiếm" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-ink" onClick={() => { setQueryInput(""); setQuery(""); }} type="button"><X size={15} /></button> : null}</div>
          {workspaceView === "SHOP" ? <Button onClick={() => navigateView("SOURCE")}><PackagePlus size={16} /> Thêm từ kho</Button> : <Button onClick={openCreate}><Plus size={16} /> Tạo sản phẩm riêng</Button>}
        </div>
      </header>

      <section className="rounded-lg border border-slate-200 bg-white px-4 py-3">
        {activeProvider === "ALL" ? (
          <div className="flex min-h-12 flex-wrap items-center gap-x-6 gap-y-2">
            <div><p className="font-bold text-ink">Tất cả nguồn</p><p className="text-xs text-slate-500">{localProviders.filter((provider) => provider.is_active && provider.code !== "OWN_STORE").length} nguồn đang kết nối</p></div>
            <details className="relative ml-auto"><summary className="inline-flex h-9 cursor-pointer list-none items-center gap-2 rounded-md border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><WalletCards size={16} /> Xem số dư <ChevronDown size={14} /></summary><div className="absolute right-0 top-11 z-40 w-[min(380px,calc(100vw-2rem))] rounded-lg border border-slate-200 bg-white p-3 shadow-xl"><div className="mb-2 flex items-center justify-between"><strong className="text-sm text-ink">Tình trạng nguồn</strong><button className="text-xs font-semibold text-slate-500 hover:text-ink" disabled={balanceLoading} onClick={() => loadBalances(true)} type="button">{balanceLoading ? "Đang tải…" : "Làm mới"}</button></div><div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">{sourceProviderOptions.map((provider) => { const balance = balances?.find((item) => item.code === provider.code); return <div className="flex items-center justify-between gap-4 py-2.5" key={provider.code}><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-700">{provider.name}</p><p className="truncate text-xs text-slate-400">{balance?.message ?? "Đang tải số dư"}</p></div><span className={cn("shrink-0 text-sm font-bold", balance?.status === "ERROR" ? "text-red-600" : "text-slate-700")}>{balanceText(balance)}</span></div>; })}</div></div></details>
          </div>
        ) : (
          <div className="flex min-h-12 flex-wrap items-center gap-x-8 gap-y-3">
            <div className="min-w-40"><p className="font-bold text-ink">{selectedProvider?.name ?? providerOptions.find((item) => item.code === activeProvider)?.name ?? activeProvider}</p><p className="text-xs text-slate-400">Nguồn đang chọn</p></div>
            <div><p className="text-xs text-slate-400">Số dư ví</p><p className="mt-0.5 font-bold text-slate-700">{activeProvider === "OWN_STORE" ? "Không hỗ trợ" : balanceText(selectedBalance)}</p></div>
            <div><p className="text-xs text-slate-400">Đồng bộ</p><p className={cn("mt-0.5 text-sm font-semibold", sourceStatusTone)}>● {sourceStatusLabel}{selectedProvider?.last_synced_at ? ` · ${new Date(selectedProvider.last_synced_at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}` : ""}</p></div>
            <div><p className="text-xs text-slate-400">Sản phẩm đang bán</p><p className="mt-0.5 font-bold text-slate-700">{counts.active}</p></div>
            {selectedProvider?.last_sync_status === "FAILED" ? <p className="max-w-sm truncate text-xs font-medium text-red-600" title={selectedProvider.last_sync_message ?? undefined}>{selectedProvider.last_sync_message ?? "Đồng bộ thất bại"}</p> : null}
            {activeProvider !== "OWN_STORE" ? <Button className="ml-auto" disabled={Boolean(syncingProvider)} onClick={() => syncProvider()} variant="secondary">{activeProviderSyncing ? <LoaderCircle className="animate-spin" size={16} /> : <RefreshCw size={16} />}{activeProviderSyncing ? "Đang đồng bộ…" : sourceStatus === "FAILED" ? "Thử lại" : "Đồng bộ"}</Button> : null}
          </div>
        )}
      </section>

      {workspaceView === "SHOP" ? (
        <>
          <section className="flex flex-wrap items-center gap-2">
            <button className={cn("inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-semibold", shopFilter === "ACTIVE" ? "border-slate-800 bg-ink text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300")} onClick={() => { setShopFilter("ACTIVE"); setPage(1); }} type="button"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Đang bán <span className="text-xs opacity-65">{counts.active}</span></button>
            <button className={cn("inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-semibold", shopFilter === "ATTENTION" ? "border-amber-500 bg-amber-50 text-amber-900" : "border-amber-200 bg-white text-amber-800 hover:border-amber-300")} onClick={() => { setShopFilter("ATTENTION"); setPage(1); }} type="button"><CircleAlert size={14} /> Cần xử lý <span className="text-xs opacity-65">{counts.attention}</span></button>
            <span className="mx-1 h-6 w-px bg-slate-200" />
            <select aria-label="Bộ lọc phụ" className="h-9 rounded-md border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-500 outline-none focus:border-slate-400" onChange={(event) => { setShopFilter(event.target.value as ShopFilter); setPage(1); }} value={["ALL", "HIDDEN", "OUT_OF_STOCK"].includes(shopFilter) ? shopFilter : "ALL"}><option value="ALL">Tất cả ({counts.all})</option><option value="HIDDEN">Đang ẩn ({counts.hidden})</option><option value="OUT_OF_STOCK">Hết hàng ({counts.out})</option></select>
          </section>

          {selectedIds.size > 0 ? <div className="sticky top-3 z-30 flex flex-wrap items-center gap-2 rounded-lg border border-slate-700 bg-ink px-4 py-3 text-white shadow-xl"><strong className="mr-2 text-sm">{selectedIds.size} đã chọn</strong><button className="rounded px-3 py-2 text-xs font-semibold hover:bg-white/10" onClick={() => bulkVisibility(Array.from(selectedIds), true, `Đã hiện ${selectedIds.size} sản phẩm`)} type="button"><Eye className="mr-1.5 inline" size={14} />Hiện</button><button className="rounded px-3 py-2 text-xs font-semibold hover:bg-white/10" onClick={() => bulkVisibility(Array.from(selectedIds), false, `Đã ẩn ${selectedIds.size} sản phẩm`)} type="button"><EyeOff className="mr-1.5 inline" size={14} />Ẩn</button><button aria-label="Bỏ chọn" className="ml-auto grid h-8 w-8 place-items-center rounded hover:bg-white/10" onClick={() => setSelectedIds(new Set())} type="button"><X size={16} /></button></div> : null}

          <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="overflow-x-auto"><table className="w-full min-w-[1080px] border-collapse text-left text-sm"><thead className="h-[42px] bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr className="border-b border-slate-200"><th className="w-12 px-4"><input aria-label="Chọn tất cả hàng đang thấy" checked={allVisibleSelected} onChange={(event) => setSelectedIds((current) => { const next = new Set(current); for (const product of visibleProducts) { if (event.target.checked) next.add(product.id); else next.delete(product.id); } return next; })} type="checkbox" /></th><th className="min-w-72 px-3">Sản phẩm</th><th className="w-40 px-3">Nguồn</th><th className="w-48 px-3">Giá</th><th className="w-28 px-3">Lãi</th><th className="w-28 px-3">Kho</th><th className="w-36 px-3">Trạng thái</th><th className="w-44 px-3 text-right">Thao tác</th></tr></thead>
              <tbody>{visibleProducts.map((product) => { const reasons = attentionReasons(product, localProviders); const knownCost = hasKnownCost(product); const profit = knownCost ? Number(product.sell_price) - Number(product.cost_price) : null; const margin = knownCost ? marginOf(Number(product.sell_price), Number(product.cost_price)) : null; const stock = stockPresentation(product); return <tr className="group h-16 border-b border-slate-100 last:border-0 hover:bg-slate-50/80" key={product.id}><td className="px-4 py-2"><input aria-label={`Chọn ${product.name}`} checked={selectedIds.has(product.id)} onChange={(event) => setSelectedIds((current) => { const next = new Set(current); if (event.target.checked) next.add(product.id); else next.delete(product.id); return next; })} type="checkbox" /></td><td className="px-3 py-2"><button className="block max-w-md text-left" onClick={() => openEditor(product)} title={`${product.name}\n${product.slug}`} type="button"><span className="line-clamp-2 text-sm font-semibold leading-5 text-ink group-hover:text-emerald-700">{product.name}</span><span className="mt-0.5 block max-w-80 truncate font-mono text-[11px] text-slate-400">{product.slug}</span></button></td><td className="px-3 py-2 text-sm font-medium text-slate-700">{providerName(product)}</td><td className="px-3 py-2"><div className="flex items-baseline gap-2"><span className="text-xs text-slate-400" title={knownCost ? "Giá vốn nguồn" : "Chưa có giá vốn"}>{knownCost ? formatCurrency(product.cost_price) : "—"}</span><span className="text-slate-300">→</span><strong className="text-sm text-ink">{formatCurrency(product.sell_price)}</strong></div></td><td className="px-3 py-2">{profit == null ? <span className="text-slate-400" title="Chưa có giá vốn">—</span> : <><div className={cn("text-sm font-bold", profit > 0 ? "text-emerald-700" : "text-red-600")}>{profit >= 0 ? "+" : ""}{formatCurrency(profit)}</div><div className="text-[11px] text-slate-400">{margin?.toFixed(1)}%</div></>}</td><td className="px-3 py-2"><div className={cn("text-sm font-semibold", stock.tone === "amber" ? "text-amber-700" : stock.tone === "muted" ? "text-slate-400" : "text-slate-700")} title={stock.secondary ?? undefined}>{stock.primary}</div>{stock.secondary && stock.primary !== "—" ? <div className="text-[11px] text-amber-600">{stock.secondary}</div> : null}</td><td className="px-3 py-2">{reasons.length ? <span title={reasons.join(" · ")}><StatusPill tone="red"><CircleAlert size={12} /> Cần xử lý</StatusPill></span> : product.is_active ? <StatusPill tone="green">Đang bán</StatusPill> : <StatusPill>Đang ẩn</StatusPill>}</td><td className="px-3 py-2"><div className="flex justify-end gap-1"><button className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={() => openEditor(product)} type="button"><Pencil size={14} /> Chỉnh sửa</button><details className="relative"><summary aria-label="Thêm thao tác" className="grid h-9 w-9 cursor-pointer list-none place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-ink"><MoreHorizontal size={17} /></summary><div className="absolute right-0 top-10 z-20 w-52 rounded-md border border-slate-200 bg-white p-1 shadow-xl"><a className="flex w-full items-center gap-2 rounded px-3 py-2 text-sm text-slate-700 hover:bg-slate-50" href={`/product/${product.slug}`} target="_blank"><ExternalLink size={15} /> Xem trên shop</a><button className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50" onClick={() => patchProduct(product, { is_active: !product.is_active }, product.is_active ? "Đã ẩn sản phẩm" : "Đã đưa sản phẩm lên bán")} type="button">{product.is_active ? <EyeOff size={15} /> : <Eye size={15} />}{product.is_active ? "Ẩn sản phẩm" : "Đưa lên bán"}</button>{providerCode(product) !== "OWN_STORE" ? <><button className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50" onClick={() => syncProvider(providerCode(product))} type="button"><RefreshCw size={15} /> Đồng bộ nguồn</button><button className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50" onClick={() => openEditor(product, "SOURCE")} type="button"><PackageOpen size={15} /> Xem sản phẩm nguồn</button><button className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50" onClick={() => patchProduct(product, { is_active: false }, "Đã xóa sản phẩm khỏi shop")} type="button"><Trash2 size={15} /> Xóa khỏi shop</button></> : <button className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50" onClick={() => deleteProduct(product)} type="button"><Trash2 size={15} /> Xóa sản phẩm</button>}</div></details></div></td></tr>; })}{visibleProducts.length === 0 ? <tr><td className="px-6 py-20 text-center" colSpan={8}><PackageOpen className="mx-auto text-slate-300" size={38} /><p className="mt-3 font-semibold text-slate-700">{shopFilter === "ACTIVE" ? "Chưa có sản phẩm đang bán từ nguồn này." : "Không có sản phẩm phù hợp"}</p><p className="mt-1 text-sm text-slate-400">Thử đổi nguồn, bộ lọc hoặc từ khóa tìm kiếm.</p>{shopFilter === "ACTIVE" ? <Button className="mt-5" onClick={() => navigateView("SOURCE")}><PackagePlus size={16} /> Thêm từ kho</Button> : null}</td></tr> : null}</tbody></table></div>
            <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3"><span className="text-sm text-slate-500">Hiển thị {visibleProducts.length} / {currentList.length}</span><Pager page={safePage} pages={pages} setPage={setPage} /></div>
          </section>
        </>
      ) : (
        <>
          <section className="flex flex-wrap gap-2">{(["ALL", "AVAILABLE", "RECENT"] as SourceFilter[]).map((value) => <button className={cn("h-9 rounded-md border px-3 text-sm font-semibold", sourceFilter === value ? "border-slate-800 bg-ink text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300")} key={value} onClick={() => { setSourceFilter(value); setPage(1); }} type="button">{value === "ALL" ? "Tất cả" : value === "AVAILABLE" ? "Còn hàng" : "Mới cập nhật"}</button>)}</section>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
            <section className="overflow-hidden rounded-lg border border-slate-200 bg-white"><div className="overflow-x-auto"><table className="w-full min-w-[760px] border-collapse text-left text-sm"><thead className="h-[42px] bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr className="border-b border-slate-200"><th className="w-12 px-4"><input aria-label="Chọn tất cả hàng đang thấy" checked={allVisibleSelected} onChange={(event) => setSelectedIds((current) => { const next = new Set(current); for (const product of visibleProducts.filter((item) => !item.is_active)) { if (event.target.checked) next.add(product.id); else next.delete(product.id); } return next; })} type="checkbox" /></th><th className="min-w-80 px-3">Sản phẩm nguồn</th><th className="w-32 px-3">Giá vốn</th><th className="w-28 px-3">Kho</th><th className="w-36 px-3 text-right">Hành động</th></tr></thead><tbody>{visibleProducts.map((product) => { const stock = stockPresentation(product); return <tr className="h-16 border-b border-slate-100 last:border-0 hover:bg-slate-50/80" key={product.id}><td className="px-4 py-2"><input aria-label={`Chọn ${product.name}`} checked={selectedIds.has(product.id)} disabled={product.is_active} onChange={(event) => setSelectedIds((current) => { const next = new Set(current); if (event.target.checked) next.add(product.id); else next.delete(product.id); return next; })} type="checkbox" /></td><td className="px-3 py-2"><button className="block max-w-xl text-left" onClick={() => openEditor(product, "SOURCE")} title={product.provider_product?.name ?? product.name} type="button"><span className="line-clamp-2 text-sm font-semibold leading-5 text-ink hover:text-emerald-700">{product.provider_product?.name ?? product.name}</span><span className="mt-0.5 block max-w-96 truncate font-mono text-[11px] text-slate-400">{product.external_product_id ?? product.slug}</span></button></td><td className="px-3 py-2 font-semibold text-slate-700">{hasKnownCost(product) ? formatCurrency(product.cost_price) : "—"}</td><td className="px-3 py-2"><span className={cn("font-semibold", stock.tone === "amber" ? "text-amber-700" : stock.tone === "muted" ? "text-slate-400" : "text-slate-700")} title={stock.secondary ?? undefined}>{stock.primary}</span></td><td className="px-3 py-2 text-right">{product.is_active ? <StatusPill tone="green"><Check size={12} /> Đã thêm</StatusPill> : <button className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 px-3 text-sm font-semibold text-ink hover:border-emerald-500 hover:text-emerald-700" disabled={busy} onClick={() => addFromSource(product)} type="button"><Plus size={15} /> Thêm</button>}</td></tr>; })}{visibleProducts.length === 0 ? <tr><td className="px-6 py-20 text-center" colSpan={5}><PackageOpen className="mx-auto text-slate-300" size={38} /><p className="mt-3 font-semibold text-slate-700">Không có sản phẩm nguồn phù hợp</p><p className="mt-1 text-sm text-slate-400">Thử đổi kho, bộ lọc hoặc từ khóa tìm kiếm.</p></td></tr> : null}</tbody></table></div><div className="flex items-center justify-between border-t border-slate-200 px-4 py-3"><span className="text-sm text-slate-500">Hiển thị {visibleProducts.length} / {currentList.length}</span><Pager page={safePage} pages={pages} setPage={setPage} /></div></section>
            <aside className="h-fit rounded-lg border border-slate-200 bg-white p-4 xl:sticky xl:top-4"><div className="flex items-center justify-between"><h2 className="font-bold text-ink">Đã chọn ({selectedProducts.length})</h2>{selectedProducts.length ? <button className="text-xs font-semibold text-slate-500 hover:text-ink" onClick={() => setSelectedIds(new Set())} type="button">Bỏ chọn</button> : null}</div><div className="mt-3 max-h-[420px] space-y-2 overflow-y-auto">{selectedProducts.map((product) => <div className="rounded-md border border-slate-200 p-3" key={product.id}><div className="flex items-start gap-2"><div className="min-w-0 flex-1"><p className="line-clamp-2 text-sm font-semibold text-ink">{product.provider_product?.name ?? product.name}</p><p className="mt-1 text-xs text-slate-500">{hasKnownCost(product) ? formatCurrency(product.cost_price) : "Chưa có giá vốn"} · Kho {stockPresentation(product).primary}</p></div><button aria-label={`Bỏ ${product.name}`} className="text-slate-400 hover:text-red-600" onClick={() => setSelectedIds((current) => { const next = new Set(current); next.delete(product.id); return next; })} type="button"><X size={15} /></button></div></div>)}{!selectedProducts.length ? <div className="rounded-md border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-400">Chọn sản phẩm trong danh sách để thêm nhanh vào shop.</div> : null}</div><Button className="mt-4 w-full" disabled={!selectedProducts.length || busy} onClick={() => bulkVisibility(selectedProducts.map((product) => product.id), true, `Đã thêm ${selectedProducts.length} sản phẩm vào shop`)}>{busy ? <LoaderCircle className="animate-spin" size={16} /> : <PackagePlus size={16} />} Thêm {selectedProducts.length} sản phẩm</Button><Button className="mt-2 w-full" onClick={() => navigateView("SHOP")} variant="secondary"><ChevronLeft size={16} /> Về danh sách</Button></aside>
          </div>
        </>
      )}

      {editor ? <><button aria-label="Đóng trình chỉnh sửa" className="fixed inset-0 z-[90] bg-slate-950/45" onClick={requestCloseEditor} type="button" /><aside aria-modal="true" className="fixed inset-y-0 right-0 z-[100] flex w-full flex-col border-l border-slate-200 bg-white shadow-2xl xl:w-[min(960px,58vw)]" role="dialog"><header className="shrink-0 border-b border-slate-200 bg-white px-5 py-4 sm:px-6"><div className="flex items-start justify-between gap-4"><div><p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-600">{editor.mode === "CREATE" ? "Kho của tôi" : "Cấu hình sản phẩm"}</p><h3 className="mt-1 text-xl font-bold text-ink">{editor.mode === "CREATE" ? "Tạo sản phẩm riêng" : "Chỉnh sửa sản phẩm"}</h3></div><button aria-label="Đóng" className="grid h-9 w-9 place-items-center rounded-md text-slate-500 hover:bg-slate-100" disabled={busy} onClick={requestCloseEditor} type="button"><X size={18} /></button></div>{editingProduct ? <div className="mt-4 grid gap-3 rounded-md border border-slate-200 bg-slate-50 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_repeat(3,minmax(90px,auto))]"><div className="min-w-0"><p className="truncate text-sm font-bold text-ink" title={editingProduct.name}>{editingProduct.name}</p><p className="mt-1 truncate font-mono text-[11px] text-slate-400">{editingProduct.slug}</p></div><div><span className="block text-[11px] text-slate-400">Nguồn</span><strong className="mt-1 block truncate text-sm text-slate-700">{providerName(editingProduct)}</strong></div><div><span className="block text-[11px] text-slate-400">Giá vốn</span><strong className="mt-1 block text-sm text-slate-700">{hasKnownCost(editingProduct) ? formatCurrency(editingProduct.cost_price) : "—"}</strong></div><div><span className="block text-[11px] text-slate-400">Tồn nguồn</span><strong className="mt-1 block text-sm text-slate-700">{stockPresentation(editingProduct).primary}</strong></div></div> : null}</header>
        {editingProduct && providerCode(editingProduct) !== "OWN_STORE" ? <div className="grid shrink-0 grid-cols-2 border-b border-slate-200 xl:hidden"><button className={cn("h-11 text-sm font-bold", drawerTab === "SOURCE" ? "border-b-2 border-ink text-ink" : "text-slate-400")} onClick={() => setDrawerTab("SOURCE")} type="button">Nguồn API</button><button className={cn("h-11 text-sm font-bold", drawerTab === "SHOP" ? "border-b-2 border-ink text-ink" : "text-slate-400")} onClick={() => setDrawerTab("SHOP")} type="button">Cấu hình shop</button></div> : null}
        <div className="min-h-0 flex-1 overflow-y-auto">{editingProduct && providerCode(editingProduct) !== "OWN_STORE" ? <div className="grid min-h-full xl:grid-cols-2"><section className={cn("bg-slate-50 px-5 py-5 sm:px-6 xl:block", drawerTab !== "SOURCE" && "hidden")}><div className="mb-3 flex items-center justify-between"><div><h4 className="text-sm font-bold text-ink">Nguồn API</h4><p className="mt-0.5 text-xs text-slate-400">Thông tin kho cung cấp</p></div><StatusPill>Chỉ đọc</StatusPill></div><dl><ReadOnlyField label="Nguồn">{providerName(editingProduct)}</ReadOnlyField><ReadOnlyField label="Tên sản phẩm nguồn">{editingProduct.provider_product?.name ?? "Không có tên từ nguồn"}</ReadOnlyField><ReadOnlyField label="Product ID" mono>{editingProduct.external_product_id ?? "Không có"}</ReadOnlyField><ReadOnlyField label="Giá vốn">{hasKnownCost(editingProduct) ? formatCurrency(editingProduct.cost_price) : <span className="text-slate-400">Chưa có giá vốn</span>}</ReadOnlyField><ReadOnlyField label="Tồn kho"><span title={stockPresentation(editingProduct).secondary ?? undefined}>{stockPresentation(editingProduct).primary}</span></ReadOnlyField><ReadOnlyField label="Danh mục nguồn">{sourceCategory(editingProduct) ?? <span className="text-slate-400">Không cung cấp</span>}</ReadOnlyField><ReadOnlyField label="Bảo hành nguồn">{sourceWarranty(editingProduct) ?? <span className="text-slate-400">Không cung cấp</span>}</ReadOnlyField><ReadOnlyField label="Mô tả nguồn">{sourceDescription(editingProduct) ?? <span className="text-slate-400">Không có mô tả từ nguồn.</span>}</ReadOnlyField><ReadOnlyField label="Sync lần cuối">{formatDateTime(editingProvider?.last_synced_at)}</ReadOnlyField></dl><details className="mt-5 overflow-hidden rounded-md border border-slate-200 bg-white" open={showRawData} onToggle={(event) => setShowRawData(event.currentTarget.open)}><summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-bold text-ink">Dữ liệu API kỹ thuật <ChevronDown size={15} /></summary><div className="border-t border-slate-200 p-3"><div className="mb-2 flex justify-end"><button className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-ink" onClick={() => navigator.clipboard.writeText(JSON.stringify(editingProduct.provider_product?.raw_data ?? {}, null, 2)).then(() => notify({ tone: "success", text: "Đã sao chép JSON" })).catch(() => notify({ tone: "error", text: "Không thể sao chép JSON" }))} type="button"><Clipboard size={13} /> Copy JSON</button></div><pre className="max-h-60 overflow-auto rounded-md bg-slate-900 p-4 text-xs text-slate-100">{loadingProductId === editingProduct.id ? "Đang tải…" : JSON.stringify(editingProduct.provider_product?.raw_data ?? {}, null, 2)}</pre></div></details></section>
          <section className={cn("border-l border-slate-200 bg-white px-5 py-5 sm:px-6 xl:block", drawerTab !== "SHOP" && "hidden")}><div className="mb-4 flex items-center justify-between"><div><h4 className="text-sm font-bold text-ink">Cấu hình shop</h4><p className="mt-0.5 text-xs text-slate-400">Nội dung khách sẽ thấy</p></div><StatusPill tone="green">Có thể chỉnh sửa</StatusPill></div>{attentionReasons(editingProduct, localProviders).map((reason) => <div className="mb-3 flex gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900" key={reason}><CircleAlert className="mt-0.5 shrink-0" size={15} />{reason}</div>)}<ShopEditorFields draft={draft} draftCostPrice={draftCostPrice} draftMargin={draftMargin} draftProfit={draftProfit} onChange={setDraft} /></section></div> : <section className="mx-auto max-w-2xl px-5 py-6 sm:px-6"><ShopEditorFields draft={draft} draftCostPrice={draftCostPrice} draftMargin={draftMargin} draftProfit={draftProfit} onChange={setDraft} /></section>}</div>
        <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4 sm:px-6"><span className="hidden text-xs text-slate-400 sm:block">Thay đổi chỉ áp dụng sau khi lưu.</span><div className="ml-auto flex gap-2"><Button disabled={busy} onClick={requestCloseEditor} variant="secondary">Hủy</Button><Button disabled={busy || !isDirty} onClick={saveEditor}>{busy ? <LoaderCircle className="animate-spin" size={16} /> : <Check size={16} />}{busy ? "Đang lưu…" : "Lưu thay đổi"}</Button></div></footer></aside></> : null}

      {confirmDiscard ? <div className="fixed inset-0 z-[180] grid place-items-center bg-slate-950/40 p-4"><div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-5 shadow-2xl"><h3 className="font-bold text-ink">Bạn có thay đổi chưa lưu</h3><p className="mt-2 text-sm text-slate-500">Tiếp tục chỉnh sửa hoặc bỏ các thay đổi vừa nhập.</p><div className="mt-5 flex justify-end gap-2"><Button onClick={() => setConfirmDiscard(false)} variant="secondary">Tiếp tục chỉnh</Button><Button onClick={() => { setConfirmDiscard(false); setEditor(null); }}>Bỏ thay đổi</Button></div></div></div> : null}
    </div>
  );
}

function ShopEditorFields({
  draft,
  draftCostPrice,
  draftMargin,
  draftProfit,
  onChange,
}: {
  draft: Draft;
  draftCostPrice: number | null;
  draftMargin: number | null;
  draftProfit: number | null;
  onChange: React.Dispatch<React.SetStateAction<Draft>>;
}) {
  return <div className="space-y-5"><label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Tên hiển thị</span><Input onChange={(event) => onChange((current) => ({ ...current, name: event.target.value }))} value={draft.name} /></label><label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Giá bán</span><Input inputMode="numeric" onChange={(event) => onChange((current) => ({ ...current, sellPrice: event.target.value }))} placeholder="VD: 70k" value={draft.sellPrice} />{draftCostPrice == null ? <span className="mt-1.5 block text-xs text-slate-400">Chưa có giá vốn để tính lợi nhuận.</span> : <span className={cn("mt-1.5 block text-xs font-semibold", (draftProfit ?? 0) > 0 ? "text-emerald-700" : "text-red-600")}>Vốn {formatCurrency(draftCostPrice)} → Bán {formatCurrency(parseMoneyInput(draft.sellPrice) ?? 0)} · Lãi {(draftProfit ?? 0) >= 0 ? "+" : ""}{formatCurrency(draftProfit ?? 0)} · {draftMargin?.toFixed(1)}%</span>}</label><label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Trạng thái</span><select className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-ink outline-none focus:border-emerald-500" onChange={(event) => onChange((current) => ({ ...current, isActive: event.target.value === "ACTIVE" }))} value={draft.isActive ? "ACTIVE" : "HIDDEN"}><option value="ACTIVE">● Đang bán</option><option value="HIDDEN">Đang ẩn</option></select></label><label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Giá gốc so sánh <span className="font-normal text-slate-400">(tùy chọn)</span></span><Input inputMode="numeric" onChange={(event) => onChange((current) => ({ ...current, compareAtPrice: event.target.value }))} placeholder="Để trống nếu không giảm giá" value={draft.compareAtPrice} /><span className="mt-1 block text-xs text-slate-400">{moneyInputHint()}</span></label><div className="border-t border-slate-200 pt-5"><h5 className="mb-4 text-xs font-bold uppercase tracking-[0.14em] text-slate-400">Chính sách bán</h5><div className="space-y-5"><label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Bảo hành</span><select className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-ink outline-none focus:border-emerald-500" onChange={(event) => onChange((current) => ({ ...current, warrantyPolicy: event.target.value }))} value={draft.warrantyPolicy}><option value="">Không hiển thị</option>{WARRANTY_OPTIONS.map((option) => <option key={option}>{option}</option>)}</select></label><label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Mức hỗ trợ</span><Input onChange={(event) => onChange((current) => ({ ...current, supportLevel: event.target.value }))} placeholder="STANDARD / PREMIUM" value={draft.supportLevel} /></label></div></div><div className="border-t border-slate-200 pt-5"><label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Mô tả shop</span><textarea className="min-h-36 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-ink outline-none focus:border-emerald-500" onChange={(event) => onChange((current) => ({ ...current, description: event.target.value }))} placeholder="Thông tin khách cần biết trước khi mua…" value={draft.description} /></label></div></div>;
}
