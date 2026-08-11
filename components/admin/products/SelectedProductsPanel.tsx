"use client";

import { PackagePlus, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { formatCurrency } from "@/lib/utils";
import type { Product } from "@/types/products";
import { hasKnownProductCost, productStockText } from "./product-helpers";

export function SelectedProductsPanel({
  busy,
  onAdd,
  onRemove,
  products,
}: {
  busy: boolean;
  onAdd: () => void;
  onRemove: (product: Product) => void;
  products: Product[];
}) {
  return <aside className="sticky top-4 rounded-lg border border-slate-200 bg-white">
    <div className="border-b border-slate-200 px-4 py-3"><h2 className="text-sm font-bold text-ink">Đã chọn ({products.length})</h2><p className="mt-0.5 text-xs text-slate-400">Sản phẩm sẽ được đưa vào shop.</p></div>
    <div className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto">
      {products.length ? products.map((product) => <div className="flex items-start gap-3 px-4 py-3" key={product.id}><div className="min-w-0 flex-1"><p className="line-clamp-2 text-sm font-semibold leading-5 text-slate-700">{product.provider_product?.name ?? product.name}</p><p className="mt-1 text-xs text-slate-400">{hasKnownProductCost(product) ? formatCurrency(product.cost_price) : "Chưa có giá vốn"} · Kho {productStockText(product)}</p></div><button aria-label={`Bỏ chọn ${product.name}`} className="grid h-7 w-7 shrink-0 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={() => onRemove(product)} type="button"><X size={14} /></button></div>) : <p className="px-4 py-10 text-center text-sm text-slate-400">Chưa chọn sản phẩm.</p>}
    </div>
    <div className="border-t border-slate-200 p-3"><Button className="h-10 w-full" disabled={!products.length || busy} onClick={onAdd}><PackagePlus size={15} /> Thêm {products.length || ""} sản phẩm</Button></div>
  </aside>;
}
