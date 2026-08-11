"use client";

import { AlertTriangle, Check } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ProductEditorDrawer } from "@/components/admin/products/ProductEditorDrawer";
import { ProductsTable } from "@/components/admin/products/ProductsTable";
import { ProductsToolbar } from "@/components/admin/products/ProductsToolbar";
import { SelectedProductsPanel } from "@/components/admin/products/SelectedProductsPanel";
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
  initialProvider = "ALL",
  initialQuery = "",
  initialStatus = "ACTIVE",
  initialView = "SHOP",
  providers,
}: {
  initialData: AdminProductListResult;
  initialProvider?: string;
  initialQuery?: string;
  initialStatus?: AdminProductListStatus;
  initialView?: AdminProductView;
  providers: Provider[];
}) {
  const firstSource = providers.find((provider) => provider.code !== "OWN_STORE")?.code ?? "ALL";
  const normalizedInitialProvider = initialProvider;
  const [data, setData] = useState(initialData);
  const [view, setView] = useState<AdminProductView>(initialView);
  const [provider, setProvider] = useState(normalizedInitialProvider);
  const [status, setStatus] = useState<AdminProductListStatus>(initialStatus);
  const [queryInput, setQueryInput] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery);
  const [page, setPage] = useState(initialData.page);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editor, setEditor] = useState<Editor>(null);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const [revalidating, setRevalidating] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [balance, setBalance] = useState<ProviderBalance | null>(null);
  const [balanceLabels, setBalanceLabels] = useState<Record<string, string | undefined>>({});
  const [balanceLoading, setBalanceLoading] = useState(normalizedInitialProvider !== "ALL" && normalizedInitialProvider !== "OWN_STORE");
  const [allBalances, setAllBalances] = useState<ProviderBalance[] | null>(null);
  const [showAllBalances, setShowAllBalances] = useState(false);
  const initialKey = useRef(listKey(initialView, normalizedInitialProvider, initialStatus, initialQuery, initialData.page));
  const currentKey = listKey(view, provider, status, query, page);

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
    if (code === "ALL" || code === "OWN_STORE") {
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
    if (view === "SOURCE") params.set("view", "source");
    if (provider !== "ALL") params.set("provider", provider);
    if (status !== "ACTIVE" && !(view === "SOURCE" && status === "ALL")) params.set("status", status.toLowerCase());
    if (query) params.set("q", query);
    if (page > 1) params.set("page", String(page));
    window.history.replaceState(null, "", `/admin/products${params.size ? `?${params}` : ""}`);
  }, [page, provider, query, status, view]);

  useEffect(() => {
    if (provider === "ALL" || provider === "OWN_STORE") return;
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

  function changeView(next: AdminProductView) {
    const nextProvider = next === "SOURCE" && (provider === "ALL" || provider === "OWN_STORE") ? firstSource : provider;
    setView(next);
    setProvider(nextProvider);
    if (nextProvider === "ALL" || nextProvider === "OWN_STORE") setBalance(null);
    setBalanceLoading(nextProvider !== "ALL" && nextProvider !== "OWN_STORE");
    setStatus(next === "SOURCE" ? "ALL" : "ACTIVE");
    setPage(1);
    setSelectedIds(new Set());
  }

  function changeProvider(next: string) {
    setProvider(next);
    if (next === "ALL" || next === "OWN_STORE") setBalance(null);
    setBalanceLoading(next !== "ALL" && next !== "OWN_STORE");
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

  async function deleteProduct(product: Product) {
    if (!window.confirm(`Xóa vĩnh viễn “${product.name}”?`)) return;
    setBusyIds((current) => new Set(current).add(product.id));
    try {
      const response = await fetch("/api/admin/products", { body: JSON.stringify({ product_id: product.id }), headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") }, method: "DELETE" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) throw new Error(payload.message ?? "Không thể xóa sản phẩm");
      setData((current) => ({ ...current, items: current.items.filter((item) => item.id !== product.id), total: Math.max(0, current.total - 1) }));
      invalidateAdminProductListCache();
      notify("success", "Đã xóa sản phẩm");
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Không thể xóa sản phẩm");
    } finally {
      setBusyIds((current) => { const next = new Set(current); next.delete(product.id); return next; });
    }
  }

  async function syncProvider(code = provider) {
    if (code === "ALL" || code === "OWN_STORE" || syncing) return;
    setSyncing(code);
    try {
      const response = await fetch("/api/admin/providers", { body: JSON.stringify({ provider_code: code }), headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") }, method: "POST" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) throw new Error(payload.message ?? `Không thể đồng bộ ${code}`);
      for (let attempt = 0; attempt < 40; attempt += 1) {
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

  const selectable = data.items.filter((item) => view === "SHOP" || !item.is_active);
  const selectedProducts = data.items.filter((item) => selectedIds.has(item.id));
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

  return <div className="space-y-4">
    {toast ? <div className={cn("fixed right-5 top-5 z-[160] flex max-w-sm items-center gap-3 rounded-md px-4 py-3 text-sm font-semibold text-white shadow-2xl", toast.tone === "success" ? "bg-emerald-600" : "bg-red-600")}>{toast.tone === "success" ? <Check size={17} /> : <AlertTriangle size={17} />}{toast.text}</div> : null}
    <ProductsToolbar allBalances={allBalanceViews} balanceLabel={balanceText(balance, false)} balanceLabels={balanceLabels} balanceLoading={balanceLoading} counts={data.counts} onCloseBalances={() => setShowAllBalances(false)} onCreate={() => setEditor({ mode: "CREATE" })} onOpenBalances={() => void openAllBalances()} onProvider={changeProvider} onQuery={setQueryInput} onStatus={(next) => { setStatus(next); setPage(1); setSelectedIds(new Set()); }} onSync={() => void syncProvider()} onView={changeView} provider={provider} providers={providers} query={queryInput} revalidating={revalidating} showAllBalances={showAllBalances} status={status} syncing={syncing === provider} view={view} />

    {view === "SHOP" && selectedIds.size ? <section className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3"><strong className="text-sm text-ink">Đã chọn {selectedIds.size} sản phẩm</strong><Button className="h-9" disabled={busyIds.size > 0} onClick={() => void bulkVisibility(Array.from(selectedIds), true)}>Hiện trên shop</Button><Button className="h-9" disabled={busyIds.size > 0} onClick={() => void bulkVisibility(Array.from(selectedIds), false)} variant="secondary">Ẩn khỏi shop</Button><button className="text-sm font-semibold text-slate-500" onClick={() => setSelectedIds(new Set())} type="button">Bỏ chọn</button></section> : null}

    {view === "SOURCE" ? <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_280px]"><ProductsTable busyIds={busyIds} data={data} onAdd={(item) => void patchProduct(item, { is_active: true }, `Đã thêm ${item.name} vào shop`).then((ok) => { if (ok) setEditor({ mode: "EDIT", product: { ...item, is_active: true }, tab: "SHOP" }); })} onDelete={(item) => void deleteProduct(item)} onEdit={(item, tab = "SHOP") => setEditor({ mode: "EDIT", product: item, tab })} onFeatured={(item) => void patchProduct(item, { is_featured: !item.is_featured }, item.is_featured ? "Đã bỏ bán chạy" : "Đã đánh dấu bán chạy")} onPage={setPage} onSelect={(item, selected) => setSelectedIds((current) => { const next = new Set(current); if (selected) next.add(item.id); else next.delete(item.id); return next; })} onSelectAll={(selected) => setSelectedIds(selected ? new Set(selectable.map((item) => item.id)) : new Set())} onSync={(code) => void syncProvider(code)} onVisibility={(item) => void patchProduct(item, { is_active: !item.is_active }, item.is_active ? "Đã ẩn sản phẩm" : "Đã đưa sản phẩm lên bán")} selectedIds={selectedIds} view={view} /><SelectedProductsPanel busy={busyIds.size > 0} onAdd={() => void bulkVisibility(Array.from(selectedIds), true)} onRemove={(item) => setSelectedIds((current) => { const next = new Set(current); next.delete(item.id); return next; })} products={selectedProducts} /></div> : <ProductsTable busyIds={busyIds} data={data} onAdd={(item) => void patchProduct(item, { is_active: true }, `Đã thêm ${item.name} vào shop`).then((ok) => { if (ok) setEditor({ mode: "EDIT", product: { ...item, is_active: true }, tab: "SHOP" }); })} onDelete={(item) => void deleteProduct(item)} onEdit={(item, tab = "SHOP") => setEditor({ mode: "EDIT", product: item, tab })} onFeatured={(item) => void patchProduct(item, { is_featured: !item.is_featured }, item.is_featured ? "Đã bỏ bán chạy" : "Đã đánh dấu bán chạy")} onPage={setPage} onSelect={(item, selected) => setSelectedIds((current) => { const next = new Set(current); if (selected) next.add(item.id); else next.delete(item.id); return next; })} onSelectAll={(selected) => setSelectedIds(selected ? new Set(selectable.map((item) => item.id)) : new Set())} onSync={(code) => void syncProvider(code)} onVisibility={(item) => void patchProduct(item, { is_active: !item.is_active }, item.is_active ? "Đã ẩn sản phẩm" : "Đã đưa sản phẩm lên bán")} selectedIds={selectedIds} view={view} />}

    {editor ? <ProductEditorDrawer initialTab={editor.mode === "EDIT" ? editor.tab : "SHOP"} mode={editor.mode} notify={notify} onClose={() => setEditor(null)} onSaved={(productResult, created) => { setEditor(null); invalidateAdminProductListCache(); if (productResult && !created) { setData((current) => ({ ...current, items: current.items.map((item) => item.id === productResult.id ? productResult : item) })); void loadCurrent(true); return; } if (created) { setView("SHOP"); setProvider("OWN_STORE"); setStatus("ACTIVE"); setPage(1); } }} product={editor.mode === "EDIT" ? editor.product : null} providers={providers} /> : null}
  </div>;
}
