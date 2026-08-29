"use client";

import { PackageOpen } from "lucide-react";
import { ProductPagination } from "./ProductPagination";
import { ProductMobileCard, ProductRow } from "./ProductRow";
import type { AdminProductListResult, AdminProductView, Product } from "@/types/products";

export function ProductsTable({
  busyIds, data, onAdd, onDelete, onEdit, onFeatured, onPage, onSelect, onSelectAll,
  onSync, onVisibility, selectedIds, view,
}: {
  busyIds: Set<string>;
  data: AdminProductListResult;
  onAdd: (product: Product) => void;
  onDelete: (product: Product) => void;
  onEdit: (product: Product, tab?: "SHOP" | "SOURCE") => void;
  onFeatured: (product: Product) => void;
  onPage: (page: number) => void;
  onSelect: (product: Product, selected: boolean) => void;
  onSelectAll: (selected: boolean) => void;
  onSync: (code: string) => void;
  onVisibility: (product: Product) => void;
  selectedIds: Set<string>;
  view: AdminProductView;
}) {
  const selectable = data.items.filter((item) => view === "SHOP" || !item.is_active);
  const allSelected = selectable.length > 0 && selectable.every((item) => selectedIds.has(item.id));
  const first = data.total === 0 ? 0 : ((data.page - 1) * data.pageSize) + 1;
  const last = Math.min(data.total, data.page * data.pageSize);
  const sourceView = view === "SOURCE";
  const rowProps = (product: Product) => ({
    busy: busyIds.has(product.id),
    checked: selectedIds.has(product.id),
    onAdd,
    onDelete,
    onEdit,
    onFeatured,
    onSelect,
    onSync,
    onVisibility,
    product,
    view,
  });

  return <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
    {data.items.length ? <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[840px] border-collapse text-left text-sm">
          <thead className="h-10 bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500"><tr className="border-b border-slate-200">
            <th className="w-11 px-3"><input aria-label="Chọn tất cả" checked={allSelected} onChange={(event) => onSelectAll(event.target.checked)} type="checkbox" /></th>
            <th className="px-3">{sourceView ? "Sản phẩm nguồn" : "Sản phẩm"}</th>
            <th className="w-40 px-3">{sourceView ? "Giá vốn" : "Giá và lợi nhuận"}</th>
            <th className="w-28 px-3">Tồn kho</th>
            <th className="w-28 px-3">{sourceView ? "Trong shop" : "Trạng thái"}</th>
            <th className="w-40 px-3 text-right">Thao tác</th>
          </tr></thead>
          <tbody>{data.items.map((product) => <ProductRow key={product.id} {...rowProps(product)} />)}</tbody>
        </table>
      </div>
      <div className="divide-y divide-slate-100 md:hidden">
        <label className="flex items-center gap-2 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-600"><input checked={allSelected} onChange={(event) => onSelectAll(event.target.checked)} type="checkbox" />Chọn tất cả trên trang</label>
        {data.items.map((product) => <ProductMobileCard key={product.id} {...rowProps(product)} />)}
      </div>
    </> : <div className="px-6 py-20 text-center"><PackageOpen className="mx-auto text-slate-300" size={34} /><p className="mt-3 font-semibold text-slate-700">{sourceView ? "Không có sản phẩm nguồn phù hợp" : "Chưa có sản phẩm phù hợp bộ lọc"}</p><p className="mt-1 text-sm text-slate-400">{sourceView ? "Thử đổi kho hoặc từ khóa tìm kiếm." : "Thử đổi nguồn, trạng thái hoặc từ khóa tìm kiếm."}</p></div>}
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3"><span className="text-sm text-slate-500">Hiển thị {first}–{last} / {data.total}</span><ProductPagination onPage={onPage} page={data.page} pageSize={data.pageSize} total={data.total} /></div>
  </section>;
}
