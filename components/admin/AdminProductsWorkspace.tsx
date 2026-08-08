"use client";

import {
  AlertTriangle,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  Flame,
  LoaderCircle,
  PackageOpen,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { csrfHeader } from "@/lib/client/csrf";
import { moneyInputHint, parseMoneyInput } from "@/lib/money";
import { cn, formatCurrency, getStockStatusLabel } from "@/lib/utils";
import { normalizeWarrantyPolicy, WARRANTY_OPTIONS } from "@/lib/warranty";
import type { ProviderBalance } from "@/lib/services/provider-balances";
import type { Product, Provider } from "@/types";

type ViewMode = "ACTIVE" | "HIDDEN";
type StockFilter = "ALL" | "AVAILABLE" | "UNAVAILABLE";
type Toast = { tone: "success" | "error"; text: string };
type EditorState = { mode: "CREATE" } | { mode: "EDIT"; productId: string } | null;
type Draft = {
  compareAtPrice: string;
  description: string;
  name: string;
  sellPrice: string;
  supportLevel: string;
  warrantyPolicy: string;
};

function providerCode(product: Product) {
  return product.provider?.code ?? product.provider_product?.provider?.code ?? "UNKNOWN";
}

function providerName(product: Product) {
  return product.provider?.name ?? product.provider_product?.provider?.name ?? "Không rõ kho";
}

function providerColor(code: string) {
  const colors: Record<string, string> = {
    BLACKHATWORLD: "#64748b",
    CANBOSO: "#16a34a",
    GPT_GIA_RE: "#06b6d4",
    HATDE: "#f97316",
    HSOULZ: "#0284c7",
    HIT_MEOW: "#be123c",
    OWN_STORE: "#db2777",
    QUAN_CANBOSO: "#7c3aed",
    VH_CANBOSO: "#0f766e",
    SUMISTORE: "#eab308",
  };
  return colors[code] ?? "#64748b";
}

function syncStatusLabel(status?: string) {
  const labels: Record<string, string> = {
    NEVER: "Chưa đồng bộ",
    RUNNING: "Đang đồng bộ",
    SUCCESS: "Thành công",
    FAILED: "Có lỗi",
  };
  return status ? labels[status] ?? status : "Chưa có dữ liệu";
}

function providerBalanceLabel(balance: ProviderBalance) {
  const apiBalance = balance.amountText
    ?? (balance.amount !== undefined ? `${balance.amount} ${balance.currency ?? ""}`.trim() : "Chưa rõ");

  if (balance.code === "BLACKHATWORLD") {
    const vndBalance = balance.vndAmount !== undefined
      ? formatCurrency(balance.vndAmount)
      : "API chưa cung cấp";
    return `Ví API: ${apiBalance} · Ví VND: ${vndBalance}`;
  }

  return balance.vndAmount !== undefined ? formatCurrency(balance.vndAmount) : apiBalance;
}

function draftFromProduct(product: Product): Draft {
  return {
    compareAtPrice: product.compare_at_price ? String(product.compare_at_price) : "",
    description: product.description ?? "",
    name: product.name,
    sellPrice: product.sell_price ? String(product.sell_price) : "",
    supportLevel: product.support_level ?? "",
    warrantyPolicy: normalizeWarrantyPolicy(product.warranty_policy),
  };
}

const emptyDraft: Draft = {
  compareAtPrice: "",
  description: "",
  name: "",
  sellPrice: "",
  supportLevel: "STANDARD",
  warrantyPolicy: "Không bảo hành",
};

function textOrNull(value: string) {
  return value.trim() || null;
}

function rawText(product: Product, keys: string[]) {
  const raw = product.provider_product?.raw_data;
  if (!raw) return "";
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
    if (typeof value === "boolean") return value ? "Có" : "Không";
  }
  return "";
}

function StatusPill({ children, tone = "gray" }: { children: React.ReactNode; tone?: "green" | "gray" | "red" | "amber" }) {
  return (
    <span className={cn(
      "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset",
      tone === "green" && "bg-emerald-50 text-emerald-700 ring-emerald-200",
      tone === "amber" && "bg-amber-50 text-amber-800 ring-amber-200",
      tone === "red" && "bg-red-50 text-red-700 ring-red-200",
      tone === "gray" && "bg-slate-100 text-slate-600 ring-slate-200",
    )}>{children}</span>
  );
}

export function AdminProductsWorkspace({
  initialProvider = "ALL",
  products,
  providers,
}: {
  initialProvider?: string;
  products: Product[];
  providers: Provider[];
}) {
  const [localProducts, setLocalProducts] = useState(products);
  const [localProviders, setLocalProviders] = useState(providers);
  const [activeProvider, setActiveProvider] = useState(initialProvider || "ALL");
  const [viewMode, setViewMode] = useState<ViewMode>("ACTIVE");
  const [stockFilter, setStockFilter] = useState<StockFilter>("ALL");
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editor, setEditor] = useState<EditorState>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [visibleCount, setVisibleCount] = useState(40);
  const [bulkWarranty, setBulkWarranty] = useState("");
  const [syncingProvider, setSyncingProvider] = useState<string | null>(null);
  const [balances, setBalances] = useState<ProviderBalance[]>([]);
  const [loadingProductId, setLoadingProductId] = useState<string | null>(null);
  const balancesLoaded = useRef(false);
  const detailRequest = useRef(0);
  const autoSyncAttempts = useRef(new Map<string, number>());
  const requestedSyncProvider = useRef<string | null>(null);

  const providerOptions = useMemo(() => {
    const names = new Map(localProviders.map((provider) => [provider.code, provider.name]));
    names.set("OWN_STORE", "Kho của tôi");
    for (const product of localProducts) names.set(providerCode(product), providerName(product));
    return Array.from(names, ([code, name]) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name, "vi"));
  }, [localProducts, localProviders]);

  const providerProducts = useMemo(
    () => activeProvider === "ALL" ? localProducts : localProducts.filter((product) => providerCode(product) === activeProvider),
    [activeProvider, localProducts],
  );
  const activeCount = providerProducts.filter((product) => product.is_active).length;
  const hiddenCount = providerProducts.length - activeCount;
  const outOfStockCount = providerProducts.filter((product) => product.stock_status !== "AVAILABLE").length;
  const featuredCount = providerProducts.filter((product) => product.is_featured).length;
  const currentProvider = localProviders.find((provider) => provider.code === activeProvider);
  const currentProviderSyncStatus = currentProvider?.last_sync_status;
  const currentProviderSyncedAt = currentProvider?.last_synced_at;
  const currentBalance = balances.find((balance) => balance.code === activeProvider);

  const filteredProducts = useMemo(() => {
    const term = query.trim().toLowerCase();
    return providerProducts
      .filter((product) => (viewMode === "ACTIVE" ? product.is_active : !product.is_active))
      .filter((product) => stockFilter === "ALL" || (stockFilter === "AVAILABLE" ? product.stock_status === "AVAILABLE" : product.stock_status !== "AVAILABLE"))
      .filter((product) => !term || product.name.toLowerCase().includes(term) || product.slug.toLowerCase().includes(term) || providerName(product).toLowerCase().includes(term))
      .sort((a, b) => Number(b.is_featured) - Number(a.is_featured) || a.name.localeCompare(b.name, "vi"));
  }, [providerProducts, query, stockFilter, viewMode]);
  const visibleProducts = filteredProducts.slice(0, visibleCount);
  const editingProduct = editor?.mode === "EDIT" ? localProducts.find((product) => product.id === editor.productId) ?? null : null;
  const draftSellPrice = parseMoneyInput(draft.sellPrice);
  const draftComparePrice = parseMoneyInput(draft.compareAtPrice);
  const draftDiscount = draftSellPrice != null && draftComparePrice != null && draftComparePrice > draftSellPrice
    ? Math.round(((draftComparePrice - draftSellPrice) / draftComparePrice) * 100)
    : 0;

  function notify(next: Toast) {
    setToast(next);
    window.setTimeout(() => setToast((current) => current?.text === next.text ? null : current), 2800);
  }

  async function reloadProducts() {
    const response = await fetch("/api/admin/products", { cache: "no-store" });
    const payload = await response.json().catch(() => ({}));
    if (response.ok && Array.isArray(payload.data)) setLocalProducts(payload.data);
  }

  useEffect(() => {
    if (!editor) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy) setEditor(null); };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", onKeyDown); };
  }, [busy, editor]);

  useEffect(() => {
    if (activeProvider === "ALL" || activeProvider === "OWN_STORE" || balancesLoaded.current) return;
    fetch("/api/admin/providers?include_balances=true", { cache: "no-store" })
      .then((response) => response.json())
      .then((payload) => {
        if (Array.isArray(payload.balances)) {
          setBalances(payload.balances);
          balancesLoaded.current = true;
        }
      })
      .catch(() => undefined);
  }, [activeProvider]);

  useEffect(() => {
    if (activeProvider === "ALL" || activeProvider === "OWN_STORE") return;

    let cancelled = false;
    let pollTimer: number | undefined;
    const recentlySynced = currentProviderSyncStatus === "SUCCESS";

    const refreshSyncState = async () => {
      const response = await fetch("/api/admin/providers", { cache: "no-store" });
      const payload = await response.json().catch(() => ({}));
      if (cancelled || !response.ok || !Array.isArray(payload.data)) return;

      const nextProviders = payload.data as Provider[];
      setLocalProviders(nextProviders);
      const nextProvider = nextProviders.find((item) => item.code === activeProvider);
      if (nextProvider?.last_sync_status === "RUNNING") {
        pollTimer = window.setTimeout(() => { void refreshSyncState(); }, 3_000);
        return;
      }

      if (nextProvider?.last_sync_status === "SUCCESS") {
        await reloadProducts();
        if (requestedSyncProvider.current === activeProvider) {
          requestedSyncProvider.current = null;
          setSyncingProvider(null);
          notify({ tone: "success", text: nextProvider.last_sync_message ?? "Đồng bộ kho thành công" });
        }
      }
      if (nextProvider?.last_sync_status === "FAILED") {
        if (requestedSyncProvider.current === activeProvider) {
          requestedSyncProvider.current = null;
          setSyncingProvider(null);
        }
        notify({ tone: "error", text: nextProvider.last_sync_message ?? "Đồng bộ kho thất bại" });
      }
    };

    const queueAutomaticSync = async () => {
      if (currentProviderSyncStatus === "RUNNING") {
        void refreshSyncState();
        return;
      }
      if (recentlySynced) return;

      const lastAttempt = autoSyncAttempts.current.get(activeProvider) ?? 0;
      if (Date.now() - lastAttempt < 2 * 60_000) return;
      autoSyncAttempts.current.set(activeProvider, Date.now());
      setLocalProviders((current) => current.map((item) => item.code === activeProvider
        ? { ...item, last_sync_status: "RUNNING", last_sync_message: "Đang đồng bộ tự động" }
        : item));

      const response = await fetch("/api/admin/providers", {
        body: JSON.stringify({ provider_code: activeProvider }),
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        method: "POST",
      });
      if (cancelled) return;
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        notify({ tone: "error", text: payload.message ?? "Không thể bắt đầu đồng bộ kho" });
        return;
      }
      pollTimer = window.setTimeout(() => { void refreshSyncState(); }, 1_500);
    };

    void queueAutomaticSync();
    return () => { if (pollTimer) window.clearTimeout(pollTimer); cancelled = true; };
  }, [activeProvider, currentProviderSyncStatus, currentProviderSyncedAt]);

  function changeProvider(code: string) {
    setActiveProvider(code);
    setSelectedIds(new Set());
    setQuery("");
    setStockFilter("ALL");
    setVisibleCount(40);
  }

  useEffect(() => {
    const applyProviderFromUrl = () => {
      changeProvider(new URLSearchParams(window.location.search).get("provider") ?? "ALL");
    };
    const onProviderChange = (event: Event) => {
      changeProvider((event as CustomEvent<string>).detail || "ALL");
    };

    window.addEventListener("popstate", applyProviderFromUrl);
    window.addEventListener("admin-provider-change", onProviderChange);
    return () => {
      window.removeEventListener("popstate", applyProviderFromUrl);
      window.removeEventListener("admin-provider-change", onProviderChange);
    };
  }, []);

  function changeView(mode: ViewMode) {
    setViewMode(mode);
    setSelectedIds(new Set());
    setVisibleCount(40);
  }

  function changeStockFilter(filter: StockFilter) {
    setStockFilter(filter);
    setSelectedIds(new Set());
    setVisibleCount(40);
  }

  async function openEditor(product: Product) {
    setDraft(draftFromProduct(product));
    setEditor({ mode: "EDIT", productId: product.id });
    if (providerCode(product) === "OWN_STORE") return;

    const requestId = ++detailRequest.current;
    setLoadingProductId(product.id);
    try {
      const response = await fetch(`/api/admin/products?id=${encodeURIComponent(product.id)}`, { cache: "no-store" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.data) throw new Error(payload.message ?? "Không thể tải dữ liệu API của sản phẩm");
      if (detailRequest.current !== requestId) return;
      const detailedProduct = payload.data as Product;
      setLocalProducts((current) => current.map((item) => item.id === detailedProduct.id ? detailedProduct : item));
      setDraft(draftFromProduct(detailedProduct));
    } catch (error) {
      if (detailRequest.current === requestId) {
        notify({ tone: "error", text: error instanceof Error ? error.message : "Không thể tải chi tiết sản phẩm" });
      }
    } finally {
      if (detailRequest.current === requestId) setLoadingProductId(null);
    }
  }

  function openCreate() {
    setDraft(emptyDraft);
    setEditor({ mode: "CREATE" });
  }

  async function syncCurrentProvider() {
    if (activeProvider === "ALL" || activeProvider === "OWN_STORE" || syncingProvider) return;
    requestedSyncProvider.current = activeProvider;
    setSyncingProvider(activeProvider);
    setLocalProviders((current) => current.map((provider) => provider.code === activeProvider
      ? { ...provider, last_sync_status: "RUNNING", last_sync_message: "Đang đồng bộ theo yêu cầu" }
      : provider));

    const response = await fetch("/api/admin/providers", {
      body: JSON.stringify({ provider_code: activeProvider }),
      headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
      method: "POST",
    });
    const payload = await response.json().catch(() => ({}));
    if (response.ok && payload.ok) return;

    requestedSyncProvider.current = null;
    setSyncingProvider(null);
    setLocalProviders((current) => current.map((provider) => provider.code === activeProvider
      ? { ...provider, last_sync_status: "FAILED", last_sync_message: payload.message ?? "Không thể bắt đầu đồng bộ" }
      : provider));
    notify({ tone: "error", text: payload.message ?? "Không thể bắt đầu đồng bộ kho" });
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

  async function saveEditor() {
    const sellPrice = parseMoneyInput(draft.sellPrice);
    const compareAtPrice = draft.compareAtPrice.trim() ? parseMoneyInput(draft.compareAtPrice) : null;
    if (!draft.name.trim() || sellPrice == null) {
      notify({ tone: "error", text: "Tên và giá sản phẩm chưa hợp lệ" });
      return;
    }
    if (compareAtPrice != null && compareAtPrice <= sellPrice) {
      notify({ tone: "error", text: "Giá gốc phải lớn hơn giá bán shop" });
      return;
    }
    const common = {
      compare_at_price: compareAtPrice,
      description: textOrNull(draft.description),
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
    if (!response.ok || !payload.ok) {
      notify({ tone: "error", text: payload.message ?? "Không thể tạo sản phẩm" });
      return;
    }
    if (payload.data?.product) setLocalProducts((current) => [payload.data.product, ...current]);
    else await reloadProducts();
    setActiveProvider("OWN_STORE");
    setViewMode("ACTIVE");
    setEditor(null);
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

  async function bulkAction(action: "visibility" | "featured" | "warranty", value: boolean | string | null) {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    setBusy(true);
    const response = await fetch("/api/admin/products", {
      body: JSON.stringify({
        bulk_action: action,
        product_ids: ids,
        ...(action === "visibility" ? { bulk_is_active: value } : {}),
        ...(action === "featured" ? { bulk_is_featured: value } : {}),
        ...(action === "warranty" ? { bulk_warranty_policy: value || null } : {}),
      }),
      headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
      method: "PATCH",
    });
    const payload = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok || !payload.ok) return notify({ tone: "error", text: payload.message ?? "Không thể cập nhật hàng loạt" });
    setLocalProducts((current) => current.map((product) => !selectedIds.has(product.id) ? product : {
      ...product,
      ...(action === "visibility" ? { is_active: Boolean(value) } : {}),
      ...(action === "featured" ? { is_featured: Boolean(value) } : {}),
      ...(action === "warranty" ? { warranty_policy: value ? String(value) : null } : {}),
    }));
    setSelectedIds(new Set());
    notify({ tone: "success", text: `Đã cập nhật ${ids.length} sản phẩm` });
  }

  async function setWarehouseVisibility(isActive: boolean) {
    if (activeProvider === "ALL") return;
    if (!window.confirm(`${isActive ? "Hiện" : "Ẩn"} toàn bộ ${providerProducts.length} sản phẩm của kho này?`)) return;
    setBusy(true);
    const response = await fetch("/api/admin/products", {
      body: JSON.stringify({ bulk_is_active: isActive, bulk_provider_code: activeProvider }),
      headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
      method: "PATCH",
    });
    const payload = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok || !payload.ok) return notify({ tone: "error", text: payload.message ?? "Không thể cập nhật kho" });
    setLocalProducts((current) => current.map((product) => providerCode(product) === activeProvider ? { ...product, is_active: isActive } : product));
    notify({ tone: "success", text: `Đã ${isActive ? "hiện" : "ẩn"} toàn bộ kho` });
  }

  const allVisibleSelected = visibleProducts.length > 0 && visibleProducts.every((product) => selectedIds.has(product.id));

  return (
    <div className="space-y-4">
      {toast ? (
        <div className={cn("fixed right-5 top-5 z-[160] flex max-w-sm items-center gap-3 rounded-md px-4 py-3 text-sm font-semibold shadow-2xl ring-1", toast.tone === "success" ? "bg-emerald-600 text-white ring-emerald-500" : "bg-red-600 text-white ring-red-500")}>
          {toast.tone === "success" ? <Check size={17} /> : <AlertTriangle size={17} />}{toast.text}
        </div>
      ) : null}

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
        <div className="flex flex-col gap-4 p-5 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-slate-400"><PackageOpen size={15} /> Quản lý danh mục</div>
            <h2 className="mt-1 truncate text-xl font-bold text-ink">{activeProvider === "ALL" ? "Tất cả kho" : providerOptions.find((item) => item.code === activeProvider)?.name ?? activeProvider}</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <select className="h-11 min-w-52 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-ink outline-none focus:border-mint focus:ring-2 focus:ring-mint/20" onChange={(event) => changeProvider(event.target.value)} value={activeProvider}>
              <option value="ALL">Tất cả kho</option>
              {providerOptions.map((provider) => <option key={provider.code} value={provider.code}>{provider.name}</option>)}
            </select>
            {activeProvider !== "ALL" && activeProvider !== "OWN_STORE" ? (
              <Button
                disabled={Boolean(syncingProvider) || currentProvider?.last_sync_status === "RUNNING"}
                onClick={syncCurrentProvider}
                variant="secondary"
              >
                {syncingProvider === activeProvider || currentProvider?.last_sync_status === "RUNNING"
                  ? <LoaderCircle className="animate-spin" size={16} />
                  : <RefreshCw size={16} />}
                {syncingProvider === activeProvider || currentProvider?.last_sync_status === "RUNNING" ? "Đang đồng bộ..." : "Đồng bộ kho"}
              </Button>
            ) : null}
            <Button onClick={openCreate}><Plus size={16} /> Thêm sản phẩm</Button>
          </div>
        </div>

        <div className="grid grid-cols-2 border-y border-slate-200 bg-slate-50 md:grid-cols-4">
          {[
            [providerProducts.length, "Tổng sản phẩm"],
            [activeCount, "Đang hiển thị"],
            [featuredCount, "Bán chạy"],
            [outOfStockCount, "Lỗi / hết hàng"],
          ].map(([value, label], index) => (
            <div className={cn("px-5 py-3", index > 0 && "border-l border-slate-200")} key={String(label)}>
              <div className="text-xl font-bold text-ink">{value}</div><div className="mt-0.5 text-xs font-medium text-slate-500">{label}</div>
            </div>
          ))}
        </div>

        {activeProvider !== "ALL" ? (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-200 px-5 py-3 text-xs text-slate-600">
            <span className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: providerColor(activeProvider) }} /> Màu nhận diện kho</span>
            {activeProvider !== "OWN_STORE" ? <span>Đồng bộ: <strong>{syncStatusLabel(currentProvider?.last_sync_status)}</strong>{currentProvider?.last_synced_at ? ` · ${new Date(currentProvider.last_synced_at).toLocaleString("vi-VN")}` : ""}</span> : <span>Kho thủ công, không gọi API</span>}
            {currentBalance ? <span>Số dư: <strong>{providerBalanceLabel(currentBalance)}</strong></span> : null}
            <div className="ml-auto flex gap-2">
              <button className="font-semibold text-slate-600 hover:text-emerald-700" onClick={() => setWarehouseVisibility(true)} type="button">Hiện cả kho</button>
              <span className="text-slate-300">|</span>
              <button className="font-semibold text-slate-600 hover:text-red-600" onClick={() => setWarehouseVisibility(false)} type="button">Ẩn cả kho</button>
            </div>
          </div>
        ) : null}

        <div className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex w-fit rounded-md bg-slate-100 p-1">
            <button className={cn("inline-flex h-9 items-center gap-2 rounded px-3 text-sm font-semibold transition", viewMode === "ACTIVE" ? "bg-white text-ink shadow-sm" : "text-slate-500 hover:text-ink")} onClick={() => changeView("ACTIVE")} type="button"><Eye size={15} /> Đang hiện <span className="text-xs text-slate-400">{activeCount}</span></button>
            <button className={cn("inline-flex h-9 items-center gap-2 rounded px-3 text-sm font-semibold transition", viewMode === "HIDDEN" ? "bg-white text-ink shadow-sm" : "text-slate-500 hover:text-ink")} onClick={() => changeView("HIDDEN")} type="button"><EyeOff size={15} /> Đang ẩn <span className="text-xs text-slate-400">{hiddenCount}</span></button>
          </div>
          <select aria-label="Lọc theo tồn kho" className="h-11 rounded-md border border-slate-200 bg-white px-3 text-sm font-semibold text-ink outline-none focus:border-mint focus:ring-2 focus:ring-mint/20" onChange={(event) => changeStockFilter(event.target.value as StockFilter)} value={stockFilter}>
            <option value="ALL">Tất cả tồn kho</option>
            <option value="AVAILABLE">Còn hàng</option>
            <option value="UNAVAILABLE">Hết hàng / lỗi</option>
          </select>
          </div>
          <div className="relative w-full lg:max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <Input className="pl-9 pr-9" onChange={(event) => { setQuery(event.target.value); setVisibleCount(40); }} placeholder="Tìm theo tên hoặc mã sản phẩm" value={query} />
            {query ? <button aria-label="Xóa tìm kiếm" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-ink" onClick={() => setQuery("")} type="button"><X size={15} /></button> : null}
          </div>
        </div>
      </section>

      {selectedIds.size > 0 ? (
        <div className="sticky top-3 z-30 flex flex-wrap items-center gap-2 rounded-lg border border-slate-300 bg-ink px-4 py-3 text-white shadow-xl">
          <strong className="mr-2 text-sm">{selectedIds.size} đã chọn</strong>
          <button className="rounded px-3 py-2 text-xs font-semibold hover:bg-white/10" onClick={() => bulkAction("visibility", true)} type="button"><Eye className="mr-1.5 inline" size={14} />Hiện</button>
          <button className="rounded px-3 py-2 text-xs font-semibold hover:bg-white/10" onClick={() => bulkAction("visibility", false)} type="button"><EyeOff className="mr-1.5 inline" size={14} />Ẩn</button>
          <button className="rounded px-3 py-2 text-xs font-semibold hover:bg-white/10" onClick={() => bulkAction("featured", true)} type="button"><Flame className="mr-1.5 inline" size={14} />Bán chạy</button>
          <button className="rounded px-3 py-2 text-xs font-semibold hover:bg-white/10" onClick={() => bulkAction("featured", false)} type="button">Bỏ bán chạy</button>
          <select className="h-9 rounded border border-white/15 bg-white/10 px-2 text-xs text-white outline-none" onChange={(event) => setBulkWarranty(event.target.value)} value={bulkWarranty}><option className="text-ink" value="">Bỏ bảo hành</option>{WARRANTY_OPTIONS.map((option) => <option className="text-ink" key={option}>{option}</option>)}</select>
          <button className="rounded bg-white/10 px-3 py-2 text-xs font-semibold hover:bg-white/20" onClick={() => bulkAction("warranty", bulkWarranty)} type="button">Áp dụng</button>
          <button aria-label="Bỏ chọn" className="ml-auto grid h-8 w-8 place-items-center rounded hover:bg-white/10" onClick={() => setSelectedIds(new Set())} title="Bỏ chọn" type="button"><X size={16} /></button>
        </div>
      ) : null}

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
        <div className="table-scroll">
          <table className="w-full min-w-[980px] border-collapse text-left text-sm">
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr className="border-b border-slate-200">
                <th className="w-12 px-4 py-3"><input aria-label="Chọn tất cả hàng đang thấy" checked={allVisibleSelected} onChange={(event) => setSelectedIds((current) => { const next = new Set(current); for (const product of visibleProducts) { if (event.target.checked) next.add(product.id); else next.delete(product.id); } return next; })} type="checkbox" /></th>
                <th className="px-3 py-3 font-semibold">Sản phẩm</th>
                <th className="w-40 px-3 py-3 font-semibold">Giá</th>
                <th className="w-32 px-3 py-3 font-semibold">Tồn kho</th>
                <th className="w-36 px-3 py-3 font-semibold">Phân loại</th>
                <th className="w-32 px-3 py-3 text-right font-semibold">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {visibleProducts.map((product) => {
                const code = providerCode(product);
                return (
                  <tr className="provider-product-row group border-b border-slate-100 last:border-0 hover:bg-slate-50" key={product.id} style={{ "--provider-accent": providerColor(code) } as CSSProperties}>
                    <td className="px-4 py-3"><input aria-label={`Chọn ${product.name}`} checked={selectedIds.has(product.id)} onChange={(event) => setSelectedIds((current) => { const next = new Set(current); if (event.target.checked) next.add(product.id); else next.delete(product.id); return next; })} type="checkbox" /></td>
                    <td className="px-3 py-3">
                      <button className="block max-w-xl text-left" onClick={() => openEditor(product)} type="button">
                        <span className="line-clamp-1 font-semibold text-ink transition group-hover:text-emerald-700">{product.name}</span>
                        <span className="mt-1 flex items-center gap-2 text-xs text-slate-400"><span className="h-2 w-2 rounded-full" style={{ background: providerColor(code) }} />{activeProvider === "ALL" ? providerName(product) : product.slug}</span>
                      </button>
                    </td>
                    <td className="px-3 py-3"><div className="font-bold text-emerald-700">{formatCurrency(product.sell_price)}</div><div className="mt-0.5 text-xs text-slate-400">Vốn {formatCurrency(product.cost_price)}</div></td>
                    <td className="px-3 py-3"><StatusPill tone={product.stock_status === "AVAILABLE" ? "green" : "amber"}>{getStockStatusLabel(product.stock_status)}</StatusPill></td>
                    <td className="px-3 py-3"><div className="flex flex-wrap gap-1.5">{product.is_featured ? <StatusPill tone="red">Bán chạy</StatusPill> : null}<StatusPill tone={product.is_active ? "green" : "gray"}>{product.is_active ? "Đang hiện" : "Đang ẩn"}</StatusPill></div></td>
                    <td className="px-3 py-3"><div className="flex justify-end gap-1">
                      <button aria-label={product.is_active ? "Ẩn sản phẩm" : "Hiện sản phẩm"} className="grid h-9 w-9 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-ink" onClick={() => patchProduct(product, { is_active: !product.is_active }, product.is_active ? "Đã ẩn sản phẩm" : "Đã hiện sản phẩm")} title={product.is_active ? "Ẩn" : "Hiện"} type="button">{product.is_active ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                      <button aria-label="Đổi trạng thái bán chạy" className={cn("grid h-9 w-9 place-items-center rounded-md hover:bg-slate-100", product.is_featured ? "text-red-500" : "text-slate-400 hover:text-red-500")} onClick={() => patchProduct(product, { is_featured: !product.is_featured }, product.is_featured ? "Đã bỏ bán chạy" : "Đã gắn bán chạy")} title={product.is_featured ? "Bỏ bán chạy" : "Gắn bán chạy"} type="button"><Flame size={16} /></button>
                      <button aria-label="Chỉnh sửa" className="grid h-9 w-9 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-ink" onClick={() => openEditor(product)} title="Chỉnh sửa" type="button"><Pencil size={16} /></button>
                      {code === "OWN_STORE" ? <button aria-label="Xóa sản phẩm" className="grid h-9 w-9 place-items-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => deleteProduct(product)} title="Xóa" type="button"><Trash2 size={16} /></button> : null}
                    </div></td>
                  </tr>
                );
              })}
              {filteredProducts.length === 0 ? <tr><td className="px-6 py-16 text-center" colSpan={6}><PackageOpen className="mx-auto text-slate-300" size={36} /><p className="mt-3 font-semibold text-slate-600">Không có sản phẩm phù hợp</p><p className="mt-1 text-sm text-slate-400">Thử đổi trạng thái hiển thị hoặc từ khóa tìm kiếm.</p></td></tr> : null}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500"><span>Hiển thị {visibleProducts.length} / {filteredProducts.length}</span>{visibleProducts.length < filteredProducts.length ? <Button onClick={() => setVisibleCount((count) => count + 40)} variant="secondary">Xem thêm <ChevronRight size={15} /></Button> : null}</div>
      </section>

      {editor ? (
        <>
          <button aria-label="Đóng trình chỉnh sửa" className="fixed inset-0 z-[90] bg-slate-950/45 backdrop-blur-[2px]" onClick={() => !busy && setEditor(null)} type="button" />
          <aside aria-modal="true" className="fixed inset-y-0 right-0 z-[100] flex w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl" role="dialog">
            <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
              <div><p className="text-xs font-bold uppercase tracking-[0.14em] text-mint">{editor.mode === "CREATE" ? "Kho của tôi" : providerName(editingProduct!)}</p><h3 className="mt-1 text-xl font-bold text-ink">{editor.mode === "CREATE" ? "Tạo sản phẩm mới" : "Chỉnh sửa sản phẩm"}</h3></div>
              <button aria-label="Đóng" className="grid h-9 w-9 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-ink" disabled={busy} onClick={() => setEditor(null)} type="button"><X size={18} /></button>
            </header>
            <div className="flex-1 overflow-y-auto px-6 py-5">
              {editingProduct && providerCode(editingProduct) !== "OWN_STORE" ? (
                <details className="mb-6 overflow-hidden rounded-md border border-slate-200 bg-slate-50" open>
                  <summary className="cursor-pointer select-none border-b border-slate-200 px-4 py-3 text-sm font-bold text-ink">
                    Dữ liệu gốc từ API kho <span className="ml-2 text-xs font-normal text-slate-400">Chỉ đọc</span>
                    {loadingProductId === editingProduct.id ? <LoaderCircle className="ml-2 inline animate-spin text-slate-400" size={14} /> : null}
                  </summary>
                  <div className="grid gap-4 p-4 sm:grid-cols-2">
                    <label className="block sm:col-span-2"><span className="mb-1 block text-xs font-semibold text-slate-500">Tên sản phẩm gốc</span><Input disabled value={editingProduct.provider_product?.name ?? editingProduct.name} /></label>
                    <label className="block"><span className="mb-1 block text-xs font-semibold text-slate-500">Kho nguồn</span><Input disabled value={providerName(editingProduct)} /></label>
                    <label className="block"><span className="mb-1 block text-xs font-semibold text-slate-500">Giá vốn kho</span><Input disabled value={formatCurrency(editingProduct.cost_price)} /></label>
                    <label className="block"><span className="mb-1 block text-xs font-semibold text-slate-500">Tồn kho API</span><Input disabled value={rawText(editingProduct, ["stock", "available", "quantity"]) || getStockStatusLabel(editingProduct.stock_status)} /></label>
                    <label className="block"><span className="mb-1 block text-xs font-semibold text-slate-500">Danh mục API</span><Input disabled value={rawText(editingProduct, ["category_name", "category"]) || editingProduct.category || "Không có"} /></label>
                    <label className="block sm:col-span-2"><span className="mb-1 block text-xs font-semibold text-slate-500">Mã sản phẩm tại kho</span><Input className="font-mono text-xs" disabled value={editingProduct.external_product_id ?? "Không có"} /></label>
                    <label className="block sm:col-span-2"><span className="mb-1 block text-xs font-semibold text-slate-500">Mô tả gốc từ API</span><textarea className="min-h-24 w-full rounded-md border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-500" disabled value={rawText(editingProduct, ["description_raw", "description"]) || "API không cung cấp mô tả"} /></label>
                    <label className="block sm:col-span-2"><span className="mb-1 block text-xs font-semibold text-slate-500">Dữ liệu API đầy đủ</span><textarea className="min-h-40 w-full resize-y rounded-md border border-slate-200 bg-slate-100 px-3 py-2 font-mono text-xs text-slate-500" readOnly value={loadingProductId === editingProduct.id ? "Đang tải dữ liệu API..." : JSON.stringify(editingProduct.provider_product?.raw_data ?? {}, null, 2)} /></label>
                  </div>
                </details>
              ) : null}
              <div className="space-y-5">
                <label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Tên hiển thị</span><Input onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} value={draft.name} /></label>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Giá bán shop</span><Input inputMode="numeric" onChange={(event) => setDraft((current) => ({ ...current, sellPrice: event.target.value }))} placeholder="VD: 70k" value={draft.sellPrice} /></label>
                  <label className="block"><span className="mb-1.5 flex items-center justify-between gap-2 text-sm font-semibold text-ink"><span>Giá gốc <span className="font-normal text-slate-400">(tùy chọn)</span></span>{draftDiscount > 0 ? <span className="rounded bg-red-50 px-2 py-1 text-xs font-bold text-red-600">Giảm {draftDiscount}%</span> : null}</span><Input inputMode="numeric" onChange={(event) => setDraft((current) => ({ ...current, compareAtPrice: event.target.value }))} placeholder="Để trống nếu không giảm" value={draft.compareAtPrice} /></label>
                </div>
                <p className="-mt-3 text-xs text-slate-400">{moneyInputHint()}</p>
                <label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Chính sách bảo hành</span><select className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-ink outline-none focus:border-mint focus:ring-2 focus:ring-mint/20" onChange={(event) => setDraft((current) => ({ ...current, warrantyPolicy: event.target.value }))} value={draft.warrantyPolicy}><option value="">Không hiển thị</option>{WARRANTY_OPTIONS.map((option) => <option key={option}>{option}</option>)}</select></label>
                <label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Mức hỗ trợ</span><Input onChange={(event) => setDraft((current) => ({ ...current, supportLevel: event.target.value }))} placeholder="STANDARD / PREMIUM" value={draft.supportLevel} /></label>
                <label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Mô tả sản phẩm</span><textarea className="min-h-36 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-ink outline-none focus:border-mint focus:ring-2 focus:ring-mint/20" onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} placeholder="Thông tin khách cần biết trước khi mua..." value={draft.description} /></label>
              </div>
            </div>
            <footer className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4"><span className="text-xs text-slate-400">Các thay đổi chỉ áp dụng sau khi lưu.</span><div className="flex gap-2"><Button disabled={busy} onClick={() => setEditor(null)} variant="secondary">Hủy</Button><Button disabled={busy} onClick={saveEditor}>{busy ? <LoaderCircle className="animate-spin" size={16} /> : <Check size={16} />}{busy ? "Đang lưu..." : "Lưu thay đổi"}</Button></div></footer>
          </aside>
        </>
      ) : null}
    </div>
  );
}
