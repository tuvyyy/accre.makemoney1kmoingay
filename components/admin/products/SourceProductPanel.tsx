"use client";

import { ChevronDown, Clipboard } from "lucide-react";
import { useState } from "react";
import { cn, formatCurrency } from "@/lib/utils";
import type { Product } from "@/types/products";
import type { Provider } from "@/types/providers";
import { hasKnownProductCost, productProviderName, productStockText, readProductRawValue } from "./product-helpers";

function ReadOnlyField({ children, className, label, mono = false }: { children: React.ReactNode; className?: string; label: string; mono?: boolean }) {
  return <div className={cn("border-b border-slate-200 py-3 last:border-b-0", className)}><dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</dt><dd className={cn("mt-1.5 break-words text-sm leading-5 text-slate-700", mono && "font-mono text-xs")}>{children}</dd></div>;
}

function SourceSkeleton() {
  return <div aria-label="Đang tải chi tiết nguồn" className="space-y-1">{["w-28", "w-full", "w-3/4", "w-24", "w-20", "w-2/3", "w-full"].map((width, index) => <div className="border-b border-slate-200 py-3" key={`${width}-${index}`}><div className="h-2.5 w-20 animate-pulse rounded bg-slate-200" /><div className={cn("mt-2 h-4 animate-pulse rounded bg-slate-200", width)} /></div>)}</div>;
}

export function SourceProductPanel({ loading, product, provider }: { loading: boolean; product: Product; provider: Provider | null }) {
  const [showRaw, setShowRaw] = useState(false);
  const rawData = product.provider_product?.raw_data ?? {};
  const description = readProductRawValue(rawData, [["description_raw"], ["description"], ["details"]]) ?? "Không có mô tả từ nguồn.";
  return <>
    <div className="mb-2 flex items-center justify-between gap-3"><div><h4 className="text-sm font-bold uppercase tracking-wide text-ink">Nguồn API</h4><p className="mt-0.5 text-xs text-slate-400">Thông tin kho cung cấp</p></div><span className="rounded-full bg-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600">Chỉ đọc</span></div>
    {loading ? <SourceSkeleton /> : <dl>
      <ReadOnlyField label="Nguồn">{productProviderName(product)}</ReadOnlyField>
      <ReadOnlyField className="[&_dd]:line-clamp-3" label="Tên sản phẩm nguồn">{product.provider_product?.name ?? product.name}</ReadOnlyField>
      <ReadOnlyField label="Product ID" mono>{product.external_product_id ?? "Không có"}</ReadOnlyField>
      <ReadOnlyField label="Giá vốn">{hasKnownProductCost(product) ? formatCurrency(product.cost_price) : "—"}</ReadOnlyField>
      <ReadOnlyField label="Tồn kho">{productStockText(product)}</ReadOnlyField>
      <ReadOnlyField label="Danh mục nguồn">{readProductRawValue(rawData, [["category_name"], ["category"], ["category", "name"]]) ?? "Không cung cấp"}</ReadOnlyField>
      <ReadOnlyField label="Bảo hành nguồn">{readProductRawValue(rawData, [["warranty"], ["warranty_policy"], ["warranty_text"]]) ?? "Không cung cấp"}</ReadOnlyField>
      <ReadOnlyField label="Mô tả nguồn"><span className="block max-h-44 overflow-y-auto pr-2">{description}</span></ReadOnlyField>
      <ReadOnlyField label="Sync lần cuối">{provider?.last_synced_at ? new Date(provider.last_synced_at).toLocaleString("vi-VN") : "Chưa có"}</ReadOnlyField>
    </dl>}
    {!loading ? <details className="mt-4 overflow-hidden rounded-md border border-slate-200 bg-white" onToggle={(event) => setShowRaw(event.currentTarget.open)}><summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-bold text-ink">Dữ liệu API kỹ thuật <ChevronDown className="transition group-open:rotate-180" size={15} /></summary>{showRaw ? <div className="border-t border-slate-200 p-3"><button className="mb-2 ml-auto flex items-center gap-1 text-xs font-semibold text-slate-500" onClick={() => void navigator.clipboard.writeText(JSON.stringify(rawData, null, 2))} type="button"><Clipboard size={13} /> Copy JSON</button><pre className="max-h-60 overflow-auto rounded-md bg-slate-900 p-4 text-xs text-slate-100">{JSON.stringify(rawData, null, 2)}</pre></div> : null}</details> : null}
  </>;
}
