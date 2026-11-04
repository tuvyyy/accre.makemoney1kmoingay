"use client";

import { AlertTriangle, Check, Database, LoaderCircle, Package, Plus, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { OwnProductsSection } from "@/components/admin/products/OwnProductsSection";
import { ProductEditorDrawer } from "@/components/admin/products/ProductEditorDrawer";
import { ProductInventoryManager } from "@/components/admin/products/ProductInventoryManager";
import { ProductsTable } from "@/components/admin/products/ProductsTable";
import { ProductsToolbar } from "@/components/admin/products/ProductsToolbar";
import { Button } from "@/components/ui/Button";
import { csrfHeader } from "@/lib/client/csrf";
import {
  fetchAdminProductList,
  invalidateAdminProductListCache,
  readAdminProductListCache,
  updateAdminProductListCaches,
  writeAdminProductListCache,
} from "@/lib/client/admin-product-list-cache";
import { cn, formatCurrency } from "@/lib/utils";
import type { AdminProductListResult, AdminProductListStatus, AdminProductView, Product } from "@/types/products";
import type { Provider } from "@/types/providers";

type Toast = { tone: "success" | "error"; text: string };
type Editor = { mode: "CREATE" } | { mode: "EDIT"; product: Product; tab: "SHOP" | "SOURCE" } | null;
type ProviderBalance = { amount?: number; amountText?: string; code: string; currency?: string; message: string; name: string; status: "OK" | "ERROR" | "SKIPPED"; vndAmount?: number };

const PAGE_SIZE = 40;

function listKey(view: AdminProductView, provider: string, status: AdminProductListStatus, query: string, page: number) {
  return [view, provider, status, query.trim().toLocaleLowerCase("vi"), page].join("|");
}

function listUrl(view: AdminProductView, provider: string, status: AdminProductListStatus, query: string, page: number) {
  const params = new URLSearchParams({ page: String(page), page_size: String(PAGE_SIZE), status, view });
  if (provider !== "ALL") params.set("provider_code", provider);
  if (query.trim()) params.set("q", query.trim());
  return `/api/admin/products?${params}`;
}

function balanceText(balance: ProviderBalance | null, loading: boolean) {
  if (loading) return "Đang lấy số dư…";
  if (!balance) return "Chưa lấy số dư";
  if (balance.status === "ERROR") return "Không lấy được số dư";
  if (balance.status === "SKIPPED") return balance.message;
  if (typeof balance.vndAmount === "number") return formatCurrency(balance.vndAmount);
  if (balance.amountText) return balance.amountText;
  return typeof balance.amount === "number" ? `${balance.amount.toLocaleString("vi-VN")} ${balance.currency ?? ""}`.trim() : balance.message;
}

export function AdminProductsWorkspace({
  initialData,
  initialProvider = "OWN_STORE",
  initialQuery = "",
  initialStatus = "ALL",
  providers,
}: {
  initialData: AdminProductListResult;
  initialProvider?: string;
  initialQuery?: string;
  initialStatus?: AdminProductListStatus;
  providers: Provider[];
}) {
  const view: AdminProductView = "SHOP";
  const normalizedInitialProvider = ["API_B", "MANUAL", "ALL"].includes(initialProvider.trim().toUpperCase())
    ? "API_ONLY"
    : initialProvider.trim().toUpperCase() === "OWN_STORE"
      ? "OWN_STORE"
      : initialProvider;
  const [data, setData] = useState(initialData);
  const [provider, setProvider] = useState(normalizedInitialProvider);
  const [lastApiProvider, setLastApiProvider] = useState(
    normalizedInitialProvider !== "OWN_STORE" ? normalizedInitialProvider : "API_ONLY",
  );
  const [status, setStatus] = useState<AdminProductListStatus>(initialStatus);
  const [queryInput, setQueryInput] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery);
  const [page, setPage] = useState(initialData.page);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editor, setEditor] = useState<Editor>(null);
  const [inventoryTarget, setInventoryTarget] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const [revalidating, setRevalidating] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [balance, setBalance] = useState<ProviderBalance | null>(null);
  const [balanceLabels, setBalanceLabels] = useState<Record<string, string | undefined>>({});
  const [balanceLoading, setBalanceLoading] = useState(
    !["ALL", "API_ONLY", "OWN_STORE"].includes(normalizedInitialProvider),
  );
  const [allBalances, setAllBalances] = useState<ProviderBalance[] | null>(null);
  const [showAllBalances, setShowAllBalances] = useState(false);
  const initialKey = useRef(listKey(view, normalizedInitialProvider, initialStatus, initialQuery, initialData.page));
  const currentKey = listKey(view, provider, status, query, page);
  const isOwnTab = provider === "OWN_STORE";

  const notify = useCallback((tone: "success" | "error", text: string) => {
    setToast({ tone, text });
    window.setTimeout(() => setToast((current) => current?.text === text ? null : current), 3200);
  }, []);

  const loadCurrent = useCallback(async (force = false) => {
    const key = listKey(view, provider, status, query, page);
    const cached = readAdminProductListCache(key);
    if (cached && !force) {
      setData(cached.value);
    }
    setRevalidating(true);
    try {
      const next = await fetchAdminProductList(key, listUrl(view, provider, status, query, page));
      setData(next);
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Không thể tải sản phẩm");
    } finally {
      setRevalidating(false);
    }
  }, [notify, page, provider, query, status, view]);

  const refreshProviderBalance = useCallback(async (code: string, force = false, signal?: AbortSignal) => {
    if (["ALL", "API_ONLY", "OWN_STORE"].includes(code)) {
      return;
    }
    try {
      const params = new URLSearchParams({ include_balance: "true", provider_code: code });
      if (force) params.set("refresh_balances", "true");
      const response = await fetch(`/api/admin/providers?${params}`, { cache: "no-store", signal });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message ?? "Không thể lấy số dư");
      if (!signal?.aborted) {
        const nextBalance = payload.balance as ProviderBalance | null ?? null;
        setBalance(nextBalance);
        if (nextBalance) setBalanceLabels((current) => ({ ...current, [code]: balanceText(nextBalance, false) }));
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setBalance(null);
    } finally {
      if (!signal?.aborted) setBalanceLoading(false);
    }
  }, []);

  useEffect(() => {
    writeAdminProductListCache(initialKey.current, initialData);
  }, [initialData]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(queryInput);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  useEffect(() => {
    if (currentKey === initialKey.current) {
      initialKey.current = "";
      return;
    }
    void loadCurrent();
  }, [currentKey, loadCurrent]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (provider === "OWN_STORE") {
      params.set("tab", "own");
      if (status !== "ALL") params.set("status", status.toLowerCase());
    } else {
      if (provider !== "API_ONLY" && provider !== "ALL") params.set("provider", provider);
      else params.set("provider", "API_ONLY");
      if (status !== "ACTIVE") params.set("status", status.toLowerCase());
    }
    if (query) params.set("q", query);
    if (page > 1) params.set("page", String(page));
    window.history.replaceState(null, "", `/admin/products${params.size ? `?${params}` : ""}`);
  }, [page, provider, query, status]);

  useEffect(() => {
    if (["ALL", "API_ONLY", "OWN_STORE"].includes(provider)) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ include_balance: "true", provider_code: provider });
    void fetch(`/api/admin/providers?${params}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message ?? "Không thể lấy số dư");
        if (!controller.signal.aborted) {
          const nextBalance = payload.balance as ProviderBalance | null ?? null;
          setBalance(nextBalance);
          if (nextBalance) setBalanceLabels((current) => ({ ...current, [provider]: balanceText(nextBalance, false) }));
        }
      })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === "AbortError")) setBalance(null);
      })
      .finally(() => { if (!controller.signal.aborted) setBalanceLoading(false); });
    return () => controller.abort();
  }, [provider]);

  function changeProvider(next: string) {
    setProvider(next);
    if (next !== "OWN_STORE") {
      setLastApiProvider(next);
    }
    if (["ALL", "API_ONLY", "OWN_STORE"].includes(next)) setBalance(null);
    setBalanceLoading(!["ALL", "API_ONLY", "OWN_STORE"].includes(next));
    setPage(1);
    setSelectedIds(new Set());
  }

  function switchTab(target: "OWN" | "API") {
    if (target === "OWN") {
      setProvider("OWN_STORE");
      setStatus("ALL");
      setBalance(null);
      setBalanceLoading(false);
    } else {
      const nextApi = lastApiProvider === "OWN_STORE" ? "API_ONLY" : lastApiProvider;
      setProvider(nextApi);
      setStatus("ACTIVE");
      setBalanceLoading(!["ALL", "API_ONLY", "OWN_STORE"].includes(nextApi));
    }
    setPage(1);
    setSelectedIds(new Set());
  }

  function optimisticProduct(productId: string, patch: Partial<Product>) {
    const previous = data;
    const update = (value: AdminProductListResult): AdminProductListResult => ({
      ...value,
      items: value.items.map((item) => item.id === productId ? { ...item, ...patch } : item),
    });
    setData(update);
    updateAdminProductListCaches(update);
    return previous;
  }

  async function patchProduct(product: Product, patch: Record<string, unknown>, message: string) {
    const previous = optimisticProduct(product.id, patch as Partial<Product>);
    setBusyIds((current) => new Set(current).add(product.id));
    try {
      const response = await fetch("/api/admin/products", { body: JSON.stringify({ product_id: product.id, ...patch }), headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") }, method: "PATCH" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) throw new Error(payload.message ?? "Không thể cập nhật sản phẩm");
      invalidateAdminProductListCache();
      notify("success", message);
      void loadCurrent(true);
      return true;
    } catch (error) {
      setData(previous);
      notify("error", error instanceof Error ? error.message : "Không thể cập nhật sản phẩm");
      return false;
    } finally {
      setBusyIds((current) => { const next = new Set(current); next.delete(product.id); return next; });
    }
  }

  async function openQuickInventory(product: Product) {
    if (product.fulfillment_mode !== "LOCAL_INVENTORY") {
      const ok = await patchProduct(
        product,
        { fulfillment_mode: "LOCAL_INVENTORY" },
        `Đã bật chế độ Kho tự động cho ${product.name}`,
      );
      if (!ok) return;
      setInventoryTarget({ ...product, fulfillment_mode: "LOCAL_INVENTORY" });
      return;
    }
    setInventoryTarget(product);
  }

  async function bulkVisibility(ids: string[], active: boolean) {
    if (!ids.length) return;
    const previous = data;
    const idSet = new Set(ids);
    setData((current) => ({ ...current, items: current.items.map((item) => idSet.has(item.id) ? { ...item, is_active: active } : item) }));
    setBusyIds(idSet);
    try {
      const response = await fetch("/api/admin/products", { body: JSON.stringify({ bulk_action: "visibility", bulk_is_active: active, product_ids: ids }), headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") }, method: "PATCH" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) throw new Error(payload.message ?? "Không thể cập nhật sản phẩm đã chọn");
      setSelectedIds(new Set());
      invalidateAdminProductListCache();
      notify("success", `Đã cập nhật ${ids.length} sản phẩm`);
      void loadCurrent(true);
    } catch (error) {
      setData(previous);
      notify("error", error instanceof Error ? error.message : "Không thể cập nhật sản phẩm đã chọn");
    } finally {
      setBusyIds(new Set());
    }
  }

  async function confirmDeleteProduct(product: Product) {
    setBusyIds((current) => new Set(current).add(product.id));
    try {
      const response = await fetch("/api/admin/products", { body: JSON.stringify({ product_id: product.id }), headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") }, method: "DELETE" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) throw new Error(payload.message ?? "Không thể xóa sản phẩm");
      setDeleteTarget(null);
      setData((current) => ({ ...current, items: current.items.filter((item) => item.id !== product.id), total: Math.max(0, current.total - 1) }));
      invalidateAdminProductListCache();
      notify("success", "Đã xóa sản phẩm");
      void loadCurrent(true);
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Không thể xóa sản phẩm");
    } finally {
      setBusyIds((current) => { const next = new Set(current); next.delete(product.id); return next; });
    }
  }

  async function syncProvider(code = provider) {
    if (["ALL", "API_ONLY", "OWN_STORE"].includes(code) || syncing) return;
    setSyncing(code);
    try {
      const response = await fetch("/api/admin/providers", { body: JSON.stringify({ provider_code: code }), headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") }, method: "POST" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) throw new Error(payload.message ?? `Không thể đồng bộ ${code}`);
      for (let attempt = 0; attempt < (code === "ROBOTICVN" ? 120 : 40); attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
        const poll = await fetch(`/api/admin/providers?provider_code=${encodeURIComponent(code)}`, { cache: "no-store" });
        const polled = await poll.json().catch(() => ({}));
        const current = Array.isArray(polled.data) ? polled.data[0] as Provider | undefined : undefined;
        if (current?.last_sync_status === "SUCCESS") {
          invalidateAdminProductListCache();
          setBalanceLoading(true);
          await Promise.all([loadCurrent(true), refreshProviderBalance(code, true)]);
          notify("success", current.last_sync_message ?? `Đã đồng bộ ${current.name}`);
          return;
        }
        if (current?.last_sync_status === "FAILED") throw new Error(current.last_sync_message ?? `Không thể đồng bộ ${current.name}`);
      }
      throw new Error("Đồng bộ mất nhiều thời gian. Dữ liệu cũ vẫn được giữ nguyên.");
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Không thể đồng bộ nguồn");
    } finally {
      setSyncing(null);
    }
  }

  async function openAllBalances() {
    setShowAllBalances(true);
    if (allBalances) return;
    try {
      const response = await fetch("/api/admin/providers?include_balances=true", { cache: "no-store" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message ?? "Không thể lấy số dư các nguồn");
      const nextBalances = Array.isArray(payload.balances) ? payload.balances as ProviderBalance[] : [];
      setAllBalances(nextBalances);
      setBalanceLabels((current) => Object.fromEntries([
        ...Object.entries(current),
        ...nextBalances.map((item) => [item.code, balanceText(item, false)]),
      ]));
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Không thể lấy số dư các nguồn");
    }
  }

  const selectable = data.items;
  const allBalanceViews = allBalances ? providers.map((source) => {
    const item = allBalances.find((candidate) => candidate.code === source.code);
    return item ? {
      code: item.code,
      label: balanceText(item, false),
      message: item.message,
      name: item.name,
      status: item.status,
    } : {
      code: source.code,
      label: "—",
      message: source.type === "MANUAL" ? "Kho thủ công" : "Không hỗ trợ số dư",
      name: source.name,
      status: "SKIPPED" as const,
    };
  }) : null;

  return <div className="space-y-3">
    {toast ? <div className={cn("fixed right-5 top-5 z-[160] flex max-w-sm items-center gap-3 rounded-md px-4 py-3 text-sm font-semibold text-white shadow-2xl", toast.tone === "success" ? "bg-emerald-600" : "bg-red-600")}>{toast.tone === "success" ? <Check size={17} /> : <AlertTriangle size={17} />}{toast.text}</div> : null}

    {/* Top Workspace Switcher: Sản phẩm của tôi vs Sản phẩm nguồn API */}
    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="grid w-full grid-cols-2 gap-1.5 rounded-xl border border-slate-200/90 bg-slate-100/90 p-1.5 shadow-2xs sm:w-auto sm:min-w-[460px] md:min-w-[560px]">
        <button
          type="button"
          onClick={() => switchTab("OWN")}
          className={cn(
            "inline-flex h-10 items-center justify-center gap-2 rounded-lg px-5 text-sm font-bold transition-all cursor-pointer",
            isOwnTab
              ? "bg-emerald-600 text-white shadow-sm ring-1 ring-emerald-500"
              : "text-slate-600 hover:text-ink hover:bg-slate-200/70",
          )}
        >
          <Package className={cn("h-4 w-4", isOwnTab ? "text-white" : "text-slate-500")} />
          <span>Sản phẩm của tôi</span>
        </button>

        <button
          type="button"
          onClick={() => switchTab("API")}
          className={cn(
            "inline-flex h-10 items-center justify-center gap-2 rounded-lg px-5 text-sm font-bold transition-all cursor-pointer",
            !isOwnTab
              ? "bg-blue-600 text-white shadow-sm ring-1 ring-blue-500"
              : "text-slate-600 hover:text-ink hover:bg-slate-200/70",
          )}
        >
          <Database className={cn("h-4 w-4", !isOwnTab ? "text-white" : "text-slate-500")} />
          <span>Sản phẩm nguồn API</span>
        </button>
      </div>

      <Button
        className="h-10 shrink-0 gap-2 rounded-xl bg-navy px-4 text-xs font-bold text-white shadow-sm hover:bg-navy/90"
        onClick={() => setEditor({ mode: "CREATE" })}
      >
        <Plus size={16} />
        <span>Tạo sản phẩm mới</span>
      </Button>
    </div>

    {isOwnTab ? (
      <OwnProductsSection
        busyIds={busyIds}
        data={data}
        onCreate={() => setEditor({ mode: "CREATE" })}
        onDelete={(item) => setDeleteTarget(item)}
        onEdit={(item) => setEditor({ mode: "EDIT", product: item, tab: "SHOP" })}
        onFeatured={(item) =>
          void patchProduct(
            item,
            { is_featured: !item.is_featured },
            item.is_featured ? "Đã bỏ đánh dấu bán chạy" : "Đã đánh dấu bán chạy",
          )
        }
        onManageInventory={(item) => void openQuickInventory(item)}
        onPage={setPage}
        onQuery={setQueryInput}
        onStatus={(next) => {
          setStatus(next);
          setPage(1);
        }}
        onVisibility={(item) =>
          void patchProduct(
            item,
            { is_active: !item.is_active },
            item.is_active ? "Đã ẩn sản phẩm" : "Đã mở bán sản phẩm",
          )
        }
        query={queryInput}
        revalidating={revalidating}
        status={status}
      />
    ) : (
      <>
        <ProductsToolbar allBalances={allBalanceViews} balanceLabel={balanceText(balance, false)} balanceLabels={balanceLabels} balanceLoading={balanceLoading} counts={data.counts} onCloseBalances={() => setShowAllBalances(false)} onCreate={() => setEditor({ mode: "CREATE" })} onOpenBalances={() => void openAllBalances()} onProvider={changeProvider} onQuery={setQueryInput} onStatus={(next) => { setStatus(next); setPage(1); setSelectedIds(new Set()); }} onSync={() => void syncProvider()} provider={provider} providers={providers} query={queryInput} revalidating={revalidating} showAllBalances={showAllBalances} status={status} syncing={syncing === provider} />

        {selectedIds.size ? <section className="sticky top-3 z-20 flex flex-wrap items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-3 shadow-lg shadow-slate-900/5"><strong className="mr-2 text-sm text-ink">Đã chọn {selectedIds.size} sản phẩm</strong><Button className="h-9" disabled={busyIds.size > 0} onClick={() => void bulkVisibility(Array.from(selectedIds), true)}>Hiện trên shop</Button><Button className="h-9" disabled={busyIds.size > 0} onClick={() => void bulkVisibility(Array.from(selectedIds), false)} variant="secondary">Ẩn khỏi shop</Button><button className="ml-auto h-9 px-2 text-sm font-semibold text-slate-500 hover:text-ink" onClick={() => setSelectedIds(new Set())} type="button">Bỏ chọn</button></section> : null}

        <ProductsTable busyIds={busyIds} data={data} onAdd={(item) => void patchProduct(item, { is_active: true }, `Đã thêm ${item.name} vào shop`).then((ok) => { if (ok) setEditor({ mode: "EDIT", product: { ...item, is_active: true }, tab: "SHOP" }); })} onDelete={(item) => setDeleteTarget(item)} onEdit={(item, tab = "SHOP") => setEditor({ mode: "EDIT", product: item, tab })} onFeatured={(item) => void patchProduct(item, { is_featured: !item.is_featured }, item.is_featured ? "Đã bỏ bán chạy" : "Đã đánh dấu bán chạy")} onPage={setPage} onSelect={(item, selected) => setSelectedIds((current) => { const next = new Set(current); if (selected) next.add(item.id); else next.delete(item.id); return next; })} onSelectAll={(selected) => setSelectedIds(selected ? new Set(selectable.map((item) => item.id)) : new Set())} onSync={(code) => void syncProvider(code)} onVisibility={(item) => void patchProduct(item, { is_active: !item.is_active }, item.is_active ? "Đã ẩn sản phẩm" : "Đã đưa sản phẩm lên bán")} selectedIds={selectedIds} view={view} />
      </>
    )}

    {deleteTarget ? (
      <div className="fixed inset-0 z-[120] grid place-items-center bg-slate-950/50 p-4 backdrop-blur-[2px]">
        <button
          aria-label="Đóng hộp thoại xóa"
          className="fixed inset-0 cursor-default"
          disabled={busyIds.has(deleteTarget.id)}
          onClick={() => setDeleteTarget(null)}
          type="button"
        />
        <section
          aria-modal="true"
          className="relative z-10 w-full max-w-[390px] overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
          role="dialog"
        >
          <button
            aria-label="Đóng"
            disabled={busyIds.has(deleteTarget.id)}
            onClick={() => setDeleteTarget(null)}
            type="button"
            className="absolute right-3.5 top-3.5 grid h-7 w-7 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X size={15} />
          </button>

          <div className="flex flex-col items-center text-center">
            <div className="grid h-11 w-11 place-items-center rounded-full bg-red-50 text-red-600 ring-4 ring-red-50/70">
              <Trash2 size={19} />
            </div>

            <h4 className="mt-3 text-base font-bold text-ink">Xóa sản phẩm này?</h4>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Sản phẩm sẽ bị gỡ vĩnh viễn khỏi danh sách bán hàng của bạn.
            </p>
          </div>

          <div className="mt-3.5 rounded-xl border border-slate-200/90 bg-slate-50/80 px-3.5 py-2.5 text-left">
            <p className="line-clamp-2 text-xs font-bold leading-snug text-ink">
              {deleteTarget.name}
            </p>
            <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
              <span className="font-semibold text-emerald-700 tabular-nums">
                {formatCurrency(deleteTarget.sell_price)}
              </span>
              <span>
                {deleteTarget.fulfillment_mode === "LOCAL_INVENTORY" ? "Kho tự động" : "Giao thủ công"}
              </span>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={busyIds.has(deleteTarget.id)}
              onClick={() => setDeleteTarget(null)}
              className="inline-flex h-9 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              Hủy bỏ
            </button>
            <button
              type="button"
              disabled={busyIds.has(deleteTarget.id)}
              onClick={() => void confirmDeleteProduct(deleteTarget)}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3 text-xs font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:opacity-50 cursor-pointer"
            >
              {busyIds.has(deleteTarget.id) ? (
                <LoaderCircle className="animate-spin" size={14} />
              ) : (
                <Trash2 size={14} />
              )}
              <span>{busyIds.has(deleteTarget.id) ? "Đang xóa..." : "Xóa vĩnh viễn"}</span>
            </button>
          </div>
        </section>
      </div>
    ) : null}

    {editor ? <ProductEditorDrawer initialTab={editor.mode === "EDIT" ? editor.tab : "SHOP"} mode={editor.mode} notify={notify} onClose={() => setEditor(null)} onSaved={(productResult, created) => { setEditor(null); invalidateAdminProductListCache(); if (productResult && !created) { setData((current) => ({ ...current, items: current.items.map((item) => item.id === productResult.id ? productResult : item) })); void loadCurrent(true); return; } if (created) { setProvider("OWN_STORE"); setStatus("ALL"); setPage(1); void loadCurrent(true); } }} product={editor.mode === "EDIT" ? editor.product : null} providers={providers} /> : null}

    {inventoryTarget ? (
      <ProductInventoryManager
        onClose={() => {
          setInventoryTarget(null);
          invalidateAdminProductListCache();
          void loadCurrent(true);
        }}
        productId={inventoryTarget.id}
        productName={inventoryTarget.name}
      />
    ) : null}
  </div>;
}
