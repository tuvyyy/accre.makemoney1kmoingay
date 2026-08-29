"use client";

import {
  AlertTriangle,
  ChevronDown,
  Globe2,
  Mail,
  MessageCircle,
  PackageCheck,
  PackageOpen,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { Input } from "@/components/ui/Input";
import { moneyInputHint, parseMoneyInput } from "@/lib/money";
import { cn, formatCurrency } from "@/lib/utils";
import { WARRANTY_OPTIONS } from "@/lib/warranty";
import type { ProductInventoryStats } from "@/types/inventory";
import type { CheckoutInputMode, FulfillmentType, Product } from "@/types/products";
import { hasKnownProductCost, productAttentionReason, productProviderCode } from "./product-helpers";
import { ProductDescriptionEditor } from "./ProductDescriptionEditor";

export type ProductDraft = {
  checkoutInputMode: CheckoutInputMode;
  compareAtPrice: string;
  description: string;
  fulfillmentMode: FulfillmentType;
  isActive: boolean;
  name: string;
  sellPrice: string;
  showOnTelegram: boolean;
  showOnWeb: boolean;
  supportLevel: string;
  warrantyPolicy: string;
};

type Props = {
  draft: ProductDraft;
  onChange: Dispatch<SetStateAction<ProductDraft>>;
  onManageInventory?: () => void;
  product: Product | null;
};

const selectClass = "h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-ink outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/10";

function SectionTitle({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return <div>
    <h4 className="text-sm font-bold text-ink">{children}</h4>
    {hint ? <p className="mt-0.5 text-xs text-slate-500">{hint}</p> : null}
  </div>;
}

function ChoiceCard({
  checked, description, icon: Icon, label, onChange,
}: {
  checked: boolean;
  description: string;
  icon: typeof Globe2;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return <label className={cn(
    "flex cursor-pointer items-start gap-3 rounded-md border px-3 py-3 transition",
    checked ? "border-emerald-300 bg-emerald-50/60" : "border-slate-200 bg-white hover:border-slate-300",
  )}>
    <input checked={checked} className="mt-1" onChange={(event) => onChange(event.target.checked)} type="checkbox" />
    <Icon className={checked ? "text-emerald-700" : "text-slate-400"} size={17} />
    <span className="min-w-0">
      <strong className="block text-sm text-ink">{label}</strong>
      <small className="mt-0.5 block text-xs leading-4 text-slate-500">{description}</small>
    </span>
  </label>;
}

export function ShopProductPanel({ draft, onChange, onManageInventory, product }: Props) {
  const sellPrice = parseMoneyInput(draft.sellPrice) ?? 0;
  const cost = hasKnownProductCost(product) ? Number(product?.cost_price) : null;
  const profit = cost == null ? null : sellPrice - cost;
  const margin = cost == null || sellPrice <= 0 ? null : (profit! / sellPrice) * 100;
  const attention = product
    ? productAttentionReason({ ...product, is_active: draft.isActive, sell_price: sellPrice })
    : null;
  const savedLocalInventory = product?.fulfillment_mode === "LOCAL_INVENTORY";
  const linkedSource = Boolean(product && productProviderCode(product) !== "OWN_STORE");
  const [advancedOpen, setAdvancedOpen] = useState(Boolean(
    draft.description || draft.supportLevel !== "STANDARD" || draft.warrantyPolicy !== "Không bảo hành",
  ));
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

  return <div className="space-y-4">
    {attention ? <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-semibold leading-5 text-amber-800"><AlertTriangle className="mt-0.5 shrink-0" size={14} />{attention}.</div> : null}

    <section className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
      <SectionTitle hint="Những thông tin chính khách nhìn thấy khi chọn sản phẩm.">Thông tin cơ bản</SectionTitle>
      <div className="mt-4 space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-ink">Tên hiển thị <span className="text-red-500">*</span></span>
          <Input autoFocus className="h-10" onChange={(event) => onChange((value) => ({ ...value, name: event.target.value }))} placeholder="Ví dụ: Tài khoản Canva Pro 1 năm" value={draft.name} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-ink">Giá bán <span className="text-red-500">*</span></span>
            <Input className="h-10" inputMode="numeric" onChange={(event) => onChange((value) => ({ ...value, sellPrice: event.target.value }))} placeholder="Ví dụ: 70k" value={draft.sellPrice} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-ink">Giá gốc <span className="font-normal text-slate-400">(tùy chọn)</span></span>
            <Input className="h-10" inputMode="numeric" onChange={(event) => onChange((value) => ({ ...value, compareAtPrice: event.target.value }))} placeholder="Chỉ nhập khi có giảm giá" value={draft.compareAtPrice} />
          </label>
        </div>
        <div className="rounded-md bg-slate-50 px-3 py-2 text-xs">
          {cost == null
            ? <span className="text-slate-500">{moneyInputHint()} · Chưa có giá vốn để tính lợi nhuận.</span>
            : <><span className="text-slate-500">Vốn {formatCurrency(cost)} → bán {formatCurrency(sellPrice)}</span><span className={cn("ml-2 font-bold", (profit ?? 0) > 0 ? "text-emerald-700" : "text-red-600")}>Lãi {(profit ?? 0) > 0 ? "+" : ""}{formatCurrency(profit ?? 0)}{margin == null ? "" : ` · ${margin.toFixed(1)}%`}</span></>}
        </div>
      </div>
    </section>

    <section className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
      <SectionTitle hint="Chọn nơi sản phẩm xuất hiện và có thể tạm ẩn bất kỳ lúc nào.">Nơi bán</SectionTitle>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <ChoiceCard checked={draft.showOnWeb} description="Hiện trong danh mục và trang sản phẩm" icon={Globe2} label="Website" onChange={(checked) => onChange((value) => ({ ...value, showOnWeb: checked }))} />
        <ChoiceCard checked={draft.showOnTelegram} description="Hiện trong bot và gửi thông báo khi mở bán" icon={MessageCircle} label="Telegram" onChange={(checked) => onChange((value) => ({ ...value, showOnTelegram: checked }))} />
      </div>
      <label className="mt-4 flex items-center justify-between gap-4 rounded-md border border-slate-200 px-3 py-3">
        <span>
          <strong className="block text-sm text-ink">Trạng thái bán</strong>
          <small className="mt-0.5 block text-xs text-slate-500">Sản phẩm ẩn sẽ không thể được khách mua.</small>
        </span>
        <select className="h-9 shrink-0 rounded-md border border-slate-200 bg-white px-3 text-sm font-semibold text-ink outline-none" onChange={(event) => onChange((value) => ({ ...value, isActive: event.target.value === "ACTIVE" }))} value={draft.isActive ? "ACTIVE" : "HIDDEN"}>
          <option value="ACTIVE">Đang bán</option>
          <option value="HIDDEN">Đang ẩn</option>
        </select>
      </label>
    </section>

    <section className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionTitle hint="Quyết định hệ thống lấy hàng ở đâu sau khi khách thanh toán.">Giao hàng</SectionTitle>
        {savedLocalInventory && draft.fulfillmentMode === "LOCAL_INVENTORY" && onManageInventory ? <button className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700" onClick={onManageInventory} type="button"><PackageOpen size={15} />Quản lý kho</button> : null}
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-ink">Cách giao hàng</span>
          <select className={selectClass} onChange={(event) => onChange((value) => ({ ...value, fulfillmentMode: event.target.value as FulfillmentType }))} value={draft.fulfillmentMode}>
            {linkedSource ? <option value="API">Tự động qua API nguồn</option> : null}
            <option value="LOCAL_INVENTORY">Tự động từ kho tài khoản</option>
            <option value="MANUAL">Admin giao thủ công</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-ink">Khách cần cung cấp</span>
          <select className={selectClass} onChange={(event) => onChange((value) => ({ ...value, checkoutInputMode: event.target.value as CheckoutInputMode }))} value={draft.checkoutInputMode}>
            <option value="NONE">Không cần thông tin thêm</option>
            <option value="EMAIL">Email nhận sản phẩm</option>
          </select>
        </label>
      </div>
      <div className="mt-3 flex gap-2 rounded-md bg-slate-50 px-3 py-2.5 text-xs leading-5 text-slate-600">
        {draft.checkoutInputMode === "EMAIL" ? <Mail className="mt-0.5 shrink-0 text-slate-400" size={15} /> : <PackageCheck className="mt-0.5 shrink-0 text-slate-400" size={15} />}
        {draft.checkoutInputMode === "EMAIL" ? "Checkout sẽ yêu cầu khách nhập email và lưu email cùng đơn hàng." : "Khách có thể thanh toán ngay mà không phải nhập thêm dữ liệu giao hàng."}
      </div>
      {draft.fulfillmentMode === "LOCAL_INVENTORY" && savedLocalInventory ? <p className="mt-3 text-xs font-medium text-slate-600">{inventoryStats ? <>Sẵn sàng <strong className="text-emerald-700">{inventoryStats.available}</strong> · Đã giao <strong>{inventoryStats.delivered}</strong> · Tạm khóa <strong>{inventoryStats.disabled}</strong> · Đang giữ <strong>{inventoryStats.reserved}</strong></> : "Đang tải số lượng kho…"}</p> : null}
      {draft.fulfillmentMode === "LOCAL_INVENTORY" && !savedLocalInventory ? <p className="mt-3 text-xs font-medium text-amber-700">Lưu sản phẩm trước, sau đó mở lại để nhập tài khoản vào kho.</p> : null}
    </section>

    <details className="group rounded-lg border border-slate-200 bg-white" onToggle={(event) => setAdvancedOpen(event.currentTarget.open)} open={advancedOpen}>
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-4 sm:px-5">
        <ShieldCheck className="text-slate-400" size={18} />
        <span className="min-w-0 flex-1"><strong className="block text-sm text-ink">Chính sách và mô tả</strong><small className="mt-0.5 block text-xs text-slate-500">Tùy chọn nâng cao, có thể bổ sung sau.</small></span>
        <ChevronDown className="text-slate-400 transition group-open:rotate-180" size={17} />
      </summary>
      <div className="space-y-4 border-t border-slate-100 px-4 py-4 sm:px-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Bảo hành</span><select className={selectClass} onChange={(event) => onChange((value) => ({ ...value, warrantyPolicy: event.target.value }))} value={draft.warrantyPolicy}>{WARRANTY_OPTIONS.map((option) => <option key={option}>{option}</option>)}</select></label>
          <label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Mức hỗ trợ</span><Input className="h-10" onChange={(event) => onChange((value) => ({ ...value, supportLevel: event.target.value }))} placeholder="STANDARD / PREMIUM" value={draft.supportLevel} /></label>
        </div>
        <div><span className="mb-1.5 block text-sm font-semibold text-ink">Mô tả trên shop</span><ProductDescriptionEditor onChange={(description) => onChange((value) => ({ ...value, description }))} value={draft.description} /></div>
      </div>
    </details>
  </div>;
}
