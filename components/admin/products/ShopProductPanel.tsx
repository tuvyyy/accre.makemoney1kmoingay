"use client";

import {
  AlertTriangle,
  Globe2,
  Mail,
  MessageCircle,
  PackageCheck,
  PackageOpen,
} from "lucide-react";
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { Input } from "@/components/ui/Input";
import { moneyInputHint, parseMoneyInput } from "@/lib/money";
import { cn, formatCurrency } from "@/lib/utils";
import { shortTerm } from "@/lib/warranty";
import { WarrantyEditor } from "./WarrantyEditor";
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
  packageTerm: string;
};

type Props = {
  tab: "SHOP" | "WARRANTY" | "CONTENT" | "SOURCE";
  draft: ProductDraft;
  onChange: Dispatch<SetStateAction<ProductDraft>>;
  onManageInventory?: () => void;
  product: Product | null;
};

const monthTerms = Array.from({ length: 12 }, (_, i) => `${i + 1} tháng`);
const otherTerms = ["1 ngày", "3 ngày", "7 ngày", "14 ngày", "15 ngày", "30 ngày", "1 năm", "2 năm", "3 năm"];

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
    checked ? "border-emerald-300 bg-white/80" : "border-slate-200 bg-slate-100/70 hover:border-slate-300",
  )}>
    <input checked={checked} className="mt-1" onChange={(event) => onChange(event.target.checked)} type="checkbox" />
    <Icon className={checked ? "text-emerald-700" : "text-slate-400"} size={17} />
    <span className="min-w-0">
      <strong className="block text-sm text-ink">{label}</strong>
      <small className="mt-0.5 block text-xs leading-4 text-slate-500">{description}</small>
    </span>
  </label>;
}

export function ShopProductPanel({ tab, draft, onChange, onManageInventory, product }: Props) {
  const savedTerm = product?.warranty_terms?.usage;
  const sellPrice = parseMoneyInput(draft.sellPrice) ?? 0;
  const linkedSource = Boolean(product && productProviderCode(product) !== "OWN_STORE");
  const cost = linkedSource && hasKnownProductCost(product) ? Number(product?.cost_price) : null;
  const profit = cost == null ? null : sellPrice - cost;
  const margin = cost == null || sellPrice <= 0 ? null : (profit! / sellPrice) * 100;
  const attention = product
    ? productAttentionReason({ ...product, is_active: draft.isActive, sell_price: sellPrice })
    : null;
  const savedLocalInventory = product?.fulfillment_mode === "LOCAL_INVENTORY";
  const [inventorySnapshot, setInventorySnapshot] = useState<{
    productId: string;
    stats: ProductInventoryStats;
  } | null>(null);
  const inventoryStats = product && inventorySnapshot && inventorySnapshot.productId === product.id
    ? inventorySnapshot.stats
    : null;

  useEffect(() => {
    if (tab !== "WARRANTY" || !product || !savedLocalInventory) return;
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
  }, [product, savedLocalInventory, tab]);

  if (tab === "CONTENT") return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <SectionTitle>Mô tả trên shop</SectionTitle>
    <div className="mt-4"><ProductDescriptionEditor onChange={(description) => onChange((value) => ({ ...value, description }))} value={draft.description} /></div>
  </section>;

  if (tab === "SHOP") return <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
    {attention ? <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-semibold leading-5 text-amber-800 lg:col-span-2"><AlertTriangle className="mt-0.5 shrink-0" size={14} />{attention}.</div> : null}

    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <SectionTitle hint="Tên và giá hiển thị cho khách hàng.">Thông tin cơ bản</SectionTitle>
      <div className="mt-3 space-y-3">
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-ink">Tên hiển thị <span className="text-red-500">*</span></span>
          <Input autoFocus className="h-10" onChange={(event) => onChange((value) => ({ ...value, name: event.target.value }))} placeholder="Ví dụ: Tài khoản Canva Pro 1 năm" value={draft.name} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-ink">Thời hạn gói</span>
          <select className={selectClass} value={draft.packageTerm}
            onChange={event => onChange(value => ({ ...value, packageTerm: event.target.value }))}>
            <option value="" disabled={Boolean(savedTerm && draft.warrantyPolicy === "Bảo hành full")}>Chưa đặt</option>
            {savedTerm && !monthTerms.includes(savedTerm) && !otherTerms.includes(savedTerm) &&
              <option value={savedTerm}>{shortTerm(savedTerm)}</option>}
            <optgroup label="Theo tháng">{monthTerms.map(term => <option key={term}>{term}</option>)}</optgroup>
            <optgroup label="Theo ngày hoặc năm">{otherTerms.map(term => <option key={term}>{term}</option>)}</optgroup>
          </select>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-ink">Giá bán <span className="text-red-500">*</span></span>
            <Input className="h-10" inputMode="numeric" onChange={(event) => onChange((value) => ({ ...value, sellPrice: event.target.value }))} placeholder="Ví dụ: 70k" value={draft.sellPrice} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-ink">Giá gốc <span className="font-normal text-slate-400">(tùy chọn)</span></span>
            <Input className="h-10" inputMode="numeric" onChange={(event) => onChange((value) => ({ ...value, compareAtPrice: event.target.value }))} placeholder="Chỉ nhập khi có giảm giá" value={draft.compareAtPrice} />
          </label>
        </div>
        <div className="rounded-md bg-white/80 px-3 py-2 text-xs ring-1 ring-inset ring-slate-200/70">
          {cost == null
            ? <span className="text-slate-500">{moneyInputHint()}{linkedSource ? " · Chưa có giá vốn để tính lợi nhuận." : ""}</span>
            : <><span className="text-slate-500">Vốn {formatCurrency(cost)} → bán {formatCurrency(sellPrice)}</span><span className={cn("ml-2 font-bold", (profit ?? 0) > 0 ? "text-emerald-700" : "text-red-600")}>Lãi {(profit ?? 0) > 0 ? "+" : ""}{formatCurrency(profit ?? 0)}{margin == null ? "" : ` · ${margin.toFixed(1)}%`}</span></>}
        </div>
      </div>
    </section>

    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <SectionTitle hint="Chọn kênh hiển thị và trạng thái bán.">Kênh bán</SectionTitle>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <ChoiceCard checked={draft.showOnWeb} description="Hiện trong danh mục và trang sản phẩm" icon={Globe2} label="Website" onChange={(checked) => onChange((value) => ({ ...value, showOnWeb: checked }))} />
        <ChoiceCard checked={draft.showOnTelegram} description="Hiện trong bot và gửi thông báo khi mở bán" icon={MessageCircle} label="Telegram" onChange={(checked) => onChange((value) => ({ ...value, showOnTelegram: checked }))} />
      </div>
      <label className="mt-3 flex items-center justify-between gap-4 rounded-md border border-emerald-200 bg-white/70 px-3 py-2.5">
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
  </div>;

  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionTitle>Giao hàng & bảo hành</SectionTitle>
        {savedLocalInventory && draft.fulfillmentMode === "LOCAL_INVENTORY" && onManageInventory ? <button className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700" onClick={onManageInventory} type="button"><PackageOpen size={15} />Quản lý kho</button> : null}
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-ink">Cách giao hàng</span>
          <select className={selectClass} onChange={(event) => onChange((value) => ({ ...value, fulfillmentMode: event.target.value as FulfillmentType }))} value={draft.fulfillmentMode}>
            {linkedSource ? <option value="API">Tự động qua API nguồn</option> : null}
            <option value="LOCAL_INVENTORY">Tự động từ kho tài khoản</option>
            <option value="MANUAL">Tự làm và giao thủ công</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-ink">Khách cần cung cấp</span>
          <select className={selectClass} onChange={(event) => onChange((value) => ({ ...value, checkoutInputMode: event.target.value as CheckoutInputMode }))} value={draft.checkoutInputMode}>
            <option value="NONE">Không cần thông tin thêm</option>
            <option value="EMAIL">Email nhận sản phẩm</option>
          </select>
        </label>
        <WarrantyEditor
          className={selectClass}
          original={product ? product.warranty_policy ?? "" : "Không bảo hành"}
          value={draft.warrantyPolicy}
          onChange={(warrantyPolicy) => onChange((value) => ({ ...value, warrantyPolicy }))}
        />
      </div>
      <div className="mt-3 flex gap-2 rounded-md bg-white/75 px-3 py-2 text-xs leading-5 text-slate-600 ring-1 ring-inset ring-sky-100">
        {draft.checkoutInputMode === "EMAIL" ? <Mail className="mt-0.5 shrink-0 text-slate-400" size={15} /> : <PackageCheck className="mt-0.5 shrink-0 text-slate-400" size={15} />}
        {draft.checkoutInputMode === "EMAIL" ? "Checkout sẽ yêu cầu khách nhập email và lưu email cùng đơn hàng." : "Khách có thể thanh toán ngay mà không phải nhập thêm dữ liệu giao hàng."}
      </div>
      {draft.fulfillmentMode === "LOCAL_INVENTORY" && savedLocalInventory ? <p className="mt-3 text-xs font-medium text-slate-600">{inventoryStats ? <>Sẵn sàng <strong className="text-emerald-700">{inventoryStats.available}</strong> · Đã giao <strong>{inventoryStats.delivered}</strong> · Tạm khóa <strong>{inventoryStats.disabled}</strong> · Đang giữ <strong>{inventoryStats.reserved}</strong></> : "Đang tải số lượng kho…"}</p> : null}
      {draft.fulfillmentMode === "LOCAL_INVENTORY" && !savedLocalInventory ? <p className="mt-3 text-xs font-medium text-amber-700">Sau khi lưu, chọn “Quản lý kho” trong danh sách sản phẩm để nạp tài khoản.</p> : null}
    </section>;
}
