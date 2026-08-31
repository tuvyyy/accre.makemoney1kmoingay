"use client";

import {
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { memo, useRef } from "react";
import { cn, formatCurrency } from "@/lib/utils";
import type { AdminProductView, Product } from "@/types/products";
import {
  hasKnownProductCost,
  productAttentionReason,
  productProviderCode,
  productProviderName,
  productStockText,
} from "./product-helpers";

type ProductRowProps = {
  busy: boolean;
  checked: boolean;
  onAdd: (product: Product) => void;
  onDelete: (product: Product) => void;
  onEdit: (product: Product, tab?: "SHOP" | "SOURCE") => void;
  onFeatured: (product: Product) => void;
  onSelect: (product: Product, selected: boolean) => void;
  onSync: (code: string) => void;
  onVisibility: (product: Product) => void;
  product: Product;
  view: AdminProductView;
};

function MenuItem({ children, danger = false, icon, onClick }: { children: React.ReactNode; danger?: boolean; icon: React.ReactNode; onClick: () => void }) {
  return <button className={cn("flex w-full items-center gap-2.5 rounded px-2.5 py-2 text-left text-sm font-medium hover:bg-slate-50", danger ? "text-red-600" : "text-slate-700")} onClick={onClick} type="button">{icon}{children}</button>;
}

function ProductStatus({ product }: { product: Product }) {
  const attention = productAttentionReason(product);
  if (attention) return <span className="inline-flex rounded-full bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200" title={attention}>Cần xử lý</span>;
  return <span className={cn("inline-flex rounded-full px-2 py-1 text-[11px] font-semibold ring-1 ring-inset", product.is_active ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-slate-100 text-slate-600 ring-slate-200")}>{product.is_active ? "Đang bán" : "Đang ẩn"}</span>;
}

function ProductIdentity({ product, sourceView }: { product: Product; sourceView: boolean }) {
  const title = sourceView ? product.provider_product?.name ?? product.name : product.name;
  return <div className="min-w-0">
    <span className="line-clamp-2 font-semibold leading-[19px] text-ink" title={title}>{title}</span>
    <span className="mt-1 block truncate text-xs text-slate-500">
      {productProviderName(product)} <span className="text-slate-300">·</span> <span className="font-mono text-[11px] text-slate-400">{product.external_product_id ?? product.slug}</span>
    </span>
    {!sourceView ? <span className="mt-1.5 flex flex-wrap gap-1.5">
      <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-semibold", product.show_on_web !== false ? "bg-sky-50 text-sky-700" : "bg-slate-100 text-slate-400")}>Web</span>
      <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-semibold", product.show_on_telegram === true ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-400")}>Telegram</span>
    </span> : null}
  </div>;
}

function PriceSummary({ product, sourceView }: { product: Product; sourceView: boolean }) {
  const knownCost = hasKnownProductCost(product);
  const profit = knownCost ? product.sell_price - product.cost_price : null;
  const margin = profit == null || product.sell_price <= 0 ? null : (profit / product.sell_price) * 100;
  if (sourceView) return <strong className="text-sm text-slate-800">{knownCost ? formatCurrency(product.cost_price) : "—"}</strong>;
  return <div className="whitespace-nowrap">
    <strong className="block text-sm text-ink">{formatCurrency(product.sell_price)}</strong>
    <span className="mt-0.5 block text-[11px] text-slate-400">Vốn {knownCost ? formatCurrency(product.cost_price) : "chưa có"}</span>
    {profit != null ? <span className={cn("mt-0.5 block text-xs font-semibold", profit > 0 ? "text-emerald-700" : "text-red-600")}>{profit > 0 ? "+" : ""}{formatCurrency(profit)} · {margin?.toFixed(1) ?? "0.0"}%</span> : null}
  </div>;
}

function ProductActions(props: ProductRowProps) {
  const { busy, onDelete, onEdit, onFeatured, onSync, onVisibility, product } = props;
  const menuRef = useRef<HTMLDetailsElement>(null);
  const code = productProviderCode(product);
  const closeMenu = () => menuRef.current?.removeAttribute("open");
  return <div className="flex items-center justify-end gap-1.5">
    <button className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 px-2 text-xs font-semibold text-slate-700 hover:bg-slate-50" disabled={busy} onClick={() => onEdit(product)} type="button"><Pencil size={13} /> Edit</button>
    <details className="relative" ref={menuRef}>
      <summary aria-label="Thao tác khác" className="grid h-8 w-8 cursor-pointer list-none place-items-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50"><MoreHorizontal size={16} /></summary>
      <div className="absolute right-0 top-10 z-30 w-52 rounded-md border border-slate-200 bg-white p-1.5 text-left shadow-xl">
        <a className="flex items-center gap-2.5 rounded px-2.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50" href={`/?product=${encodeURIComponent(product.slug)}#products`} rel="noreferrer" target="_blank"><ExternalLink size={14} /> Xem trên shop</a>
        <MenuItem icon={product.is_active ? <EyeOff size={14} /> : <Eye size={14} />} onClick={() => { closeMenu(); onVisibility(product); }}>{product.is_active ? "Ẩn khỏi shop" : "Hiện trên shop"}</MenuItem>
        <MenuItem icon={<Flame size={14} />} onClick={() => { closeMenu(); onFeatured(product); }}>{product.is_featured ? "Bỏ bán chạy" : "Đánh dấu bán chạy"}</MenuItem>
        {code !== "OWN_STORE" ? <>
          <MenuItem icon={<RefreshCw size={14} />} onClick={() => { closeMenu(); onSync(code); }}>Đồng bộ nguồn</MenuItem>
          <MenuItem icon={<Database size={14} />} onClick={() => { closeMenu(); onEdit(product, "SOURCE"); }}>Thông tin nguồn</MenuItem>
        </> : <MenuItem danger icon={<Trash2 size={14} />} onClick={() => { closeMenu(); onDelete(product); }}>Xóa sản phẩm</MenuItem>}
      </div>
    </details>
  </div>;
}

export const ProductRow = memo(function ProductRow(props: ProductRowProps) {
  const { busy, checked, onAdd, onEdit, onSelect, product, view } = props;
  const sourceView = view === "SOURCE";
  const stock = productStockText(product);
  return <tr className="border-b border-slate-100 last:border-0 hover:bg-slate-50/80">
    <td className="px-3 py-3 align-top"><input aria-label={`Chọn ${product.name}`} checked={checked} disabled={sourceView && product.is_active} onChange={(event) => onSelect(product, event.target.checked)} type="checkbox" /></td>
    <td className="min-w-72 px-3 py-3 align-top"><button className="block w-full max-w-xl text-left" onClick={() => onEdit(product, sourceView ? "SOURCE" : "SHOP")} type="button"><ProductIdentity product={product} sourceView={sourceView} /></button></td>
    <td className="px-3 py-3 align-top"><PriceSummary product={product} sourceView={sourceView} /></td>
    <td className="px-3 py-3 align-top"><strong className={cn("block text-sm tabular-nums", product.stock_status === "OUT_OF_STOCK" ? "text-amber-700" : "text-slate-700")}>{stock}</strong><span className="mt-0.5 block text-[11px] text-slate-400">{product.stock_status === "OUT_OF_STOCK" ? "Hết hàng" : product.stock_known === false ? "Không rõ số lượng" : "Có thể bán"}</span></td>
    <td className="px-3 py-3 align-top">{sourceView ? <span className={cn("inline-flex rounded-full px-2 py-1 text-[11px] font-semibold", product.is_active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>{product.is_active ? "Đã nhập" : "Chưa nhập"}</span> : <ProductStatus product={product} />}</td>
    <td className="px-3 py-3 text-right align-top">{sourceView ? (product.is_active ? <button className="h-8 px-2 text-xs font-semibold text-slate-500" onClick={() => onEdit(product)} type="button">Chỉnh cấu hình</button> : <button className="inline-flex h-8 items-center rounded-md bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50" disabled={busy} onClick={() => onAdd(product)} type="button">Thêm vào shop</button>) : <ProductActions {...props} />}</td>
  </tr>;
});

export const ProductMobileCard = memo(function ProductMobileCard(props: ProductRowProps) {
  const { busy, checked, onAdd, onEdit, onSelect, product, view } = props;
  const sourceView = view === "SOURCE";
  return <article className="p-4">
    <div className="flex items-start gap-3">
      <input aria-label={`Chọn ${product.name}`} checked={checked} className="mt-1" disabled={sourceView && product.is_active} onChange={(event) => onSelect(product, event.target.checked)} type="checkbox" />
      <button className="min-w-0 flex-1 text-left" onClick={() => onEdit(product, sourceView ? "SOURCE" : "SHOP")} type="button"><ProductIdentity product={product} sourceView={sourceView} /></button>
      {sourceView ? <span className={cn("shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold", product.is_active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>{product.is_active ? "Đã nhập" : "Chưa nhập"}</span> : <ProductStatus product={product} />}
    </div>
    <dl className="mt-3 grid grid-cols-2 gap-2 rounded-md bg-slate-50 p-3 text-xs">
      <div><dt className="text-slate-400">{sourceView ? "Giá vốn" : "Giá và lợi nhuận"}</dt><dd className="mt-1"><PriceSummary product={product} sourceView={sourceView} /></dd></div>
      <div><dt className="text-slate-400">Tồn kho</dt><dd className="mt-1 font-semibold text-slate-700">{productStockText(product)}</dd></div>
    </dl>
    <div className="mt-3 flex justify-end">{sourceView ? (product.is_active ? <button className="h-9 px-3 text-sm font-semibold text-slate-600" onClick={() => onEdit(product)} type="button">Chỉnh cấu hình</button> : <button className="h-9 rounded-md bg-emerald-600 px-3 text-sm font-semibold text-white" disabled={busy} onClick={() => onAdd(product)} type="button">Thêm vào shop</button>) : <ProductActions {...props} />}</div>
  </article>;
});
