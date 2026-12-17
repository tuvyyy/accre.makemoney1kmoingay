"use client";

import { AlertTriangle, Check, LoaderCircle, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import s from "./products/catalog.module.css";
import report from "./reports.module.css";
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
type Editor = { mode: "CREATE"; basedOn?: string } | { mode: "EDIT"; product: Product; tab: "SHOP" | "SOURCE" } | null;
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
  initialData, initialError, canEdit, canReadProviders, canSync,
  initialProvider = "ALL",
  initialQuery = "",
  initialStatus = "ALL",
  providers,
}: {
  initialData: AdminProductListResult;
  initialError: boolean;
  canEdit: boolean;
  canReadProviders: boolean;
  canSync: boolean;
  initialProvider?: string;
  initialQuery?: string;
  initialStatus?: AdminProductListStatus;
  providers: Provider[];
}) {
  const view: AdminProductView = "SHOP";
  const normalizedInitialProvider = initialProvider.trim().toUpperCase();
  const [sources, setSources] = useState(providers);
  const [data, setData] = useState(initialData);
  const [provider, setProvider] = useState(normalizedInitialProvider);
  const [lastApiProvider, setLastApiProvider] = useState(
    ["ALL", "OWN_STORE"].includes(normalizedInitialProvider) ? "API_ONLY" : normalizedInitialProvider,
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
  const [dataKey, setDataKey] = useState(currentKey);
  const [errorKey, setErrorKey] = useState(initialError ? currentKey : "");
  const activeKey = useRef(currentKey);
  const activeProvider = useRef(provider);
  const tab = provider === "ALL" ? "SHOP" : provider === "OWN_STORE" ? "OWN" : "API";
  const pending = dataKey !== currentKey;
  const failed = errorKey === currentKey;
  const balancesAllowed = canReadProviders && tab === "API";

  const notify = useCallback((tone: "success" | "error", text: string) => {
    setToast({ tone, text });
    window.setTimeout(() => setToast((current) => current?.text === text ? null : current), 3200);
  }, []);

  const loadCurrent = useCallback(async (force = false) => {
    const key = listKey(view, provider, status, query, page);
    if (activeKey.current !== key) return;
    setErrorKey("");
    const cached = readAdminProductListCache(key);
    if (cached && !force) {
      setData(cached.value);
      setDataKey(key);
    }
    setRevalidating(true);
    try {
      const next = await fetchAdminProductList(key, listUrl(view, provider, status, query, page));
      if (activeKey.current !== key) return;
      setData(next);
      setDataKey(key);
    } catch (error) {
      if (activeKey.current !== key) return;
      setErrorKey(key);
      notify("error", error instanceof Error ? error.message : "Không thể tải sản phẩm");
    } finally {
      if (activeKey.current === key) setRevalidating(false);
    }
  }, [notify, page, provider, query, status, view]);

  // An edit or sync can finish after the user changes filters.
  const refreshList = useRef(loadCurrent);
  useEffect(() => { refreshList.current = loadCurrent; }, [loadCurrent]);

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
      if (!signal?.aborted && activeProvider.current === code) {
        const nextBalance = payload.balance as ProviderBalance | null ?? null;
        setBalance(nextBalance);
        if (nextBalance) setBalanceLabels((current) => ({ ...current, [code]: balanceText(nextBalance, false) }));
      }
    } catch {
      if (!signal?.aborted && activeProvider.current === code) setBalance(null);
    } finally {
      if (!signal?.aborted && activeProvider.current === code) setBalanceLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialError && initialKey.current) writeAdminProductListCache(initialKey.current, initialData);
  }, [initialData, initialError]);

  useEffect(() => {
    if (queryInput === query) return;
    const timer = window.setTimeout(() => {
      setQuery(queryInput);
      setSelectedIds(new Set());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [queryInput, query]);

  useEffect(() => {
    activeKey.current = currentKey;
    if (currentKey === initialKey.current) {
      initialKey.current = "";
      return;
    }
    void loadCurrent();
  }, [currentKey, loadCurrent]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (provider === "OWN_STORE") params.set("tab", "own");
    else if (provider === "ALL") params.set("tab", "shop");
    else params.set("provider", provider);
    if (status !== (provider === "OWN_STORE" ? "ALL" : "ACTIVE")) {
      params.set("status", status.toLowerCase());
    }
    if (query) params.set("q", query);
    if (page > 1) params.set("page", String(page));
    window.history.replaceState(null, "", `/admin/products${params.size ? `?${params}` : ""}`);
  }, [page, provider, query, status]);

  useEffect(() => {
    activeProvider.current = provider;
    if (!balancesAllowed || provider === "API_ONLY") return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void refreshProviderBalance(provider, false, controller.signal);
    }, 120);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [provider, balancesAllowed, refreshProviderBalance]);

  function changeProvider(next: string) {
    if (next === provider) return;
    setProvider(next);
    setShowAllBalances(false);
    if (next !== "OWN_STORE" && next !== "ALL") {
      setLastApiProvider(next);
    }
    if (["ALL", "API_ONLY", "OWN_STORE"].includes(next)) setBalance(null);
    setBalanceLoading(!["ALL", "API_ONLY", "OWN_STORE"].includes(next));
    setPage(1);
    setSelectedIds(new Set());
  }

  function switchTab(target: "SHOP" | "OWN" | "API") {
    if (target === tab) return;
    changeProvider(target === "SHOP" ? "ALL" : target === "OWN" ? "OWN_STORE" : lastApiProvider);
    setStatus(target === "OWN" ? "ALL" : "ACTIVE");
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
      void refreshList.current(true);
      return true;
    } catch (error) {
      invalidateAdminProductListCache();
      if (activeKey.current === currentKey) setData(previous);
      notify("error", error instanceof Error ? error.message : "Không thể cập nhật sản phẩm");
      return false;
    } finally {
      setBusyIds((current) => { const next = new Set(current); next.delete(product.id); return next; });
    }
  }

  async function openQuickInventory(product: Product) {
    if (product.fulfillment_mode !== "LOCAL_INVENTORY") {
      if (!window.confirm(`Chuyển “${product.name}” từ giao thủ công sang kho tự động? Bạn cần nạp hàng để hệ thống có thể giao đơn.`)) return;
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
      void refreshList.current(true);
    } catch (error) {
      if (activeKey.current === currentKey) setData(previous);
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
      if (activeKey.current === currentKey) setData((current) => ({ ...current, items: current.items.filter((item) => item.id !== product.id), total: Math.max(0, current.total - 1) }));
      invalidateAdminProductListCache();
      notify("success", "Đã xóa sản phẩm");
      void refreshList.current(true);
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
          setSources(rows => rows.map(item => item.code === code ? current : item));
          setShowAllBalances(false);
          setAllBalances(null);
          if (activeProvider.current === code) {
            setBalanceLoading(true);
            void refreshProviderBalance(code, true);
          }
          await refreshList.current(true);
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
    setAllBalances(null);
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
      setShowAllBalances(false);
      notify("error", error instanceof Error ? error.message : "Không thể lấy số dư các nguồn");
    }
  }

  const selectable = data.items;
  const allBalanceViews = allBalances ? sources.filter(item => item.type === "API").map((source) => {
    const item = allBalances.find((candidate) => candidate.code === source.code);
    return item ? {
      code: item.code,
      label: balanceText(item, false),
      message: item.message,
      name: item.name || source.name,
      status: item.status,
    } : {
      code: source.code,
      label: "—",
      message: source.type === "MANUAL" ? "Kho thủ công" : "Không hỗ trợ số dư",
      name: source.name,
      status: "SKIPPED" as const,
    };
  }) : null;

  return <div className={report.report}>
    {toast ? <div role="status" className={cn("fixed right-5 top-5 z-[160] flex max-w-[min(24rem,90vw)] items-center gap-3 rounded-md px-4 py-3 text-sm font-semibold text-white shadow-2xl", toast.tone === "success" ? "bg-emerald-600" : "bg-red-600")}>{toast.tone === "success" ? <Check size={17} /> : <AlertTriangle size={17} />}{toast.text}</div> : null}

    <header className={report.heading}>
      <h2>Quản lý sản phẩm</h2>
      <div className={report.tools}>
        <button type="button" className={report.action} disabled={revalidating}
          onClick={() => void refreshList.current(true)} aria-label="Làm mới danh sách" title="Làm mới danh sách">
          <RefreshCw className={revalidating ? "animate-spin" : ""} size={16}/>
        </button>
        {canEdit && <button type="button" className={report.primary} onClick={() => setEditor({ mode: "CREATE" })}>
          <Plus size={16}/>Thêm sản phẩm
        </button>}
      </div>
    </header>

    <ProductsToolbar
      allBalances={allBalanceViews} balanceLabel={balanceText(balance, false)}
      balanceLabels={balanceLabels} balanceLoading={balanceLoading}
      canReadProviders={canReadProviders} canSync={canSync}
      counts={pending || failed ? null : data.counts}
      onCloseBalances={() => setShowAllBalances(false)}
      onOpenBalances={() => void openAllBalances()} onProvider={changeProvider}
      onQuery={setQueryInput} onSwitch={switchTab}
      onStatus={next => { setStatus(next); setPage(1); setSelectedIds(new Set()); }}
      onSync={() => void syncProvider()} provider={provider} providers={sources}
      query={queryInput} revalidating={revalidating} showAllBalances={showAllBalances}
      status={status} syncing={syncing}
    />

    {failed ? <div className={s.empty} role="alert">
      <AlertTriangle/>Không thể tải danh sách sản phẩm.
      <button type="button" className={report.action} onClick={() => void refreshList.current(true)}>Thử lại</button>
    </div> : pending ? <div className={s.empty} role="status"><LoaderCircle className="animate-spin"/>Đang tải sản phẩm…</div> : <>
      {selectedIds.size > 0 && tab === "API" && canEdit && <section className={s.selection}>
        <strong>Đã chọn {selectedIds.size} sản phẩm</strong>
        <Button disabled={busyIds.size > 0} onClick={() => void bulkVisibility(Array.from(selectedIds), true)}>Hiện trên shop</Button>
        <Button disabled={busyIds.size > 0} onClick={() => void bulkVisibility(Array.from(selectedIds), false)} variant="secondary">Ẩn khỏi shop</Button>
        <button type="button" onClick={() => setSelectedIds(new Set())}>Bỏ chọn</button>
      </section>}
      <ProductsTable
        busyIds={busyIds} data={data} tab={tab} canEdit={canEdit} canSync={canSync && !syncing}
        onCreateOwn={item => setEditor({ mode: "CREATE", basedOn: item.name })}
        onDelete={setDeleteTarget} onEdit={(product, tab = "SHOP") => setEditor({ mode: "EDIT", product, tab })}
        onManageInventory={item => void openQuickInventory(item)}
        onFeatured={item => void patchProduct(item, { is_featured: !item.is_featured }, item.is_featured ? "Đã bỏ bán chạy" : "Đã đánh dấu bán chạy")}
        onPage={next => { setPage(next); setSelectedIds(new Set()); }}
        onSelect={(item, selected) => setSelectedIds(current => {
          const next = new Set(current);
          if (selected) next.add(item.id); else next.delete(item.id);
          return next;
        })}
        onSelectAll={selected => setSelectedIds(selected ? new Set(selectable.map(item => item.id)) : new Set())}
        onSync={code => void syncProvider(code)}
        onVisibility={item => void patchProduct(item, { is_active: !item.is_active }, item.is_active ? "Đã ẩn sản phẩm" : "Đã mở bán sản phẩm")}
        selectedIds={selectedIds}
      />
    </>}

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

    {editor && <ProductEditorDrawer
      initialTab={editor.mode === "EDIT" ? editor.tab : "SHOP"}
      mode={editor.mode} notify={notify} onClose={() => setEditor(null)}
      basedOn={editor.mode === "CREATE" ? editor.basedOn : undefined}
      product={editor.mode === "EDIT" ? editor.product : null} providers={sources} canEdit={canEdit}
      onSaved={(productResult, created) => {
        setEditor(null);
        invalidateAdminProductListCache();
        if (created) {
          changeProvider("OWN_STORE");
          setStatus("ALL");
          setQueryInput("");
          setQuery("");
          setPage(1);
          if (provider !== "OWN_STORE" || status !== "ALL" || query || page !== 1) return;
        } else if (productResult) {
          setData(current => ({
            ...current, items: current.items.map(item => item.id === productResult.id ? productResult : item),
          }));
        }
        void refreshList.current(true);
      }}
    />}

    {inventoryTarget ? (
      <ProductInventoryManager
        onClose={() => {
          setInventoryTarget(null);
          invalidateAdminProductListCache();
          void refreshList.current(true);
        }}
        productId={inventoryTarget.id}
        productName={inventoryTarget.name}
      />
    ) : null}
  </div>;
}
