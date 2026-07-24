"use client";

import { PackageSearch } from "lucide-react";
import { useMemo, useState } from "react";
import { ProductCard } from "@/components/shop/ProductCard";
import {
  ProductFilters,
  type ProductSort,
  type ProductStockFilter,
} from "@/components/shop/ProductFilters";
import type { Product } from "@/types";

export function ProductGrid({ products }: { products: Product[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("ALL");
  const [stock, setStock] = useState<ProductStockFilter>("ALL");
  const [sort, setSort] = useState<ProductSort>("newest");

  const categories = useMemo(
    () =>
      Array.from(
        new Set(products.map((product) => product.category).filter(Boolean)),
      ).sort() as string[],
    [products],
  );

  const filteredProducts = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return products
      .filter((product) => {
        const matchesQuery =
          !normalizedQuery ||
          product.name.toLowerCase().includes(normalizedQuery) ||
          product.description?.toLowerCase().includes(normalizedQuery);
        const matchesCategory =
          category === "ALL" || product.category === category;
        const matchesStock = stock === "ALL" || product.stock_status === stock;

        return matchesQuery && matchesCategory && matchesStock;
      })
      .sort((a, b) => {
        if (sort === "price_asc") {
          return a.sell_price - b.sell_price;
        }

        if (sort === "price_desc") {
          return b.sell_price - a.sell_price;
        }

        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
  }, [category, products, query, sort, stock]);

  return (
    <section className="mx-auto max-w-[1180px] px-4 pb-16 sm:px-6" id="products">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-bold uppercase tracking-wide text-emerald-600">
            Kho tài nguyên số
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Chọn gói phù hợp để bắt đầu
          </h2>
        </div>
        <p className="rounded-full border border-white/80 bg-white/75 px-4 py-2 text-sm font-semibold text-slate-500 shadow-sm backdrop-blur">
          {filteredProducts.length} / {products.length} sản phẩm phù hợp
        </p>
      </div>

      <ProductFilters
        categories={categories}
        category={category}
        onCategoryChange={setCategory}
        onQueryChange={setQuery}
        onSortChange={setSort}
        onStockChange={setStock}
        query={query}
        sort={sort}
        stock={stock}
      />

      {filteredProducts.length > 0 ? (
        <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {filteredProducts.map((product, index) => (
            <ProductCard index={index} key={product.id} product={product} />
          ))}
        </div>
      ) : (
        <div className="mt-6 rounded-[28px] border border-dashed border-[#ff5c39]/35 bg-[#0a0f1c]/90 p-10 text-center text-[#f4ecdc] shadow-[0_18px_55px_rgba(10,15,28,0.18)] backdrop-blur">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
            <PackageSearch size={26} />
          </div>
          <h3 className="mt-4 text-xl font-bold text-slate-950">
            Chưa thấy sản phẩm phù hợp
          </h3>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
            Thử đổi từ khóa, danh mục hoặc trạng thái để xem thêm tài nguyên trong kho.
          </p>
        </div>
      )}
    </section>
  );
}
