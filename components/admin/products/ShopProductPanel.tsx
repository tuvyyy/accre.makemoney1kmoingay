"use client";

import { AlertTriangle, PackageOpen } from "lucide-react";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/Input";
import { moneyInputHint, parseMoneyInput } from "@/lib/money";
import { cn, formatCurrency } from "@/lib/utils";
import { WARRANTY_OPTIONS } from "@/lib/warranty";
import type { Product } from "@/types/products";
import type { ProductInventoryStats } from "@/types/inventory";
import { hasKnownProductCost, productAttentionReason } from "./product-helpers";
import { ProductDescriptionEditor } from "./ProductDescriptionEditor";

export type ProductDraft = {
  compareAtPrice: string; description: string; isActive: boolean; name: string;
  sellPrice: string; showOnTelegram: boolean; showOnWeb: boolean;
  supportLevel: string; warrantyPolicy: string;
  fulfillmentMode: "API" | "LOCAL_INVENTORY" | "MANUAL";
};

const selectClass = "h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-ink outline-none focus:border-emerald-500";

export function ShopProductPanel({ draft, onChange, onManageInventory, product }: { draft: ProductDraft; onChange: React.Dispatch<React.SetStateAction<ProductDraft>>; onManageInventory?: () => void; product: Product | null }) {
  const sellPrice = parseMoneyInput(draft.sellPrice) ?? 0;
  const cost = hasKnownProductCost(product) ? Number(product?.cost_price) : null;
  const profit = cost == null ? null : sellPrice - cost;
  const margin = cost == null || sellPrice <= 0 ? null : (profit! / sellPrice) * 100;
  const attention = product ? productAttentionReason({ ...product, is_active: draft.isActive, sell_price: sellPrice }) : null;
  const savedLocalInventory = product?.fulfillment_mode === "LOCAL_INVENTORY";
  const [inventorySnapshot, setInventorySnapshot] = useState<{
    productId: string;
    stats: ProductInventoryStats;
  } | null>(null);
  const inventoryStats = product && inventorySnapshot?.productId === product.id
    ? inventorySnapshot.stats
    : null;

  useEffect(() => {
    if (!product || !savedLocalInventory) return;
    const controller = new AbortController();
    void fetch(`/api/admin/products/${encodeURIComponent(product.id)}/inventory?page=1&page_size=1`, {
      cache: "no-store",
      signal: controller.signal,
    }).then(async (response) => {
      const payload = await response.json().catch(() => null) as {
        data?: { stats?: ProductInventoryStats };
        ok?: boolean;
      } | null;
      if (response.ok && payload?.ok && payload.data?.stats) {
        setInventorySnapshot({ productId: product.id, stats: payload.data.stats });
      }
    }).catch(() => undefined);
    return () => controller.abort();
  }, [product, savedLocalInventory]);
  return <div>
    <div className="mb-4 flex items-center justify-between gap-3"><div><h4 className="text-sm font-bold uppercase tracking-wide text-ink">Cấu hình shop</h4><p className="mt-0.5 text-xs text-slate-400">Thông tin khách hàng nhìn thấy</p></div><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">Có thể chỉnh sửa</span></div>
    {attention ? <div className="mb-4 flex gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-semibold leading-5 text-amber-800"><AlertTriangle className="mt-0.5 shrink-0" size={14} />{attention}.</div> : null}
    <div className="space-y-4">
      <label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Tên hiển thị</span><Input className="h-10" onChange={(event) => onChange((value) => ({ ...value, name: event.target.value }))} value={draft.name} /></label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Giá bán</span><Input className="h-10" inputMode="numeric" onChange={(event) => onChange((value) => ({ ...value, sellPrice: event.target.value }))} placeholder="VD: 70k" value={draft.sellPrice} /></label>
        <label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Trạng thái</span><select className={selectClass} onChange={(event) => onChange((value) => ({ ...value, isActive: event.target.value === "ACTIVE" }))} value={draft.isActive ? "ACTIVE" : "HIDDEN"}><option value="ACTIVE">● Đang bán</option><option value="HIDDEN">Đang ẩn</option></select></label>
      </div>
      <div className="text-xs">{cost == null ? <span className="text-slate-400">Chưa có giá vốn để tính lợi nhuận.</span> : <><span className="text-slate-500">Vốn {formatCurrency(cost)} → Bán {formatCurrency(sellPrice)}</span><span className={cn("ml-2 font-semibold", (profit ?? 0) > 0 ? "text-emerald-700" : "text-red-600")}>Lãi {(profit ?? 0) > 0 ? "+" : ""}{formatCurrency(profit ?? 0)}{margin == null ? "" : ` · ${margin.toFixed(1)}%`}</span></>}</div>
      <label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Giá gốc so sánh <span className="font-normal text-slate-400">(tùy chọn)</span></span><Input className="h-10" inputMode="numeric" onChange={(event) => onChange((value) => ({ ...value, compareAtPrice: event.target.value }))} placeholder="Để trống nếu không giảm giá" value={draft.compareAtPrice} /><span className="mt-1 block text-xs text-slate-400">{moneyInputHint()}</span></label>
      <div className="border-t border-slate-200 pt-4"><p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">Chính sách bán</p><div className="grid gap-4 sm:grid-cols-2"><label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Bảo hành</span><select className={selectClass} onChange={(event) => onChange((value) => ({ ...value, warrantyPolicy: event.target.value }))} value={draft.warrantyPolicy}><option value="">Không hiển thị</option>{WARRANTY_OPTIONS.map((option) => <option key={option}>{option}</option>)}</select></label><label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Mức hỗ trợ</span><Input className="h-10" onChange={(event) => onChange((value) => ({ ...value, supportLevel: event.target.value }))} placeholder="STANDARD / PREMIUM" value={draft.supportLevel} /></label></div></div>
      <fieldset className="border-t border-slate-200 pt-4">
        <legend className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">Kênh bán</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex cursor-pointer items-center gap-3 rounded-md border border-slate-200 px-3 py-2.5">
            <input checked={draft.showOnWeb} onChange={(event) => onChange((value) => ({ ...value, showOnWeb: event.target.checked }))} type="checkbox" />
            <span><strong className="block text-sm text-ink">Website</strong><small className="text-xs text-slate-400">Hiện trong danh mục web</small></span>
          </label>
          <label className="flex cursor-pointer items-center gap-3 rounded-md border border-slate-200 px-3 py-2.5">
            <input checked={draft.showOnTelegram} onChange={(event) => onChange((value) => ({ ...value, showOnTelegram: event.target.checked }))} type="checkbox" />
            <span><strong className="block text-sm text-ink">Telegram</strong><small className="text-xs text-slate-400">Hiện trong bot bán hàng</small></span>
          </label>
        </div>
      </fieldset>
      <section className="border-t border-slate-200 pt-4">
        <div className="mb-3 flex items-center justify-between gap-3"><div><p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Kho giao hàng</p><p className="mt-1 text-xs text-slate-500">Chọn nguồn dùng để giao sau khi thanh toán.</p></div>{savedLocalInventory && draft.fulfillmentMode === "LOCAL_INVENTORY" && onManageInventory ? <button className="inline-flex h-9 items-center gap-2 rounded-md border border-emerald-700 bg-emerald-600 px-3 text-xs font-bold text-white shadow-sm transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40" onClick={onManageInventory} type="button"><PackageOpen aria-hidden="true" size={15} />Quản lý kho</button> : null}</div>
        <label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Cách giao hàng</span><select className={selectClass} onChange={(event) => onChange((value) => ({ ...value, fulfillmentMode: event.target.value as ProductDraft["fulfillmentMode"] }))} value={draft.fulfillmentMode}><option value="API">API nhà cung cấp</option><option value="LOCAL_INVENTORY">Tự động từ kho tài khoản</option><option value="MANUAL">Admin giao thủ công</option></select></label>
        {draft.fulfillmentMode === "LOCAL_INVENTORY" && savedLocalInventory ? <p className="mt-2 text-xs font-medium text-slate-600">{inventoryStats ? <>Sẵn sàng <strong className="text-emerald-700">{inventoryStats.available}</strong> · Đã giao <strong>{inventoryStats.delivered}</strong> · Tạm khóa <strong>{inventoryStats.disabled}</strong> · Đang giữ <strong>{inventoryStats.reserved}</strong></> : "Đang tải số lượng kho…"}</p> : null}
        {draft.fulfillmentMode === "LOCAL_INVENTORY" && !savedLocalInventory ? <p className="mt-2 text-xs text-amber-700">Lưu cách giao hàng trước, sau đó mở lại để nhập kho.</p> : null}
      </section>
      <div className="border-t border-slate-200 pt-4"><div className="mb-1.5 flex items-center justify-between gap-3"><span className="text-sm font-semibold text-ink">Mô tả shop</span><span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Định dạng</span></div><ProductDescriptionEditor onChange={(description) => onChange((value) => ({ ...value, description }))} value={draft.description} /></div>
    </div>
  </div>;
}
