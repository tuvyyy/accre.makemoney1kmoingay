"use client";

import { Check, LoaderCircle, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { csrfHeader } from "@/lib/client/csrf";
import { parseMoneyInput } from "@/lib/money";
import { cn, formatCurrency } from "@/lib/utils";
import { normalizeWarrantyPolicy } from "@/lib/warranty";
import type { Product } from "@/types/products";
import type { Provider } from "@/types/providers";
import { hasKnownProductCost, productProviderCode, productProviderName, productStockText } from "./product-helpers";
import { ShopProductPanel, type ProductDraft } from "./ShopProductPanel";
import { SourceProductPanel } from "./SourceProductPanel";
import { ProductInventoryManager } from "./ProductInventoryManager";

const emptyDraft: ProductDraft = {
  compareAtPrice: "", description: "", isActive: true, name: "", sellPrice: "",
  showOnTelegram: false, showOnWeb: true, supportLevel: "STANDARD", warrantyPolicy: "Không bảo hành", fulfillmentMode: "MANUAL",
};

function draftFromProduct(product: Product): ProductDraft {
  return {
    compareAtPrice: product.compare_at_price ? String(product.compare_at_price) : "",
    description: product.description ?? "",
    isActive: product.is_active,
    name: product.name,
    sellPrice: String(product.sell_price ?? ""),
    showOnTelegram: product.show_on_telegram === true,
    showOnWeb: product.show_on_web !== false,
    supportLevel: product.support_level ?? "",
    warrantyPolicy: normalizeWarrantyPolicy(product.warranty_policy),
    fulfillmentMode: product.fulfillment_mode ?? product.fulfillment_type ?? "API",
  };
}

export function ProductEditorDrawer({
  initialTab = "SHOP", mode, onClose, onSaved, product, providers, notify,
}: {
  initialTab?: "SHOP" | "SOURCE";
  mode: "CREATE" | "EDIT";
  onClose: () => void;
  onSaved: (product: Product | null, created: boolean) => void;
  product: Product | null;
  providers: Provider[];
  notify: (tone: "success" | "error", text: string) => void;
}) {
  const initial = useMemo(() => product ? draftFromProduct(product) : emptyDraft, [product]);
  const [draft, setDraft] = useState(initial);
  const [initialDraft] = useState(initial);
  const [detail, setDetail] = useState<Product | null>(product);
  const [detailLoading, setDetailLoading] = useState(Boolean(product && productProviderCode(product) !== "OWN_STORE"));
  const [tab, setTab] = useState(initialTab);
  const [busy, setBusy] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const requestId = useRef(0);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initialDraft);
  const displayProduct = detail ?? product;
  const provider = displayProduct ? providers.find((item) => item.code === productProviderCode(displayProduct)) ?? null : null;

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, []);

  useEffect(() => {
    if (!product || productProviderCode(product) === "OWN_STORE") {
      return;
    }
    const current = ++requestId.current;
    const controller = new AbortController();
    void fetch(`/api/admin/products?id=${encodeURIComponent(product.id)}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.data) throw new Error(payload.message ?? "Không thể tải dữ liệu nguồn");
        if (requestId.current === current) setDetail(payload.data as Product);
      })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === "AbortError")) notify("error", error instanceof Error ? error.message : "Không thể tải dữ liệu nguồn");
      })
      .finally(() => { if (requestId.current === current) setDetailLoading(false); });
    return () => controller.abort();
  }, [notify, product]);

  function close() {
    if (busy) return;
    if (dirty) {
      setConfirmClose(true);
      return;
    }
    onClose();
  }

  async function save() {
    const sellPrice = parseMoneyInput(draft.sellPrice);
    const compareAtPrice = draft.compareAtPrice.trim() ? parseMoneyInput(draft.compareAtPrice) : null;
    if (!draft.name.trim() || sellPrice == null) return notify("error", "Tên và giá sản phẩm chưa hợp lệ");
    if (compareAtPrice != null && compareAtPrice <= sellPrice) return notify("error", "Giá gốc phải lớn hơn giá bán");
    const body = {
      compare_at_price: compareAtPrice,
      description: draft.description.trim() || null,
      is_active: draft.isActive,
      name: draft.name.trim(),
      sell_price: sellPrice,
      show_on_telegram: draft.showOnTelegram,
      show_on_web: draft.showOnWeb,
      support_level: draft.supportLevel.trim() || null,
      warranty_policy: draft.warrantyPolicy.trim() || null,
      fulfillment_mode: draft.fulfillmentMode,
      ...(mode === "EDIT" && product ? { product_id: product.id } : {}),
    };
    setBusy(true);
    try {
      const response = await fetch("/api/admin/products", {
        body: JSON.stringify(body),
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        method: mode === "EDIT" ? "PATCH" : "POST",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) throw new Error(payload.message ?? "Không thể lưu sản phẩm");
      const next = mode === "EDIT" && product ? { ...product, ...body } as Product : (payload.data?.product as Product | null) ?? null;
      notify("success", mode === "EDIT" ? `Đã lưu ${draft.name.trim()}` : "Đã tạo sản phẩm trong Kho của tôi");
      onSaved(next, mode === "CREATE");
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Không thể lưu sản phẩm");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button aria-label="Đóng trình chỉnh sửa" className="fixed inset-0 z-[90] bg-slate-950/45" onClick={close} type="button" />
    <aside aria-modal="true" className="fixed inset-y-0 right-0 z-[100] flex w-full flex-col border-l border-slate-200 bg-white shadow-2xl xl:w-[min(1180px,76vw)]" role="dialog">
      <header className="shrink-0 border-b border-slate-200 px-5 py-4 sm:px-6"><div className="flex items-start justify-between gap-4"><div><p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-600">{mode === "CREATE" ? "Kho của tôi" : "Cấu hình sản phẩm"}</p><h3 className="mt-0.5 text-lg font-bold text-ink">{mode === "CREATE" ? "Tạo sản phẩm riêng" : "Chỉnh sửa sản phẩm"}</h3></div><button aria-label="Đóng" className="grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100" onClick={close} type="button"><X size={18} /></button></div>
        {product ? <div className="mt-3 grid gap-x-4 gap-y-2 rounded-md border border-slate-200 bg-slate-50 px-4 py-2.5 sm:grid-cols-[minmax(0,1fr)_repeat(4,minmax(76px,auto))]"><div className="min-w-0"><span className="block text-[10px] font-semibold uppercase text-slate-400">Sản phẩm</span><p className="mt-0.5 truncate text-sm font-bold text-ink" title={product.name}>{product.name}</p></div><div><span className="block text-[10px] font-semibold uppercase text-slate-400">Nguồn</span><strong className="mt-0.5 block truncate text-xs text-slate-700">{productProviderName(product)}</strong></div><div><span className="block text-[10px] font-semibold uppercase text-slate-400">Vốn</span><strong className="mt-0.5 block text-xs text-slate-700">{hasKnownProductCost(product) ? formatCurrency(product.cost_price) : "—"}</strong></div><div><span className="block text-[10px] font-semibold uppercase text-slate-400">Kho</span><strong className="mt-0.5 block text-xs text-slate-700">{productStockText(product)}</strong></div><div><span className="block text-[10px] font-semibold uppercase text-slate-400">Trạng thái</span><strong className={cn("mt-0.5 block text-xs", product.is_active ? "text-emerald-700" : "text-slate-600")}>● {product.is_active ? "Đang bán" : "Đang ẩn"}</strong></div></div> : null}
      </header>
      {product && productProviderCode(product) !== "OWN_STORE" ? <div className="grid shrink-0 grid-cols-2 border-b border-slate-200 xl:hidden"><button className={cn("h-11 text-sm font-bold", tab === "SOURCE" ? "border-b-2 border-ink" : "text-slate-400")} onClick={() => setTab("SOURCE")} type="button">Nguồn API</button><button className={cn("h-11 text-sm font-bold", tab === "SHOP" ? "border-b-2 border-ink" : "text-slate-400")} onClick={() => setTab("SHOP")} type="button">Cấu hình shop</button></div> : null}
      <div className="min-h-0 flex-1 overflow-y-auto">{product && productProviderCode(product) !== "OWN_STORE" ? <div className="grid min-h-full xl:grid-cols-2">
        <section className={cn("bg-slate-50 px-5 py-5 sm:px-6 xl:block", tab !== "SOURCE" && "hidden")}>
          {displayProduct ? <SourceProductPanel loading={detailLoading} product={displayProduct} provider={provider} /> : null}
        </section>
        <section className={cn("border-l border-slate-200 px-5 py-5 sm:px-6 xl:block", tab !== "SHOP" && "hidden")}>
          <ShopProductPanel draft={draft} onChange={setDraft} onManageInventory={() => setInventoryOpen(true)} product={product} />
        </section>
      </div> : <section className="mx-auto w-full max-w-4xl px-5 py-6 sm:px-6"><ShopProductPanel draft={draft} onChange={setDraft} onManageInventory={() => setInventoryOpen(true)} product={product} /></section>}</div>
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3 sm:px-6"><p className="text-xs text-slate-400">Các thay đổi chỉ áp dụng sau khi lưu.</p><div className="flex gap-2"><Button className="h-10" disabled={busy} onClick={close} variant="secondary">Hủy</Button><Button className="h-10" disabled={busy || !dirty} onClick={() => void save()}>{busy ? <LoaderCircle className="animate-spin" size={16} /> : <Check size={16} />}{busy ? "Đang lưu…" : "Lưu thay đổi"}</Button></div></footer>
    </aside>
    {confirmClose ? <div className="fixed inset-0 z-[110] grid place-items-center bg-slate-950/20 p-4"><section className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-4 shadow-xl"><h4 className="font-bold text-ink">Bạn có thay đổi chưa lưu</h4><p className="mt-1 text-sm text-slate-500">Tiếp tục chỉnh sửa hoặc bỏ các thay đổi vừa nhập.</p><div className="mt-4 flex justify-end gap-2"><Button className="h-9" onClick={() => setConfirmClose(false)} variant="secondary">Tiếp tục chỉnh</Button><Button className="h-9" onClick={onClose} variant="danger">Bỏ thay đổi</Button></div></section></div> : null}
    {inventoryOpen && product ? <ProductInventoryManager onClose={() => setInventoryOpen(false)} productId={product.id} productName={draft.name} /> : null}
  </>;
}
