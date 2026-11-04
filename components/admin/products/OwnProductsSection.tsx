"use client";

import {
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  Globe2,
  Mail,
  MessageCircle,
  PackageOpen,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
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

  const statusTabs: Array<{ id: AdminProductListStatus; label: string; count: number }> = [
    { id: "ALL", label: "Tất cả", count: counts.all },
    { id: "ACTIVE", label: "Đang bán", count: counts.active },
    { id: "HIDDEN", label: "Đang ẩn", count: counts.hidden },
    { id: "OUT_OF_STOCK", label: "Hết kho", count: counts.outOfStock },
  ];

  return (
    <div className="space-y-3">
      {/* Compact Toolbar for Personal Products */}
      <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {statusTabs.map((tab) => {
              const active = status === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onStatus(tab.id)}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition cursor-pointer",
                    active
                      ? "bg-slate-900 text-white shadow-2xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                  )}
                >
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                      active ? "bg-white/20 text-white" : "bg-slate-200/70 text-slate-600",
                    )}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative flex-1 min-w-[220px] max-w-md ml-auto">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
            <Input
              className="h-8 pl-8 pr-8 text-xs rounded-lg border-slate-200"
              onChange={(event) => onQuery(event.target.value)}
              placeholder="Tìm tên sản phẩm của bạn..."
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
      </section>

      {/* Personal Products Table / List */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        {data.items.length > 0 ? (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                <thead className="bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4">Sản phẩm của tôi</th>
                    <th className="py-2.5 px-4 w-44">Giá bán & Bảo hành</th>
                    <th className="py-2.5 px-4 w-64">Kho tài khoản / Giao hàng</th>
                    <th className="py-2.5 px-4 w-36">Trạng thái</th>
                    <th className="py-2.5 px-4 w-36 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.items.map((product) => {
                    const busy = busyIds.has(product.id);
                    const isLocalInventory = product.fulfillment_mode === "LOCAL_INVENTORY";
                    const stockCount = typeof product.stock_quantity === "number" ? product.stock_quantity : 0;

                    return (
                      <tr key={product.id} className="hover:bg-slate-50/60 transition">
                        {/* Column 1: Product Identity */}
                        <td className="py-3 px-4">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-bold text-sm text-ink">{product.name}</span>
                                <a
                                  href={`/?product=${encodeURIComponent(product.slug)}#products`}
                                  target="_blank"
                                  rel="noreferrer"
                                  title="Xem trên trang chủ"
                                  className="inline-flex items-center text-slate-400 hover:text-blue-600 transition"
                                >
                                  <ExternalLink size={13} />
                                </a>
                              </div>
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                {product.show_on_web !== false && (
                                  <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold bg-sky-50 text-sky-700 border border-sky-200/60">
                                    <Globe2 size={11} /> Web
                                  </span>
                                )}
                                {product.show_on_telegram && (
                                  <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200/60">
                                    <MessageCircle size={11} /> Telegram
                                  </span>
                                )}
                                {product.checkout_input_mode === "EMAIL" && (
                                  <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold bg-indigo-50/80 text-indigo-700 border border-indigo-200/60">
                                    <Mail size={11} /> Khách nhập Email
                                  </span>
                                )}
                                {product.is_featured && (
                                  <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/60">
                                    <Flame size={11} /> Bán chạy
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Column 2: Price & Warranty */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-baseline gap-1.5">
                            <strong className="text-sm font-bold text-emerald-700">
                              {formatCurrency(product.sell_price)}
                            </strong>
                            {product.compare_at_price && product.compare_at_price > product.sell_price ? (
                              <span className="text-[11px] text-slate-400 line-through">
                                {formatCurrency(product.compare_at_price)}
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                            <ShieldCheck size={12} className="text-slate-400 shrink-0" />
                            <span className="truncate max-w-[150px]">
                              {product.warranty_policy || "Không bảo hành"}
                            </span>
                          </div>
                        </td>

                        {/* Column 3: Delivery & Quick Inventory Action */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          {isLocalInventory ? (
                            <div className="flex items-center gap-2">
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold border",
                                  stockCount > 0
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200/60"
                                    : "bg-amber-50 text-amber-700 border-amber-200/60",
                                )}
                              >
                                {stockCount > 0 ? `Còn ${stockCount} acc` : "Hết acc (0)"}
                              </span>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => onManageInventory(product)}
                                className="inline-flex h-7 items-center gap-1 rounded-md bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-700 transition cursor-pointer shadow-2xs"
                              >
                                <PackagePlus size={13} />
                                <span>Nạp / Xem kho</span>
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600 border border-slate-200">
                                Giao thủ công
                              </span>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => onManageInventory(product)}
                                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                                title="Chuyển sang giao tự động từ kho và nạp tài khoản"
                              >
                                <PackagePlus size={12} />
                                <span>Nạp kho</span>
                              </button>
                            </div>
                          )}
                        </td>

                        {/* Column 4: Quick Status & Featured Toggle */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onVisibility(product)}
                              title="Bấm để bật/tắt bán trên shop"
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold border transition cursor-pointer",
                                product.is_active
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                                  : "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200",
                              )}
                            >
                              {product.is_active ? <Eye size={12} /> : <EyeOff size={12} />}
                              <span>{product.is_active ? "Đang bán" : "Đang ẩn"}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onFeatured(product)}
                              title={product.is_featured ? "Bỏ đánh dấu bán chạy" : "Đánh dấu bán chạy"}
                              className={cn(
                                "grid h-7 w-7 place-items-center rounded-full border transition cursor-pointer",
                                product.is_featured
                                  ? "bg-amber-50 text-amber-600 border-amber-200"
                                  : "bg-white text-slate-400 border-slate-200 hover:text-slate-700",
                              )}
                            >
                              <Flame size={13} />
                            </button>
                          </div>
                        </td>

                        {/* Column 5: Actions */}
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onEdit(product)}
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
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
                              className="grid h-8 w-8 place-items-center rounded-md border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 transition cursor-pointer"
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
                  <div key={product.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm text-ink">{product.name}</p>
                        <p className="mt-0.5 text-sm font-bold text-emerald-700">
                          {formatCurrency(product.sell_price)}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onVisibility(product)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold border",
                          product.is_active
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-slate-100 text-slate-600 border-slate-200",
                        )}
                      >
                        {product.is_active ? "Đang bán" : "Đang ẩn"}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-1.5">
                        {isLocalInventory ? (
                          <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            Kho: {stockCount} acc
                          </span>
                        ) : (
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                            Giao thủ công
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onManageInventory(product)}
                          className="inline-flex h-7 items-center gap-1 rounded bg-emerald-600 px-2.5 text-[11px] font-semibold text-white"
                        >
                          <PackagePlus size={12} />
                          <span>Nạp kho</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onEdit(product)}
                          className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700"
                        >
                          <Pencil size={12} /> Sửa
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onDelete(product)}
                          className="grid h-7 w-7 place-items-center rounded border border-rose-200 bg-rose-50 text-rose-700"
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
            <PackageOpen className="mx-auto text-slate-300" size={36} />
            <p className="mt-3 text-sm font-bold text-ink">
              {query || status !== "ALL"
                ? "Không có sản phẩm cá nhân nào khớp bộ lọc"
                : "Bạn chưa có sản phẩm cá nhân nào"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Tạo sản phẩm riêng để tự định giá, nạp tài khoản vào kho tự động hoặc tự giao thủ công.
            </p>
            <div className="mt-4">
              <Button className="h-9 gap-1.5 px-4 text-xs" onClick={onCreate}>
                <Plus size={15} />
                <span>Tạo sản phẩm mới</span>
              </Button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/50 px-4 py-2.5 text-xs text-slate-500">
          <span>
            Tổng <strong className="font-semibold text-ink">{data.total}</strong> sản phẩm{" "}
            {data.total > 0 ? `(Hiển thị ${first}–${last})` : ""}
            {revalidating ? " · Đang làm mới..." : ""}
          </span>
          <ProductPagination onPage={onPage} page={data.page} pageSize={data.pageSize} total={data.total} />
        </div>
      </section>
    </div>
  );
}
