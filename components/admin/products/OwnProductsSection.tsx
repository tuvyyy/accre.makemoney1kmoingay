"use client";

import {
  ExternalLink,
  Flame,
  PackageOpen,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { cn, formatCurrency } from "@/lib/utils";
import type { AdminProductListResult, AdminProductListStatus, Product } from "@/types/products";
import { ProductPagination } from "./ProductPagination";

export function OwnProductsSection({
  busyIds,
  data,
  onCreate,
  onDelete,
  onEdit,
  onFeatured,
  onManageInventory,
  onPage,
  onQuery,
  onStatus,
  onVisibility,
  query,
  revalidating,
  status,
}: {
  busyIds: Set<string>;
  data: AdminProductListResult;
  onCreate: () => void;
  onDelete: (product: Product) => void;
  onEdit: (product: Product) => void;
  onFeatured: (product: Product) => void;
  onManageInventory: (product: Product) => void;
  onPage: (page: number) => void;
  onQuery: (query: string) => void;
  onStatus: (status: AdminProductListStatus) => void;
  onVisibility: (product: Product) => void;
  query: string;
  revalidating: boolean;
  status: AdminProductListStatus;
}) {
  const { counts } = data;
  const first = data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1;
  const last = Math.min(data.total, data.page * data.pageSize);

  const statusTabs: Array<{
    id: AdminProductListStatus;
    label: string;
    count: number;
    dot?: string;
  }> = [
    { id: "ALL", label: "Tất cả", count: counts.all },
    { id: "ACTIVE", label: "Đang bán", count: counts.active, dot: "bg-emerald-500" },
    { id: "HIDDEN", label: "Đang ẩn", count: counts.hidden, dot: "bg-slate-400" },
    { id: "OUT_OF_STOCK", label: "Hết kho", count: counts.outOfStock, dot: "bg-amber-500" },
  ];

  function getChannelSummary(product: Product) {
    const channels: string[] = [];
    if (product.show_on_web !== false) channels.push("Web");
    if (product.show_on_telegram) channels.push("Telegram");
    return channels.length > 0 ? channels.join(" + ") : "Chưa chọn kênh";
  }

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      {/* Integrated Filter & Search Header */}
      <div className="flex flex-col gap-2.5 border-b border-slate-200/80 bg-slate-50/70 p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1 overflow-x-auto">
          {statusTabs.map((tab) => {
            const active = status === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onStatus(tab.id)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition whitespace-nowrap cursor-pointer",
                  active
                    ? "bg-white text-ink shadow-sm ring-1 ring-slate-200/80"
                    : "text-slate-600 hover:bg-white/60 hover:text-ink",
                )}
              >
                {tab.dot ? <span className={cn("h-1.5 w-1.5 rounded-full", tab.dot)} /> : null}
                <span>{tab.label}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                    active ? "bg-slate-100 text-slate-700" : "bg-slate-200/60 text-slate-500",
                  )}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
          <Input
            className="h-8 rounded-lg border-slate-200 bg-white pl-8 pr-8 text-xs"
            onChange={(event) => onQuery(event.target.value)}
            placeholder="Tìm tên sản phẩm..."
            value={query}
          />
          {query ? (
            <button
              aria-label="Xóa từ khóa"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              onClick={() => onQuery("")}
              type="button"
            >
              <X size={13} />
            </button>
          ) : null}
        </div>
      </div>

      {/* Desktop Table */}
      {data.items.length > 0 ? (
        <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/40 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Sản phẩm</th>
                  <th className="w-36 px-4 py-2.5">Giá bán</th>
                  <th className="w-56 px-4 py-2.5">Giao hàng / Kho</th>
                  <th className="w-32 px-4 py-2.5">Trạng thái</th>
                  <th className="w-36 px-4 py-2.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((product) => {
                  const busy = busyIds.has(product.id);
                  const isLocalInventory = product.fulfillment_mode === "LOCAL_INVENTORY";
                  const stockCount = typeof product.stock_quantity === "number" ? product.stock_quantity : 0;

                  return (
                    <tr key={product.id} className="group transition hover:bg-slate-50/70">
                      {/* Column 1: Product Identity & Subtle Metadata */}
                      <td className="px-4 py-3 align-middle">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onEdit(product)}
                              className="truncate text-left text-sm font-semibold text-ink transition hover:text-emerald-700 cursor-pointer"
                              title={product.name}
                            >
                              {product.name}
                            </button>
                            {product.is_featured ? (
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-200/80">
                                <Flame size={10} /> Hot
                              </span>
                            ) : null}
                            <a
                              href={`/?product=${encodeURIComponent(product.slug)}#products`}
                              target="_blank"
                              rel="noreferrer"
                              title="Xem trên trang khách"
                              className="inline-flex shrink-0 items-center text-slate-300 opacity-0 transition group-hover:opacity-100 hover:text-slate-600"
                            >
                              <ExternalLink size={12} />
                            </a>
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            <span>{getChannelSummary(product)}</span>
                            <span className="text-slate-300">·</span>
                            <span>
                              {product.checkout_input_mode === "EMAIL" ? "Khách nhập Email" : "Giao trực tiếp"}
                            </span>
                            <span className="text-slate-300">·</span>
                            <span className="text-slate-400">
                              {product.warranty_policy || "Không bảo hành"}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Column 2: Price */}
                      <td className="px-4 py-3 align-middle whitespace-nowrap">
                        <strong className="block text-sm font-bold text-ink tabular-nums">
                          {formatCurrency(product.sell_price)}
                        </strong>
                        {product.compare_at_price && product.compare_at_price > product.sell_price ? (
                          <span className="mt-0.5 block text-[11px] text-slate-400 line-through tabular-nums">
                            {formatCurrency(product.compare_at_price)}
                          </span>
                        ) : null}
                      </td>

                      {/* Column 3: Delivery & Inventory */}
                      <td className="px-4 py-3 align-middle whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          {isLocalInventory ? (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums",
                                stockCount > 0 ? "text-emerald-700" : "text-amber-700",
                              )}
                            >
                              <span
                                className={cn(
                                  "h-1.5 w-1.5 rounded-full",
                                  stockCount > 0 ? "bg-emerald-500" : "bg-amber-500",
                                )}
                              />
                              {stockCount > 0 ? `Kho: ${stockCount} acc` : "Hết kho (0)"}
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-slate-500">Giao thủ công</span>
                          )}

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onManageInventory(product)}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 cursor-pointer"
                            title={isLocalInventory ? "Quản lý kho tài khoản" : "Bật kho tự động và nạp tài khoản"}
                          >
                            <PackagePlus size={12} className="text-slate-500" />
                            <span>{isLocalInventory ? "Kho acc" : "Nạp kho"}</span>
                          </button>
                        </div>
                      </td>

                      {/* Column 4: Status Pill */}
                      <td className="px-4 py-3 align-middle whitespace-nowrap">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onVisibility(product)}
                          title="Bấm để đổi trạng thái Đang bán / Đang ẩn"
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset transition cursor-pointer",
                            product.is_active
                              ? "bg-emerald-50 text-emerald-700 ring-emerald-200 hover:bg-emerald-100"
                              : "bg-slate-100 text-slate-600 ring-slate-200 hover:bg-slate-200",
                          )}
                        >
                          <span
                            className={cn(
                              "h-1.5 w-1.5 rounded-full",
                              product.is_active ? "bg-emerald-500" : "bg-slate-400",
                            )}
                          />
                          <span>{product.is_active ? "Đang bán" : "Đang ẩn"}</span>
                        </button>
                      </td>

                      {/* Column 5: Actions */}
                      <td className="px-4 py-3 text-right align-middle whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onFeatured(product)}
                            title={product.is_featured ? "Bỏ đánh dấu bán chạy" : "Đánh dấu bán chạy"}
                            className={cn(
                              "grid h-8 w-8 place-items-center rounded-lg border transition cursor-pointer",
                              product.is_featured
                                ? "border-amber-200 bg-amber-50 text-amber-600"
                                : "border-slate-200 bg-white text-slate-400 hover:bg-slate-50 hover:text-slate-700",
                            )}
                          >
                            <Flame size={14} />
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onEdit(product)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
                          >
                            <Pencil size={13} />
                            <span>Sửa</span>
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onDelete(product)}
                            aria-label={`Xóa ${product.name}`}
                            title="Xóa sản phẩm"
                            className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-400 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile View */}
          <div className="divide-y divide-slate-100 md:hidden">
            {data.items.map((product) => {
              const busy = busyIds.has(product.id);
              const isLocalInventory = product.fulfillment_mode === "LOCAL_INVENTORY";
              const stockCount = typeof product.stock_quantity === "number" ? product.stock_quantity : 0;

              return (
                <div key={product.id} className="space-y-2.5 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onEdit(product)}
                        className="text-left text-sm font-semibold text-ink"
                      >
                        {product.name}
                      </button>
                      <div className="mt-0.5 flex items-center gap-2">
                        <strong className="text-sm font-bold text-ink tabular-nums">
                          {formatCurrency(product.sell_price)}
                        </strong>
                        <span className="text-[11px] text-slate-400">
                          · {product.warranty_policy || "Không bảo hành"}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onVisibility(product)}
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset",
                        product.is_active
                          ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                          : "bg-slate-100 text-slate-600 ring-slate-200",
                      )}
                    >
                      {product.is_active ? "Đang bán" : "Đang ẩn"}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-slate-500">
                        {isLocalInventory ? `Kho: ${stockCount} acc` : "Giao thủ công"}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onManageInventory(product)}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700"
                      >
                        <PackagePlus size={12} />
                        <span>{isLocalInventory ? "Kho acc" : "Nạp kho"}</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onEdit(product)}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700"
                      >
                        <Pencil size={12} /> Sửa
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onDelete(product)}
                        className="grid h-7 w-7 place-items-center rounded-md border border-slate-200 bg-white text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div className="px-6 py-14 text-center">
          <PackageOpen className="mx-auto text-slate-300" size={34} />
          <p className="mt-3 text-sm font-semibold text-ink">
            {query || status !== "ALL"
              ? "Không có sản phẩm nào khớp bộ lọc"
              : "Chưa có sản phẩm cá nhân nào"}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Tạo sản phẩm riêng để tự định giá, nạp tài khoản vào kho tự động hoặc giao thủ công.
          </p>
          <div className="mt-4">
            <Button className="h-9 gap-1.5 px-4 text-xs" onClick={onCreate}>
              <Plus size={15} />
              <span>Tạo sản phẩm mới</span>
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/40 px-4 py-2.5 text-xs text-slate-500">
        <span>
          Hiển thị <strong className="font-semibold text-ink">{first}–{last}</strong> / {data.total} sản phẩm
          {revalidating ? " · Đang làm mới..." : ""}
        </span>
        <ProductPagination onPage={onPage} page={data.page} pageSize={data.pageSize} total={data.total} />
      </div>
    </section>
  );
}
