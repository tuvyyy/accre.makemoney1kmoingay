"use client";

import { Search, SlidersHorizontal } from "lucide-react";

export type ProductSort = "newest" | "price_asc" | "price_desc";
export type ProductStockFilter = "ALL" | "AVAILABLE" | "CONTACT" | "OUT_OF_STOCK";

type ProductFiltersProps = {
  categories: string[];
  category: string;
  query: string;
  sort: ProductSort;
  stock: ProductStockFilter;
  onCategoryChange: (value: string) => void;
  onQueryChange: (value: string) => void;
  onSortChange: (value: ProductSort) => void;
  onStockChange: (value: ProductStockFilter) => void;
};

const controlClass =
  "h-12 rounded-2xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 outline-none transition-all duration-200 ease-out hover:border-emerald-200 focus:border-emerald-300 focus:ring-4 focus:ring-emerald-100";

export function ProductFilters({
  categories,
  category,
  query,
  sort,
  stock,
  onCategoryChange,
  onQueryChange,
  onSortChange,
  onStockChange,
}: ProductFiltersProps) {
  return (
    <div className="rounded-[22px] border border-white/80 bg-white/90 p-3 shadow-[0_18px_55px_rgba(15,23,42,0.08)] backdrop-blur">
      <div className="mb-3 flex items-center gap-2 px-1 text-sm font-bold text-slate-500">
        <SlidersHorizontal size={16} />
        Bộ lọc shop
      </div>
      <div className="grid gap-3 lg:grid-cols-[1.45fr_0.85fr_0.85fr_0.85fr]">
        <label className="relative block">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
            size={18}
          />
          <input
            className={`${controlClass} w-full pl-11`}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Tìm tài khoản, slot, mail, API..."
            value={query}
          />
        </label>

        <select
          className={controlClass}
          onChange={(event) => onCategoryChange(event.target.value)}
          value={category}
        >
          <option value="ALL">Tất cả danh mục</option>
          {categories.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>

        <select
          className={controlClass}
          onChange={(event) => onStockChange(event.target.value as ProductStockFilter)}
          value={stock}
        >
          <option value="ALL">Tất cả trạng thái</option>
          <option value="AVAILABLE">Còn hàng</option>
          <option value="CONTACT">Liên hệ</option>
          <option value="OUT_OF_STOCK">Hết hàng</option>
        </select>

        <select
          className={controlClass}
          onChange={(event) => onSortChange(event.target.value as ProductSort)}
          value={sort}
        >
          <option value="newest">Mới nhất</option>
          <option value="price_asc">Giá thấp đến cao</option>
          <option value="price_desc">Giá cao đến thấp</option>
        </select>
      </div>
    </div>
  );
}
