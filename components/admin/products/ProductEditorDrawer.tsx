"use client";

import { Check, LoaderCircle, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { csrfHeader } from "@/lib/client/csrf";
import { parseMoneyInput } from "@/lib/money";
import { cn } from "@/lib/utils";
import { isWarrantyPolicy, validTerms } from "@/lib/warranty";
import type { Product } from "@/types/products";
import type { Provider } from "@/types/providers";
import { productProviderCode } from "./product-helpers";
import { ShopProductPanel, type ProductDraft } from "./ShopProductPanel";
import { SourceProductPanel } from "./SourceProductPanel";
import { ProductInventoryManager } from "./ProductInventoryManager";

const emptyDraft: ProductDraft = {
  compareAtPrice: "", description: "", isActive: true, name: "", sellPrice: "",
  showOnTelegram: false, showOnWeb: true, supportLevel: "STANDARD", warrantyPolicy: "Không bảo hành", fulfillmentMode: "LOCAL_INVENTORY",
  checkoutInputMode: "NONE", terms: { usage: null, remedies: [], conditions: "" }, sourcePolicy: "",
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
    warrantyPolicy: product.warranty_policy || "",
    terms: product.warranty_terms ?? emptyDraft.terms,
    sourcePolicy: product.source_warranty_policy || "",
    fulfillmentMode: product.fulfillment_mode ?? product.fulfillment_type ?? "API",
    checkoutInputMode: product.checkout_input_mode === "EMAIL" ? "EMAIL" : "NONE",
  };
}

export function ProductEditorDrawer({
  initialTab = "SHOP", canEdit, basedOn, mode, onClose, onSaved, product, providers, notify,
}: {
  canEdit: boolean;
  basedOn?: string;
  initialTab?: "SHOP" | "SOURCE";
  mode: "CREATE" | "EDIT";
  onClose: () => void;
  onSaved: (product: Product | null, created: boolean) => void;
  product: Product | null;
  providers: Provider[];
  notify: (tone: "success" | "error", text: string) => void;
}) {
  const initial = useMemo<ProductDraft>(() => {
    if (product) return draftFromProduct(product);
    if (basedOn) return { ...emptyDraft, name: basedOn, fulfillmentMode: "MANUAL" };
    return emptyDraft;
  }, [product, basedOn]);
  const [draft, setDraft] = useState(initial);
  const [initialDraft] = useState(initial);
  const [detail, setDetail] = useState<Product | null>(product);
  const [detailLoading, setDetailLoading] = useState(Boolean(product && productProviderCode(product) !== "OWN_STORE"));
  const [tab, setTab] = useState<"SHOP" | "WARRANTY" | "CONTENT" | "SOURCE">(initialTab);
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
    if (!product || productProviderCode(product) === "OWN_STORE") return;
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
    if (!canEdit) return;
    const sellPrice = parseMoneyInput(draft.sellPrice);
    const compareAtPrice = draft.compareAtPrice.trim() ? parseMoneyInput(draft.compareAtPrice) : null;
    if (!draft.name.trim() || sellPrice == null) return notify("error", "Tên và giá sản phẩm chưa hợp lệ");
    if (compareAtPrice != null && compareAtPrice <= sellPrice) return notify("error", "Giá gốc phải lớn hơn giá bán");
    const changedPolicy = mode === "CREATE" || draft.warrantyPolicy !== initialDraft.warrantyPolicy;
    const changedTerms = mode === "CREATE" || JSON.stringify(draft.terms) !== JSON.stringify(initialDraft.terms);
    const changedSource = linkedSource && draft.sourcePolicy !== initialDraft.sourcePolicy;
    if ((changedPolicy && !isWarrantyPolicy(draft.warrantyPolicy)) || !validTerms(draft.terms)
      || (changedSource && draft.sourcePolicy && !isWarrantyPolicy(draft.sourcePolicy))
      || (draft.warrantyPolicy === "Bảo hành full" && !draft.terms.usage && (changedPolicy || changedTerms))) {
      setTab("WARRANTY");
      return notify("error", "Kiểm tra lại thời hạn sử dụng và bảo hành.");
    }
    const body = {
      compare_at_price: compareAtPrice,
      description: draft.description.trim() || null,
      is_active: draft.isActive,
      name: draft.name.trim(),
      sell_price: sellPrice,
      show_on_telegram: draft.showOnTelegram,
      show_on_web: draft.showOnWeb,
      support_level: draft.supportLevel.trim() || null,
      ...(changedPolicy ? { warranty_policy: draft.warrantyPolicy } : {}),
      ...(changedTerms || changedPolicy ? { warranty_terms: draft.warrantyPolicy === "Không bảo hành"
        ? { ...draft.terms, remedies: [], conditions: "" } : draft.terms } : {}),
      ...(changedSource ? { source_warranty_policy: draft.sourcePolicy || null } : {}),
      fulfillment_mode: draft.fulfillmentMode,
      checkout_input_mode: draft.checkoutInputMode,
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

  const linkedSource = Boolean(product && productProviderCode(product) !== "OWN_STORE");

  return <>
    <button aria-label="Đóng trình chỉnh sửa" className="fixed inset-0 z-[90] bg-slate-950/45" onClick={close} type="button" />
    <aside aria-modal="true" className="fixed inset-y-0 right-0 z-[100] sm:rounded-l-2xl flex h-[100dvh] w-full max-w-[1120px] flex-col overscroll-contain border-l border-slate-200 bg-white shadow-2xl sm:w-[calc(100vw-1.5rem)] lg:w-[min(1120px,calc(100vw-3rem))]" role="dialog">
      <header className="shrink-0 border-b border-slate-200 px-4 py-3 sm:px-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-700">{mode === "CREATE" ? "Kho của tôi · Sản phẩm mới" : canEdit ? "Chỉnh sửa sản phẩm" : "Chi tiết sản phẩm"}</p>
            <h3 className="mt-1 truncate text-lg font-bold text-ink" title={draft.name || undefined}>{draft.name || "Tạo sản phẩm thủ công"}</h3>
          </div>
          <button aria-label="Đóng" className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-slate-100" onClick={close} type="button"><X size={18} /></button>
        </div>
      </header>
      {basedOn && <p className="shrink-0 border-b border-emerald-100 bg-emerald-50 px-5 py-3 text-sm text-emerald-800">
        Chỉ tên được điền sẵn. Hãy đặt giá và bảo hành cho sản phẩm tự làm. Bản API vẫn bán riêng.
      </p>}
      <nav aria-label="Chỉnh sửa sản phẩm" className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 bg-white px-2 sm:px-5">
        {([["SHOP", "Thông tin bán"], ["WARRANTY", "Giao & bảo hành"], ["CONTENT", "Nội dung"], ["SOURCE", "Nguồn API"]] as const)
          .map(([key, title]) => key === "SOURCE" && !linkedSource ? null :
            <button key={key} aria-pressed={tab === key} className={cn("shrink-0 border-b-2 px-2 py-3 text-xs font-bold sm:px-4 sm:text-sm", tab === key ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-800")}
              onClick={() => setTab(key)} type="button">{title}</button>)}
      </nav>
      <div key={tab} className="min-h-0 flex-1 overflow-y-auto bg-slate-50/50">
        {linkedSource && tab === "SOURCE" ? <section className="mx-auto w-full max-w-5xl px-4 py-4 sm:px-5">{displayProduct ? <SourceProductPanel loading={detailLoading} product={displayProduct} provider={provider} /> : null}</section> : <section className="mx-auto w-full max-w-none px-3 py-3 sm:px-5 sm:py-4"><fieldset disabled={!canEdit} className="min-w-0"><ShopProductPanel tab={tab} draft={draft} onChange={setDraft} onManageInventory={() => setInventoryOpen(true)} product={displayProduct} /></fieldset></section>}
      </div>
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-2.5 sm:px-5">
        <p className="text-xs text-slate-400">{dirty ? "Có thay đổi chưa lưu" : "Chưa có thay đổi"}</p>
        <div className="flex gap-2"><Button className="h-10" disabled={busy} onClick={close} variant="secondary">Hủy</Button><Button className="h-10 rounded-lg bg-emerald-700 text-white hover:bg-emerald-800" disabled={!canEdit || busy || !dirty} onClick={() => void save()}>{busy ? <LoaderCircle className="animate-spin" size={16} /> : <Check size={16} />}{busy ? "Đang lưu…" : mode === "CREATE" ? "Tạo sản phẩm" : "Lưu thay đổi"}</Button></div>
      </footer>
    </aside>
    {confirmClose ? <div className="fixed inset-0 z-[110] grid place-items-center bg-slate-950/20 p-4"><section className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-4 shadow-xl"><h4 className="font-bold text-ink">Bạn có thay đổi chưa lưu</h4><p className="mt-1 text-sm text-slate-500">Tiếp tục chỉnh sửa hoặc bỏ các thay đổi vừa nhập.</p><div className="mt-4 flex justify-end gap-2"><Button className="h-9" onClick={() => setConfirmClose(false)} variant="secondary">Tiếp tục chỉnh</Button><Button className="h-9" onClick={onClose} variant="danger">Bỏ thay đổi</Button></div></section></div> : null}
    {inventoryOpen && product ? <ProductInventoryManager onClose={() => setInventoryOpen(false)} productId={product.id} productName={draft.name} /> : null}
  </>;
}
