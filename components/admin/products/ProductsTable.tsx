"use client";

import { PackageOpen } from "lucide-react";
import { ProductPagination } from "./ProductPagination";
import { ProductRow } from "./ProductRow";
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
  const columnCount = sourceView ? 5 : 8;
  return <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
    <div className="overflow-x-auto">
      <table className={sourceView ? "w-full min-w-[720px] border-collapse text-left text-sm" : "w-full min-w-[1040px] border-collapse text-left text-sm"}>
        <thead className="h-10 bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500"><tr className="border-b border-slate-200">
          <th className="w-11 px-3"><input aria-label="Chọn tất cả" checked={allSelected} onChange={(event) => onSelectAll(event.target.checked)} type="checkbox" /></th>
          <th className="px-3">{sourceView ? "Sản phẩm nguồn" : "Sản phẩm"}</th>
          {!sourceView ? <th className="w-32 px-3">Nguồn</th> : null}
          <th className="w-40 px-3">{sourceView ? "Giá vốn" : "Giá"}</th>
          {!sourceView ? <th className="w-28 px-3">Lãi</th> : null}
          <th className="w-24 px-3">Kho</th>
          {!sourceView ? <th className="w-28 px-3">Trạng thái</th> : null}
          <th className="w-36 px-3 text-right">Thao tác</th>
        </tr></thead>
        <tbody>
          {data.items.map((product) => <ProductRow busy={busyIds.has(product.id)} checked={selectedIds.has(product.id)} key={product.id} onAdd={onAdd} onDelete={onDelete} onEdit={onEdit} onFeatured={onFeatured} onSelect={onSelect} onSync={onSync} onVisibility={onVisibility} product={product} view={view} />)}
          {data.items.length === 0 ? <tr><td className="px-6 py-20 text-center" colSpan={columnCount}><PackageOpen className="mx-auto text-slate-300" size={34} /><p className="mt-3 font-semibold text-slate-700">{sourceView ? "Không có sản phẩm nguồn phù hợp" : "Chưa có sản phẩm phù hợp bộ lọc"}</p><p className="mt-1 text-sm text-slate-400">{sourceView ? "Thử đổi kho hoặc từ khóa." : "Thử đổi nguồn, trạng thái hoặc từ khóa tìm kiếm."}</p></td></tr> : null}
        </tbody>
      </table>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3"><span className="text-sm text-slate-500">Hiển thị {first}–{last} / {data.total}</span><ProductPagination onPage={onPage} page={data.page} pageSize={data.pageSize} total={data.total} /></div>
  </section>;
}
