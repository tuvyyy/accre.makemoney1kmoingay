"use client";

import { PackageOpen } from "lucide-react";
import { ProductPagination } from "./ProductPagination";
import { ProductRow, type ProductActions } from "./ProductRow";
import type { AdminProductListResult } from "@/types/products";
import { productProviderCode } from "./product-helpers";
import s from "./catalog.module.css";

export function ProductsTable({ busyIds, data, onPage, onSelectAll, selectedIds, tab, ...actions }: ProductActions & {
  tab: "SHOP" | "OWN" | "API";
  busyIds: Set<string>;
  data: AdminProductListResult;
  onPage: (page: number) => void;
  onSelectAll: (selected: boolean) => void;
  selectedIds: Set<string>;
}) {
  const selectable = tab === "API" && actions.canEdit;
  const allSelected = data.items.length > 0 && data.items.every(item => selectedIds.has(item.id));
  const first = data.items.length ? (data.page - 1) * data.pageSize + 1 : 0;
  const last = data.items.length ? first + data.items.length - 1 : 0;
  return <section className={s.list} aria-label="Danh sách sản phẩm">
    {data.items.length ? <table>
      <thead><tr>
        {selectable && <th className={s.check}>
          <label><input type="checkbox" aria-label="Chọn tất cả trên trang" checked={allSelected}
            ref={input => { if (input) input.indeterminate = !allSelected && data.items.some(item => selectedIds.has(item.id)); }}
            onChange={event => onSelectAll(event.target.checked)}/><span>Chọn cả trang</span></label>
        </th>}
        <th>Sản phẩm</th>
        <th className={s.price}>{tab === "API" ? "Giá bán & lãi" : "Giá bán"}</th>
        <th className={s.stock}>Tồn kho</th>
        <th className={s.channels}>Kênh bán</th>
        <th className={s.status}>Trạng thái</th>
        <th className={s.last}>Thao tác</th>
      </tr></thead>
      <tbody>{data.items.map(product => <ProductRow key={product.id} {...actions} product={product}
        own={tab === "OWN" || (tab === "SHOP" && productProviderCode(product).toUpperCase() === "OWN_STORE")}
        mixed={tab === "SHOP"} selectable={selectable}
        busy={busyIds.has(product.id)} checked={selectedIds.has(product.id)}/>)}</tbody>
    </table> : <div className={s.empty}>
      <PackageOpen size={30}/><strong>Không có sản phẩm phù hợp</strong>
      <span>Thử chọn trạng thái khác hoặc đổi từ khóa tìm kiếm.</span>
    </div>}
    <footer>
      <span>{first}–{last} / {data.total.toLocaleString("vi-VN")} sản phẩm</span>
      <ProductPagination onPage={onPage} page={data.page} pageSize={data.pageSize} total={data.total}/>
    </footer>
  </section>;
}
