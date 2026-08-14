"use client";

import { Database, ExternalLink, Eye, EyeOff, Flame, MoreHorizontal, Pencil, RefreshCw, Trash2 } from "lucide-react";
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

function MenuItem({ children, danger = false, icon, onClick }: { children: React.ReactNode; danger?: boolean; icon: React.ReactNode; onClick: () => void }) {
  return <button className={cn("flex w-full items-center gap-2.5 rounded px-2.5 py-2 text-left text-sm font-medium hover:bg-slate-50", danger ? "text-red-600" : "text-slate-700")} onClick={onClick} type="button">{icon}{children}</button>;
}

export const ProductRow = memo(function ProductRow({
  busy, checked, onAdd, onDelete, onEdit, onFeatured, onSelect, onSync, onVisibility, product, view,
}: {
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
}) {
  const menuRef = useRef<HTMLDetailsElement>(null);
  const code = productProviderCode(product);
  const sourceView = view === "SOURCE";
  const knownCost = hasKnownProductCost(product);
  const profit = knownCost ? product.sell_price - product.cost_price : null;
  const margin = profit == null || product.sell_price <= 0 ? null : (profit / product.sell_price) * 100;
  const attention = productAttentionReason(product);
  const stock = productStockText(product);
  const closeMenu = () => menuRef.current?.removeAttribute("open");
  return <tr className="h-[62px] border-b border-slate-100 last:border-0 hover:bg-slate-50/80">
    <td className="px-3 py-2"><input aria-label={`Chọn ${product.name}`} checked={checked} disabled={sourceView && product.is_active} onChange={(event) => onSelect(product, event.target.checked)} type="checkbox" /></td>
    <td className="min-w-72 px-3 py-2"><button className="block max-w-xl text-left" onClick={() => onEdit(product, sourceView ? "SOURCE" : "SHOP")} type="button"><span className="line-clamp-2 font-semibold leading-[18px] text-ink hover:text-emerald-700" title={sourceView ? product.provider_product?.name ?? product.name : product.name}>{sourceView ? product.provider_product?.name ?? product.name : product.name}</span><span className="mt-0.5 block max-w-[420px] truncate font-mono text-[11px] text-slate-400" title={product.external_product_id ?? product.slug}>{product.external_product_id ?? product.slug}</span>{!sourceView ? <span className="mt-1 flex gap-1.5"><span className={cn("rounded px-1.5 py-0.5 text-[10px] font-semibold", product.show_on_web !== false ? "bg-sky-50 text-sky-700" : "bg-slate-100 text-slate-400")}>Web</span><span className={cn("rounded px-1.5 py-0.5 text-[10px] font-semibold", product.show_on_telegram === true ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-400")}>Telegram</span></span> : null}</button></td>
    {!sourceView ? <td className="px-3 py-2 text-xs font-medium text-slate-600">{productProviderName(product)}</td> : null}
    <td className="px-3 py-2">{sourceView ? <strong className="text-sm text-slate-700">{knownCost ? formatCurrency(product.cost_price) : "—"}</strong> : <div className="flex items-baseline gap-1 whitespace-nowrap"><span className="text-xs text-slate-400" title={knownCost ? undefined : "Chưa có giá vốn"}>{knownCost ? formatCurrency(product.cost_price) : "—"}</span><span className="text-slate-300">→</span><strong className="text-sm text-ink">{formatCurrency(product.sell_price)}</strong></div>}</td>
    {!sourceView ? <td className="px-3 py-2">{profit == null ? <span className="text-slate-400">—</span> : <div className={cn("text-xs font-semibold tabular-nums", profit > 0 ? "text-emerald-700" : "text-red-600")}><strong className="block text-sm">{profit > 0 ? "+" : ""}{formatCurrency(profit)}</strong><span>{margin?.toFixed(1) ?? "0.0"}%</span></div>}</td> : null}
    <td className="px-3 py-2"><span className={cn("block text-sm font-semibold tabular-nums", product.stock_status === "OUT_OF_STOCK" ? "text-amber-700" : "text-slate-700")} title={product.stock_known === false ? "Nguồn không cung cấp số lượng tồn kho." : undefined}>{stock}</span>{product.stock_status === "OUT_OF_STOCK" && stock === "0" ? <span className="text-[11px] text-amber-700">Hết hàng</span> : null}</td>
    {!sourceView ? <td className="px-3 py-2">{attention ? <span className="inline-flex rounded-full bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200" title={attention}>Cần xử lý</span> : <span className={cn("inline-flex rounded-full px-2 py-1 text-[11px] font-semibold ring-1 ring-inset", product.is_active ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-slate-100 text-slate-600 ring-slate-200")}>{product.is_active ? "Đang bán" : "Đang ẩn"}</span>}</td> : null}
    <td className="px-3 py-2 text-right">{sourceView ? (product.is_active ? <span className="text-xs font-semibold text-emerald-700">✓ Đã thêm</span> : <button className="inline-flex h-8 items-center rounded-md border border-slate-300 px-3 text-sm font-semibold text-ink hover:border-emerald-500" disabled={busy} onClick={() => onAdd(product)} type="button">+ Thêm</button>) : <div className="flex items-center justify-end gap-1.5"><button className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50" disabled={busy} onClick={() => onEdit(product)} type="button"><Pencil size={13} /> Chỉnh sửa</button><details className="relative" ref={menuRef}><summary aria-label="Thao tác khác" className="grid h-8 w-8 cursor-pointer list-none place-items-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50"><MoreHorizontal size={16} /></summary><div className="absolute right-0 top-10 z-20 w-52 rounded-md border border-slate-200 bg-white p-1.5 text-left shadow-xl"><a className="flex items-center gap-2.5 rounded px-2.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50" href="/products" rel="noreferrer" target="_blank"><ExternalLink size={14} /> Xem trên shop</a><MenuItem icon={product.is_active ? <EyeOff size={14} /> : <Eye size={14} />} onClick={() => { closeMenu(); onVisibility(product); }}>{product.is_active ? "Ẩn khỏi shop" : "Hiện trên shop"}</MenuItem><MenuItem icon={<Flame size={14} />} onClick={() => { closeMenu(); onFeatured(product); }}>{product.is_featured ? "Bỏ bán chạy" : "Đánh dấu bán chạy"}</MenuItem>{code !== "OWN_STORE" ? <><MenuItem icon={<RefreshCw size={14} />} onClick={() => { closeMenu(); onSync(code); }}>Đồng bộ nguồn</MenuItem><MenuItem icon={<Database size={14} />} onClick={() => { closeMenu(); onEdit(product, "SOURCE"); }}>Xem sản phẩm nguồn</MenuItem></> : <MenuItem danger icon={<Trash2 size={14} />} onClick={() => { closeMenu(); onDelete(product); }}>Xóa sản phẩm</MenuItem>}</div></details></div>}</td>
  </tr>;
});
