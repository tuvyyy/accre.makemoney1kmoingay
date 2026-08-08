"use client";

import { AlertTriangle, Eye, EyeOff, Flame, LoaderCircle, Pencil, Plus, RefreshCw, Save, Search, Trash2, X } from "lucide-react";
import { Fragment, useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { moneyInputHint, parseMoneyInput } from "@/lib/money";
import { cn, formatCurrency, getStockStatusLabel } from "@/lib/utils";
import { normalizeWarrantyPolicy, WARRANTY_OPTIONS } from "@/lib/warranty";
import type { Product, Provider } from "@/types";
import type { ProviderBalance } from "@/lib/services/provider-balances";
import { csrfHeader } from "@/lib/client/csrf";

type ProductPatch = {
  compare_at_price?: number | null;
  cost_price?: number;
  description?: string | null;
  is_active?: boolean;
  is_featured?: boolean;
  name?: string;
  sell_price?: number;
  support_level?: string | null;
  warranty_policy?: string | null;
};

type ProductDraft = {
  compareAtPrice: string;
  costPrice: string;
  description: string;
  name: string;
  sellPrice: string;
  supportLevel: string;
  warrantyPolicy: string;
};

type ToastState = {
  tone: "success" | "error";
  text: string;
};

type VisibilityFilter = "ACTIVE" | "HIDDEN";

function providerCode(product: Product) {
  return product.provider?.code ?? product.provider_product?.provider?.code ?? "UNKNOWN";
}

function providerName(product: Product) {
  return product.provider?.name ?? product.provider_product?.provider?.name ?? "Không rõ kho";
}

function draftFromProduct(product: Product): ProductDraft {
  return {
    costPrice: product.cost_price > 0 ? String(product.cost_price) : "",
    compareAtPrice: product.compare_at_price ? String(product.compare_at_price) : "",
    description: product.description ?? "",
    name: product.name,
    sellPrice: product.sell_price > 0 ? String(product.sell_price) : "",
    supportLevel: product.support_level ?? "",
    warrantyPolicy: normalizeWarrantyPolicy(product.warranty_policy),
  };
}

function nullableText(value: string) {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function rawValue(product: Product, keys: string[]) {
  const rawData = product.provider_product?.raw_data;

  if (!rawData) {
    return "";
  }

  for (const key of keys) {
    const value = rawData[key];

    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }

    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }

    if (typeof value === "boolean") {
      return value ? "Có" : "Không";
    }
  }

  return "";
}

function stockValue(product: Product) {
  return (
    rawValue(product, ["stock", "available", "quantity"]) ||
    getStockStatusLabel(product.stock_status)
  );
}

function categoryValue(product: Product) {
  return rawValue(product, ["category_name", "category"]) || product.category || "Không có";
}

function providerAccentColor(product: Product) {
  const code = providerCode(product);
  if (code === "OWN_STORE") return "#db2777";
  if (code === "SUMISTORE") return "#eab308";
  if (code === "HATDE") return "#f97316";
  if (code === "CANBOSO") return "#16a34a";
  if (code === "QUAN_CANBOSO") return "#7c3aed";
  if (code === "GPT_GIA_RE") return "#06b6d4";
  if (code === "HSOULZ") return "#0284c7";
  if (code === "HIT_MEOW") return "#be123c";
  if (code === "BLACKHATWORLD") return "#94a3b8";
  return "#64748b";
}

function providerBadgeClass(product: Product) {
  const code = providerCode(product);

  if (code === "SUMISTORE") {
    return "bg-yellow-50 text-yellow-800 ring-yellow-200";
  }

  if (code === "HATDE") {
    return "bg-orange-50 text-orange-800 ring-orange-200";
  }

  if (code === "HSOULZ") {
    return "bg-green-50 text-green-800 ring-green-200";
  }

  if (code === "CANBOSO") {
    return "bg-sky-50 text-sky-800 ring-sky-200";
  }

  if (code === "QUAN_CANBOSO") {
    return "bg-violet-50 text-violet-800 ring-violet-200";
  }

  if (code === "GPT_GIA_RE") {
    return "bg-cyan-50 text-cyan-800 ring-cyan-200";
  }

  if (code === "HIT_MEOW") {
    return "bg-rose-50 text-rose-800 ring-rose-200";
  }

  return "bg-slate-100 text-slate-800 ring-slate-200";
}

export function AdminProductsManager({
  initialProvider = "ALL",
  products,
  providers,
}: {
  initialProvider?: string;
  products: Product[];
  providers: Provider[];
}) {
  const [draft, setDraft] = useState<ProductDraft | null>(null);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [localProducts, setLocalProducts] = useState(products);
  const [localProviders, setLocalProviders] = useState(providers);
  const [message, setMessage] = useState("");
  const [providerFilter, setProviderFilter] = useState(initialProvider || "ALL");
  const [query, setQuery] = useState("");
  const [visibilityFilter, setVisibilityFilter] = useState<VisibilityFilter>("ACTIVE");
  const [bulkSaving, setBulkSaving] = useState(false);
  const [showOwnProductForm, setShowOwnProductForm] = useState(false);
  const [ownProductDraft, setOwnProductDraft] = useState({ compareAtPrice: "", costPrice: "", description: "", name: "", sellPrice: "", warrantyPolicy: "Không bảo hành" });
  const [savingProductId, setSavingProductId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkWarranty, setBulkWarranty] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [balances, setBalances] = useState<ProviderBalance[]>([]);
  const [loadingHealth, setLoadingHealth] = useState(initialProvider !== "ALL" && initialProvider !== "OWN_STORE");
  const healthLoaded = useRef(false);

  const activeProvider = useDeferredValue(providerFilter);
  const isProviderSwitching = providerFilter !== activeProvider;

  const providerOptions = useMemo(() => {
    const values = new Map<string, string>();
    values.set("OWN_STORE", "Kho của tôi");
    for (const provider of localProviders) values.set(provider.code, provider.name);
    for (const product of localProducts) values.set(providerCode(product), providerName(product));
    return Array.from(values, ([code, name]) => ({ code, name })).sort((a, b) =>
      a.name.localeCompare(b.name, "vi"),
    );
  }, [localProducts, localProviders]);

  const productsByProvider = useMemo(() => {
    const groups = new Map<string, Product[]>();
    groups.set("ALL", localProducts);
    for (const product of localProducts) {
      const code = providerCode(product);
      const group = groups.get(code);
      if (group) group.push(product);
      else groups.set(code, [product]);
    }
    return groups;
  }, [localProducts]);

  const providerScopedProducts = useMemo(
    () => productsByProvider.get(activeProvider) ?? [],
    [activeProvider, productsByProvider],
  );

  const visibleCount = providerScopedProducts.filter((product) => product.is_active).length;
  const hiddenCount = providerScopedProducts.length - visibleCount;

  const filteredProducts = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return providerScopedProducts.filter((product) => {
      const matchesVisibility = visibilityFilter === "ACTIVE" ? product.is_active : !product.is_active;
      const matchesQuery =
        !normalizedQuery ||
        product.name.toLowerCase().includes(normalizedQuery) ||
        product.slug.toLowerCase().includes(normalizedQuery) ||
        providerName(product).toLowerCase().includes(normalizedQuery);

      return matchesVisibility && matchesQuery;
    });
  }, [providerScopedProducts, query, visibilityFilter]);
  const resultKey = `${activeProvider}|${visibilityFilter}|${query.trim().toLowerCase()}`;
  const [visibleState, setVisibleState] = useState({ count: 20, key: resultKey });
  const visibleRows = filteredProducts.slice(0, visibleState.key === resultKey ? visibleState.count : 20);

  const activeProviderProduct = localProducts.find(
    (product) => providerCode(product) === activeProvider,
  );
  const activeProviderName =
    activeProvider === "ALL"
      ? "Tất cả kho"
      : activeProvider === "OWN_STORE"
        ? "Kho của tôi"
      : activeProviderProduct
        ? providerName(activeProviderProduct)
        : activeProvider;
  const activeProviderRecord = localProviders.find((provider) => provider.code === activeProvider)
    ?? activeProviderProduct?.provider
    ?? activeProviderProduct?.provider_product?.provider;
  const activeBalance = balances.find((balance) => balance.code === activeProvider);
  const outOfStockCount = providerScopedProducts.filter((product) => product.stock_status !== "AVAILABLE").length;
  const lowBalance = activeBalance?.status === "OK" && (
    (activeBalance.vndAmount !== undefined && activeBalance.vndAmount < 50_000)
    || (activeBalance.currency?.toUpperCase() === "VND" && (activeBalance.amount ?? 0) < 50_000)
    || (activeBalance.currency?.toUpperCase() !== "VND" && activeBalance.amount !== undefined && activeBalance.amount < 2)
  );

  useEffect(() => {
    if (activeProvider === "ALL" || activeProvider === "OWN_STORE") return;
    if (healthLoaded.current) {
      queueMicrotask(() => setLoadingHealth(false));
      return;
    }
    let cancelled = false;
    fetch("/api/admin/providers?include_balances=true", { cache: "no-store" })
      .then((response) => response.json())
      .then((payload) => { if (!cancelled && Array.isArray(payload.balances)) { setBalances(payload.balances); healthLoaded.current = true; } })
      .finally(() => { if (!cancelled) setLoadingHealth(false); });
    return () => { cancelled = true; };
  }, [activeProvider]);

  useEffect(() => {
    if (!editingProductId) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setEditingProductId(null);
        setDraft(null);
      }
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [editingProductId]);

  function showToast(nextToast: ToastState) {
    setToast(nextToast);
    window.setTimeout(() => {
      setToast((current) => (current?.text === nextToast.text ? null : current));
    }, 2600);
  }

  async function updateProduct(
    product: Product,
    patch: ProductPatch,
    successText = `Đã cập nhật ${product.name}`,
  ) {
    setMessage("");
    setSavingProductId(product.id);

    const response = await fetch("/api/admin/products", {
      body: JSON.stringify({
        product_id: product.id,
        ...patch,
      }),
      headers: {
        "content-type": "application/json",
        ...csrfHeader("admin_csrf"),
      },
      method: "PATCH",
    });
    const payload = await response.json();

    if (!response.ok || !payload.ok) {
      const errorText = payload.message ?? "Không cập nhật được sản phẩm";
      setMessage(errorText);
      setSavingProductId(null);
      showToast({ text: errorText, tone: "error" });
      return false;
    }

    setLocalProducts((currentProducts) =>
      currentProducts.map((item) =>
        item.id === product.id
          ? {
              ...item,
              ...patch,
            }
          : item,
      ),
    );
    setMessage(successText);
    setSavingProductId(null);
    showToast({ text: successText, tone: "success" });
    return true;
  }

  async function reloadProducts() {
    const response = await fetch("/api/admin/products", { cache: "no-store" });
    const payload = await response.json().catch(() => ({}));
    if (response.ok && Array.isArray(payload.data)) {
      setLocalProducts(payload.data);
      return payload.data as Product[];
    }
    return null;
  }

  async function syncActiveProvider() {
    if (activeProvider === "ALL" || activeProvider === "OWN_STORE") return;
    setSyncing(true);
    setLocalProviders((current) => current.map((provider) => provider.code === activeProvider
      ? { ...provider, last_sync_status: "RUNNING", last_sync_message: "Đang đồng bộ" }
      : provider));
    const response = await fetch("/api/admin/providers", {
      body: JSON.stringify({ provider_code: activeProvider }),
      headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
      method: "POST",
    });
    const payload = await response.json().catch(() => ({}));
    const refreshed = await fetch("/api/admin/providers", { cache: "no-store" }).then((item) => item.json()).catch(() => null);
    if (Array.isArray(refreshed?.data)) setLocalProviders(refreshed.data);
    if (response.ok && payload.ok) await reloadProducts();
    setSyncing(false);
    showToast({ text: payload.message ?? (response.ok ? "Đồng bộ hoàn tất" : "Đồng bộ thất bại"), tone: response.ok ? "success" : "error" });
  }

  async function runBulkAction(action: "visibility" | "featured" | "warranty", value: boolean | string | null) {
    const productIds = Array.from(selectedIds);
    if (!productIds.length) return;
    setBulkSaving(true);
    const response = await fetch("/api/admin/products", {
      body: JSON.stringify({
        bulk_action: action,
        product_ids: productIds,
        ...(action === "visibility" ? { bulk_is_active: value } : {}),
        ...(action === "featured" ? { bulk_is_featured: value } : {}),
        ...(action === "warranty" ? { bulk_warranty_policy: value || null } : {}),
      }),
      headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
      method: "PATCH",
    });
    const payload = await response.json().catch(() => ({}));
    setBulkSaving(false);
    if (!response.ok || !payload.ok) {
      showToast({ text: payload.message ?? "Không cập nhật được sản phẩm", tone: "error" });
      return;
    }
    setLocalProducts((current) => current.map((product) => !selectedIds.has(product.id) ? product : {
      ...product,
      ...(action === "visibility" ? { is_active: Boolean(value) } : {}),
      ...(action === "featured" ? { is_featured: Boolean(value) } : {}),
      ...(action === "warranty" ? { warranty_policy: value ? String(value) : null } : {}),
    }));
    setSelectedIds(new Set());
    showToast({ text: `Đã cập nhật ${productIds.length} sản phẩm`, tone: "success" });
  }

  async function createOwnProduct() {
    const costPrice = parseMoneyInput(ownProductDraft.costPrice);
    const sellPrice = ownProductDraft.sellPrice.trim() ? parseMoneyInput(ownProductDraft.sellPrice) : undefined;
    const compareAtPrice = ownProductDraft.compareAtPrice.trim() ? parseMoneyInput(ownProductDraft.compareAtPrice) : null;
    if (!ownProductDraft.name.trim() || costPrice == null || (ownProductDraft.sellPrice.trim() && sellPrice == null)) {
      showToast({ text: "Tên hoặc giá sản phẩm không hợp lệ", tone: "error" });
      return;
    }
    setBulkSaving(true);
    const response = await fetch("/api/admin/products", {
      body: JSON.stringify({
        cost_price: costPrice,
        compare_at_price: compareAtPrice,
        description: nullableText(ownProductDraft.description),
        name: ownProductDraft.name.trim(),
        sell_price: sellPrice,
        warranty_policy: ownProductDraft.warrantyPolicy,
      }),
      headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
      method: "POST",
    });
    const payload = await response.json().catch(() => ({}));
    setBulkSaving(false);
    if (!response.ok || !payload.ok) {
      showToast({ text: payload.message ?? "Không tạo được sản phẩm", tone: "error" });
      return;
    }
    const createdProduct = payload.data?.product as Product | null | undefined;
    if (createdProduct) {
      setLocalProducts((current) => [createdProduct, ...current.filter((item) => item.id !== createdProduct.id)]);
    } else {
      await reloadProducts();
    }
    setProviderFilter("OWN_STORE");
    setVisibilityFilter("ACTIVE");
    setQuery("");
    setOwnProductDraft({ compareAtPrice: "", costPrice: "", description: "", name: "", sellPrice: "", warrantyPolicy: "Không bảo hành" });
    setShowOwnProductForm(false);
    showToast({ text: "Đã tạo sản phẩm trong Kho của tôi", tone: "success" });
  }

  async function deleteOwnProduct(product: Product) {
    if (!window.confirm(`Xóa vĩnh viễn ${product.name} khỏi Kho của tôi?`)) return;
    setSavingProductId(product.id);
    const response = await fetch("/api/admin/products", {
      body: JSON.stringify({ product_id: product.id }),
      headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
      method: "DELETE",
    });
    const payload = await response.json().catch(() => ({}));
    setSavingProductId(null);
    if (!response.ok || !payload.ok) {
      showToast({ text: payload.message ?? "Không xóa được sản phẩm", tone: "error" });
      return;
    }
    setLocalProducts((current) => current.filter((item) => item.id !== product.id));
    showToast({ text: `Đã xóa ${product.name}`, tone: "success" });
  }

  async function updateWarehouseVisibility(isActive: boolean) {
    if (activeProvider === "ALL") return;
    const warehouseCount = localProducts.filter((product) => providerCode(product) === activeProvider).length;
    const action = isActive ? "hiện" : "ẩn";
    if (!window.confirm(`Xác nhận ${action} toàn bộ ${warehouseCount} sản phẩm của ${activeProviderName}?`)) return;

    setBulkSaving(true);
    const response = await fetch("/api/admin/products", {
      body: JSON.stringify({ bulk_is_active: isActive, bulk_provider_code: activeProvider }),
      headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
      method: "PATCH",
    });
    const payload = await response.json().catch(() => ({}));
    setBulkSaving(false);

    if (!response.ok || !payload.ok) {
      const errorText = payload.message ?? "Không cập nhật được toàn bộ kho";
      setMessage(errorText);
      showToast({ text: errorText, tone: "error" });
      return;
    }

    setLocalProducts((currentProducts) => currentProducts.map((product) =>
      providerCode(product) === activeProvider ? { ...product, is_active: isActive } : product,
    ));
    const successText = `Đã ${action} ${payload.data?.updated_count ?? warehouseCount} sản phẩm của ${activeProviderName}`;
    setMessage(successText);
    showToast({ text: successText, tone: "success" });
  }

  function openEditor(product: Product) {
    if (editingProductId === product.id) {
      setEditingProductId(null);
      setDraft(null);
      return;
    }

    setEditingProductId(product.id);
    setDraft(draftFromProduct(product));
  }

  function updateDraft(patch: Partial<ProductDraft>) {
    setDraft((current) => (current ? { ...current, ...patch } : current));
  }

  async function saveDraft(product: Product) {
    if (!draft) {
      return;
    }

    const sellPrice = parseMoneyInput(draft.sellPrice);
    const costPrice = parseMoneyInput(draft.costPrice);
    const compareAtPrice = draft.compareAtPrice.trim() ? parseMoneyInput(draft.compareAtPrice) : null;

    if (!draft.name.trim()) {
      setMessage("Tên đăng bán không được để trống");
      return;
    }

    if (sellPrice == null) {
      setMessage("Giá bán shop không hợp lệ. Có thể nhập 12000, 12k hoặc 12.000.");
      return;
    }
    if (compareAtPrice != null && compareAtPrice <= sellPrice) {
      setMessage("Giá gốc phải lớn hơn giá bán shop.");
      return;
    }
    if (providerCode(product) === "OWN_STORE" && costPrice == null) {
      setMessage("Giá vốn của sản phẩm Kho của tôi không hợp lệ.");
      return;
    }

    const saved = await updateProduct(
      product,
      {
        ...(providerCode(product) === "OWN_STORE" ? { cost_price: costPrice ?? 0 } : {}),
        description: nullableText(draft.description),
        compare_at_price: compareAtPrice,
        name: draft.name.trim(),
        sell_price: sellPrice,
        support_level: nullableText(draft.supportLevel),
        warranty_policy: nullableText(draft.warrantyPolicy),
      },
      `Đã lưu cấu hình ${draft.name.trim()}`,
    );
    if (saved) {
      setEditingProductId(null);
      setDraft(null);
    }
  }

  return (
    <div className="relative space-y-5">
      {toast ? (
        <div
          className={cn(
            "fixed right-5 top-5 z-[140] max-w-sm rounded-xl px-4 py-3 text-sm font-semibold shadow-2xl ring-1 transition-all",
            toast.tone === "success"
              ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
              : "bg-red-50 text-red-800 ring-red-200",
          )}
        >
          {toast.text}
        </div>
      ) : null}

      <Card className="space-y-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <h2 className="text-lg font-bold text-ink">Danh sách sản phẩm</h2>
            <p className="mt-1 text-sm text-slate-500">
              Kho đang chọn: <span className="font-semibold text-ink">{activeProviderName}</span>.
              Đang xem {filteredProducts.length} / {providerScopedProducts.length} sản phẩm của kho.
            </p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 xl:w-auto xl:justify-end">
            <select
              aria-label="Lọc theo kho"
              className="h-10 min-w-44 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-ink outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              onChange={(event) => {
                setProviderFilter(event.target.value);
                setSelectedIds(new Set());
                setLoadingHealth(event.target.value !== "ALL" && event.target.value !== "OWN_STORE");
                setShowOwnProductForm(false);
                setEditingProductId(null);
                setDraft(null);
              }}
              value={providerFilter}
            >
              <option value="ALL">Tất cả kho</option>
              {providerOptions.map((provider) => (
                <option key={provider.code} value={provider.code}>{provider.name}</option>
              ))}
            </select>
            {activeProvider === "OWN_STORE" ? (
              <Button
                className="whitespace-nowrap"
                disabled={bulkSaving}
                onClick={() => setShowOwnProductForm((current) => !current)}
              >
                {showOwnProductForm ? <X size={15} /> : <Plus size={15} />}
                {showOwnProductForm ? "Đóng form" : "Thêm sản phẩm"}
              </Button>
            ) : null}
            {activeProvider !== "ALL" ? (
              <div className="grid grid-cols-2 gap-2">
                <Button className="min-w-24 whitespace-nowrap" disabled={bulkSaving} onClick={() => updateWarehouseVisibility(false)} variant="danger">
                  <EyeOff size={15} /> Ẩn kho
                </Button>
                <Button className="min-w-24 whitespace-nowrap" disabled={bulkSaving} onClick={() => updateWarehouseVisibility(true)} variant="secondary">
                  <Eye size={15} /> Hiện kho
                </Button>
              </div>
            ) : null}
            <div className="relative min-w-0 basis-full sm:min-w-72 sm:flex-1 xl:max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <Input
                className="pl-9"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Tìm sản phẩm, slug, kho..."
                value={query}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4" role="tablist" aria-label="Trạng thái hiển thị">
          <button
            className={cn(
              "inline-flex h-10 items-center gap-2 rounded-md px-4 text-sm font-bold transition",
              visibilityFilter === "ACTIVE"
                ? "bg-emerald-600 text-white shadow-sm"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200",
            )}
            onClick={() => { setVisibilityFilter("ACTIVE"); setSelectedIds(new Set()); }}
            role="tab"
            type="button"
          >
            <Eye size={15} /> Đang hiển thị <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs">{visibleCount}</span>
          </button>
          <button
            className={cn(
              "inline-flex h-10 items-center gap-2 rounded-md px-4 text-sm font-bold transition",
              visibilityFilter === "HIDDEN"
                ? "bg-slate-700 text-white shadow-sm"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200",
            )}
            onClick={() => { setVisibilityFilter("HIDDEN"); setSelectedIds(new Set()); }}
            role="tab"
            type="button"
          >
            <EyeOff size={15} /> Đang ẩn <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs">{hiddenCount}</span>
          </button>
        </div>

        {activeProvider !== "ALL" && activeProvider !== "OWN_STORE" ? (
          <div className="grid gap-3 border-t border-slate-200 pt-4 lg:grid-cols-[1fr_auto] lg:items-center">
            <div className="flex flex-wrap gap-2 text-sm">
              <span className={cn("rounded-md px-3 py-2 font-semibold", activeProviderRecord?.last_sync_status === "FAILED" ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-700") }>
                Sync: {activeProviderRecord?.last_sync_status === "SUCCESS" ? "Thành công" : activeProviderRecord?.last_sync_status === "FAILED" ? "Có lỗi" : activeProviderRecord?.last_sync_status === "RUNNING" ? "Đang chạy" : "Chưa chạy"}
                {activeProviderRecord?.last_synced_at ? ` · ${new Date(activeProviderRecord.last_synced_at).toLocaleString("vi-VN")}` : ""}
              </span>
              <span className={cn("rounded-md px-3 py-2 font-semibold", outOfStockCount ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700") }>
                {outOfStockCount ? `${outOfStockCount} sản phẩm lỗi/hết hàng` : "Không có cảnh báo tồn kho"}
              </span>
              <span className={cn("rounded-md px-3 py-2 font-semibold", activeBalance?.status === "ERROR" || lowBalance ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-700") }>
                {loadingHealth ? "Đang kiểm tra số dư..." : activeBalance?.status === "OK" ? `Số dư: ${activeBalance.amountText ?? (activeBalance.vndAmount !== undefined ? formatCurrency(activeBalance.vndAmount) : `${activeBalance.amount ?? 0} ${activeBalance.currency ?? ""}`)}` : activeBalance?.message ?? "Chưa có dữ liệu số dư"}
              </span>
            </div>
            <Button disabled={syncing} onClick={syncActiveProvider} variant="secondary">
              <RefreshCw className={syncing ? "animate-spin" : ""} size={15} />
              {syncing ? "Đang sync" : "Sync kho"}
            </Button>
            {(activeProviderRecord?.last_sync_status === "FAILED" || activeBalance?.status === "ERROR" || lowBalance) ? (
              <p className="flex items-center gap-2 text-sm font-semibold text-red-700 lg:col-span-2">
                <AlertTriangle size={16} /> {activeProviderRecord?.last_sync_message ?? activeBalance?.message ?? "Số dư kho đang thấp"}
              </p>
            ) : null}
          </div>
        ) : null}

        {message ? <p className="text-sm font-semibold text-slate-600">{message}</p> : null}
      </Card>

      {activeProvider === "OWN_STORE" && showOwnProductForm ? (
        <Card className="border-pink-200 bg-pink-50/40">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-ink">Thêm sản phẩm vào Kho của tôi</h3>
              <p className="mt-1 text-sm text-slate-500">Giá bán để trống sẽ tự động bằng giá vốn + 20.000đ.</p>
            </div>
            <Button onClick={() => setShowOwnProductForm(false)} variant="secondary">
              <X size={15} /> Đóng
            </Button>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="lg:col-span-2">
              <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Tên sản phẩm</label>
              <Input value={ownProductDraft.name} onChange={(event) => setOwnProductDraft((current) => ({ ...current, name: event.target.value }))} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Giá vốn</label>
              <Input inputMode="numeric" placeholder="Ví dụ 50000 hoặc 50k" value={ownProductDraft.costPrice} onChange={(event) => setOwnProductDraft((current) => ({ ...current, costPrice: event.target.value }))} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Giá bán shop</label>
              <Input inputMode="numeric" placeholder="Để trống để cộng tự động 20.000đ" value={ownProductDraft.sellPrice} onChange={(event) => setOwnProductDraft((current) => ({ ...current, sellPrice: event.target.value }))} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Giá gốc để so sánh</label>
              <Input inputMode="numeric" placeholder="Để trống nếu không giảm giá" value={ownProductDraft.compareAtPrice} onChange={(event) => setOwnProductDraft((current) => ({ ...current, compareAtPrice: event.target.value }))} />
            </div>
            <div className="lg:col-span-2">
              <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Mô tả</label>
              <textarea className="min-h-24 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-ink outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-100" value={ownProductDraft.description} onChange={(event) => setOwnProductDraft((current) => ({ ...current, description: event.target.value }))} />
            </div>
            <div className="lg:col-span-2">
              <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Bảo hành</label>
              <select className="h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-ink" value={ownProductDraft.warrantyPolicy} onChange={(event) => setOwnProductDraft((current) => ({ ...current, warrantyPolicy: event.target.value }))}>
                {WARRANTY_OPTIONS.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <Button disabled={bulkSaving} onClick={createOwnProduct}>
              <Plus size={15} /> {bulkSaving ? "Đang tạo..." : "Tạo sản phẩm"}
            </Button>
          </div>
        </Card>
      ) : null}

      <Card className="relative p-0">
        {selectedIds.size > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 p-3">
            <strong className="mr-2 text-sm text-ink">Đã chọn {selectedIds.size}</strong>
            <Button disabled={bulkSaving} onClick={() => runBulkAction("visibility", true)} variant="secondary"><Eye size={15} /> Hiện</Button>
            <Button disabled={bulkSaving} onClick={() => runBulkAction("visibility", false)} variant="secondary"><EyeOff size={15} /> Ẩn</Button>
            <Button disabled={bulkSaving} onClick={() => runBulkAction("featured", true)} variant="secondary"><Flame size={15} /> Bán chạy</Button>
            <Button disabled={bulkSaving} onClick={() => runBulkAction("featured", false)} variant="secondary">Bỏ bán chạy</Button>
            <select className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold" onChange={(event) => setBulkWarranty(event.target.value)} value={bulkWarranty}>
              <option value="">Bỏ thông tin bảo hành</option>
              {WARRANTY_OPTIONS.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
            <Button disabled={bulkSaving} onClick={() => runBulkAction("warranty", bulkWarranty)} variant="secondary">Áp dụng bảo hành</Button>
            <Button onClick={() => setSelectedIds(new Set())} variant="secondary"><X size={15} /> Bỏ chọn</Button>
          </div>
        ) : null}
        {isProviderSwitching ? (
          <div className="absolute inset-x-0 top-0 z-20 flex h-12 items-center justify-center gap-2 bg-white/90 text-xs font-semibold text-slate-600 backdrop-blur-sm">
            <LoaderCircle className="animate-spin text-emerald-600" size={15} /> Đang chuyển kho
          </div>
        ) : null}
        <div className={cn("table-scroll transition-opacity", isProviderSwitching && "opacity-50")}>
          <table className="w-full min-w-[1160px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <th className="w-12 px-4 py-3">
                  <input aria-label="Chọn tất cả sản phẩm đang xem" checked={visibleRows.length > 0 && visibleRows.every((product) => selectedIds.has(product.id))} onChange={(event) => setSelectedIds((current) => { const next = new Set(current); for (const product of visibleRows) { if (event.target.checked) next.add(product.id); else next.delete(product.id); } return next; })} type="checkbox" />
                </th>
                <th className="px-4 py-3 font-semibold">Sản phẩm</th>
                <th className="px-4 py-3 font-semibold">Kho</th>
                <th className="px-4 py-3 font-semibold">Giá vốn kho</th>
                <th className="px-4 py-3 font-semibold">Giá bán shop</th>
                <th className="px-4 py-3 font-semibold">Trạng thái</th>
                <th className="px-4 py-3 font-semibold">Hiển thị</th>
                <th className="px-4 py-3 font-semibold">Bán chạy</th>
                <th className="px-4 py-3 font-semibold">Hành động</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((product) => {
                const isEditing = editingProductId === product.id && draft;
                const isSaving = savingProductId === product.id;

                return (
                  <Fragment key={product.id}>
                    <tr
                      className="provider-product-row border-b border-slate-100 transition-colors"
                      style={{ "--provider-accent": providerAccentColor(product) } as CSSProperties}
                    >
                      <td className="px-4 py-3">
                        <input aria-label={`Chọn ${product.name}`} checked={selectedIds.has(product.id)} onChange={(event) => setSelectedIds((current) => { const next = new Set(current); if (event.target.checked) next.add(product.id); else next.delete(product.id); return next; })} type="checkbox" />
                      </td>
                      <td className="max-w-[360px] px-4 py-3">
                        <button className="group/product block w-full text-left" onClick={() => openEditor(product)} type="button">
                          <span className="flex items-start gap-2">
                            <span className="line-clamp-2 font-semibold text-ink group-hover/product:text-emerald-700">{product.name}</span>
                            <Pencil className="mt-0.5 shrink-0 text-slate-300 group-hover/product:text-emerald-600" size={13} />
                          </span>
                          <span className="mt-1 block text-xs text-slate-400">{product.slug}</span>
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1",
                            providerBadgeClass(product),
                          )}
                        >
                          {providerCode(product)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {formatCurrency(product.cost_price)}
                      </td>
                      <td className="px-4 py-3 font-semibold text-emerald-700">
                        {product.sell_price > 0 ? formatCurrency(product.sell_price) : "Liên hệ"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={product.stock_status === "AVAILABLE" ? "green" : "amber"}>
                          {getStockStatusLabel(product.stock_status)}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={product.is_active ? "green" : "gray"}>
                          {product.is_active ? "Đang hiện" : "Đang ẩn"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={product.is_featured ? "red" : "gray"}>
                          {product.is_featured ? "Bán chạy" : "Bình thường"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-2">
                          <Button
                            disabled={isSaving}
                            onClick={() =>
                              updateProduct(
                                product,
                                { is_active: !product.is_active },
                                `${product.is_active ? "Đã ẩn" : "Đã hiện"} ${product.name}`,
                              )
                            }
                            variant="secondary"
                          >
                            {product.is_active ? <EyeOff size={15} /> : <Eye size={15} />}
                            {product.is_active ? "Ẩn" : "Hiện"}
                          </Button>
                          <Button
                            disabled={isSaving}
                            onClick={() =>
                              updateProduct(
                                product,
                                { is_featured: !product.is_featured },
                                `${product.is_featured ? "Đã bỏ bán chạy" : "Đã gắn bán chạy"} ${
                                  product.name
                                }`,
                              )
                            }
                            variant={product.is_featured ? "danger" : "secondary"}
                          >
                            <Flame size={15} />
                            {product.is_featured ? "Bỏ bán chạy" : "Bán chạy"}
                          </Button>
                          {providerCode(product) === "OWN_STORE" ? (
                            <Button disabled={isSaving} onClick={() => deleteOwnProduct(product)} variant="danger">
                              <Trash2 size={15} /> Xóa
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                    {isEditing ? (
                      <tr>
                        <td className="p-0" colSpan={9}>
                          <button aria-label="Đóng modal sản phẩm" className="fixed inset-0 z-[70] cursor-default bg-slate-950/60 backdrop-blur-sm" onClick={() => openEditor(product)} type="button" />
                          <div className="pointer-events-none fixed inset-0 z-[80] grid place-items-center p-4">
                          <div aria-label={`Chỉnh sửa ${product.name}`} aria-modal="true" className="pointer-events-auto relative grid max-h-[92vh] w-full max-w-6xl gap-4 overflow-y-auto rounded-lg border border-slate-200 bg-white p-5 shadow-2xl lg:grid-cols-2" role="dialog">
                            <button aria-label="Đóng" className="absolute right-4 top-4 z-10 grid h-9 w-9 place-items-center rounded-md bg-slate-900 text-white hover:bg-red-500" onClick={() => openEditor(product)} type="button"><X size={16} /></button>
                            <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                              <div className="flex items-center justify-between gap-3">
                                <div>
                                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                                    Sản phẩm kho/API
                                  </p>
                                  <p className="mt-1 text-xs text-slate-500">
                                    Dữ liệu gốc lấy từ provider, chỉ đọc để không lệch giá vốn và mã hàng.
                                  </p>
                                </div>
                                <Badge tone="gray">Read only</Badge>
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
                                  Tên sản phẩm gốc
                                </label>
                                <Input
                                  className="border-slate-300 bg-slate-100 text-slate-500"
                                  disabled
                                  value={product.provider_product?.name ?? product.name}
                                />
                              </div>
                              <div className="grid gap-3 sm:grid-cols-2">
                                <div>
                                  <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
                                    Giá vốn kho
                                  </label>
                                  <Input
                                    className="border-slate-300 bg-slate-100 text-slate-500"
                                    disabled
                                    value={formatCurrency(product.cost_price)}
                                  />
                                </div>
                                <div>
                                  <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
                                    Kho nguồn
                                  </label>
                                  <Input
                                    className="border-slate-300 bg-slate-100 text-slate-500"
                                    disabled
                                    value={providerName(product)}
                                  />
                                </div>
                              </div>
                              <div className="grid gap-3 sm:grid-cols-2">
                                <div>
                                  <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
                                    Tồn kho API
                                  </label>
                                  <Input
                                    className="border-slate-300 bg-slate-100 text-slate-500"
                                    disabled
                                    value={stockValue(product)}
                                  />
                                </div>
                                <div>
                                  <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
                                    Danh mục kho
                                  </label>
                                  <Input
                                    className="border-slate-300 bg-slate-100 text-slate-500"
                                    disabled
                                    value={categoryValue(product)}
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
                                  ID sản phẩm kho
                                </label>
                                <Input
                                  className="border-slate-300 bg-slate-100 font-mono text-xs text-slate-500"
                                  disabled
                                  value={product.external_product_id ?? "Không có"}
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">
                                  Base URL provider
                                </label>
                                <Input
                                  className="border-slate-300 bg-slate-100 font-mono text-xs text-slate-500"
                                  disabled
                                  value={
                                    product.provider?.base_url ??
                                    product.provider_product?.provider?.base_url ??
                                    "Không có"
                                  }
                                />
                              </div>
                            </div>

                            <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                              <div className="flex items-center justify-between gap-3">
                                <div>
                                  <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">
                                    Sản phẩm của tôi
                                  </p>
                                  <p className="mt-1 text-xs text-emerald-700/80">
                                    Dữ liệu đăng bán riêng của shop, khách sẽ thấy phần này trên web.
                                  </p>
                                </div>
                                <Badge tone="green">Editable</Badge>
                              </div>
                              <div>
                                {providerCode(product) === "OWN_STORE" ? (
                                  <div className="mb-4">
                                    <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-emerald-700">
                                      Giá vốn của tôi
                                    </label>
                                    <Input
                                      className="border-emerald-300 bg-white"
                                      inputMode="numeric"
                                      onChange={(event) => updateDraft({ costPrice: event.target.value })}
                                      placeholder="Ví dụ 50000 hoặc 50k"
                                      value={draft.costPrice}
                                    />
                                  </div>
                                ) : null}
                                <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-emerald-700">
                                  Tên đăng bán
                                </label>
                                <Input
                                  className="border-emerald-200 bg-white"
                                  onChange={(event) => updateDraft({ name: event.target.value })}
                                  value={draft.name}
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-emerald-700">
                                  Giá bán của shop
                                </label>
                                <Input
                                  className="border-emerald-300 bg-white font-semibold text-emerald-800"
                                  inputMode="numeric"
                                  onChange={(event) =>
                                    updateDraft({ sellPrice: event.target.value })
                                  }
                                  placeholder="Ví dụ 12000 hoặc 12k"
                                  type="text"
                                  value={draft.sellPrice}
                                />
                                <p className="mt-1 text-xs text-emerald-700/70">
                                  {moneyInputHint()}
                                </p>
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-emerald-700">
                                  Giá gốc / giá niêm yết
                                </label>
                                <Input
                                  className="border-emerald-300 bg-white"
                                  inputMode="numeric"
                                  onChange={(event) => updateDraft({ compareAtPrice: event.target.value })}
                                  placeholder="Để trống nếu sản phẩm không giảm giá"
                                  value={draft.compareAtPrice}
                                />
                                <p className="mt-1 text-xs text-emerald-700/70">Chỉ hiện phần trăm giảm khi giá này lớn hơn giá bán shop.</p>
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-cyan-700">
                                  Mô tả / chi tiết sản phẩm shop
                                </label>
                                <textarea
                                  className="min-h-28 w-full rounded-md border border-cyan-200 bg-cyan-50/70 px-3 py-2 text-sm text-ink outline-none transition placeholder:text-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-100"
                                  onChange={(event) =>
                                    updateDraft({ description: event.target.value })
                                  }
                                  placeholder="Nhập mô tả khách sẽ thấy ở trang chi tiết..."
                                  value={draft.description}
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-amber-700">
                                  Chính sách bảo hành
                                </label>
                                <select
                                  className="h-11 w-full rounded-md border border-amber-300 bg-white px-3 text-sm font-semibold text-ink outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100"
                                  onChange={(event) =>
                                    updateDraft({ warrantyPolicy: event.target.value })
                                  }
                                  value={draft.warrantyPolicy}
                                >
                                  {WARRANTY_OPTIONS.map((option) => <option key={option} value={option}>{option}</option>)}
                                </select>
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-emerald-700">
                                  Mức hỗ trợ
                                </label>
                                <Input
                                  className="border-emerald-200 bg-white"
                                  onChange={(event) =>
                                    updateDraft({ supportLevel: event.target.value })
                                  }
                                  placeholder="STANDARD / PREMIUM / ZALO..."
                                  value={draft.supportLevel}
                                />
                              </div>
                              <div className="flex justify-end">
                                <Button disabled={isSaving} onClick={() => saveDraft(product)}>
                                  {isSaving ? <LoaderCircle className="animate-spin" size={15} /> : <Save size={15} />}
                                  {isSaving ? "Đang lưu..." : "Lưu cấu hình"}
                                </Button>
                              </div>
                            </div>
                          </div>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
              {filteredProducts.length === 0 ? (
                <tr>
                  <td className="px-4 py-8 text-center text-slate-500" colSpan={9}>
                    Không có sản phẩm {visibilityFilter === "ACTIVE" ? "đang hiển thị" : "đang ẩn"} phù hợp bộ lọc hiện tại.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        {visibleRows.length < filteredProducts.length ? (
          <div className="flex justify-center border-t border-slate-200 p-4">
            <Button onClick={() => setVisibleState({ count: (visibleState.key === resultKey ? visibleState.count : 20) + 20, key: resultKey })} variant="secondary">
              Xem thêm {Math.min(20, filteredProducts.length - visibleRows.length)} sản phẩm
            </Button>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
