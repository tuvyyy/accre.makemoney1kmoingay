"use client";

import {
  Bot,
  Box,
  CheckCircle2,
  Crown,
  Eye,
  Mail,
  Package,
  PlayCircle,
  ShoppingCart,
  Video,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { cn, formatCurrency, getShortDescription, getStockStatusLabel } from "@/lib/utils";
import type { Product } from "@/types";

function ProductIcon({ product }: { product: Product }) {
  const text = `${product.name} ${product.category ?? ""}`.toLowerCase();

  if (text.includes("gpt") || text.includes("chatgpt") || text.includes("gemini")) {
    return <Bot size={22} />;
  }

  if (text.includes("capcut") || text.includes("video")) {
    return <Video size={22} />;
  }

  if (text.includes("youtube") || text.includes("netflix")) {
    return <PlayCircle size={22} />;
  }

  if (text.includes("mail") || text.includes("gmail") || text.includes("outlook")) {
    return <Mail size={22} />;
  }

  if (text.includes("pro") || text.includes("premium") || text.includes("plus")) {
    return <Crown size={22} />;
  }

  return <Package size={22} />;
}

function getTags(product: Product) {
  const text = `${product.name} ${product.description ?? ""} ${product.category ?? ""}`.toLowerCase();
  const candidates = [
    ["api", "API"],
    ["mail", "Mail"],
    ["trial", "Trial"],
    ["premium", "Premium"],
    ["plus", "Plus"],
    ["otp", "OTP"],
    ["icloud", "iCloud"],
    ["gmail", "Gmail"],
    ["code", "Code"],
  ];
  const tags = candidates
    .filter(([keyword]) => text.includes(keyword))
    .map(([, label]) => label);

  if (product.fulfillment_type === "API") {
    tags.unshift("Auto");
  }

  return Array.from(new Set(tags)).slice(0, 4);
}

function getIconTone(product: Product) {
  const text = `${product.name} ${product.category ?? ""}`.toLowerCase();

  if (text.includes("gpt") || text.includes("gemini")) {
    return "from-emerald-500 to-cyan-500";
  }

  if (text.includes("youtube") || text.includes("netflix")) {
    return "from-red-500 to-rose-400";
  }

  if (text.includes("capcut")) {
    return "from-slate-800 to-cyan-500";
  }

  if (text.includes("mail") || text.includes("outlook") || text.includes("gmail")) {
    return "from-blue-500 to-cyan-500";
  }

  return "from-emerald-500 to-slate-700";
}

function ProductStatusPill({ status }: { status: string }) {
  const available = status === "AVAILABLE";
  const outOfStock = status === "OUT_OF_STOCK";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ring-1",
        available && "bg-emerald-50 text-emerald-700 ring-emerald-200",
        outOfStock && "bg-rose-50 text-rose-700 ring-rose-200",
        !available && !outOfStock && "bg-cyan-50 text-cyan-700 ring-cyan-200",
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          available && "bg-emerald-500",
          outOfStock && "bg-rose-500",
          !available && !outOfStock && "bg-cyan-500",
        )}
      />
      {getStockStatusLabel(status)}
    </span>
  );
}

function ProductSlidePanel({
  product,
  isOutOfStock,
  isOpen,
}: {
  product: Product;
  isOutOfStock: boolean;
  isOpen: boolean;
}) {
  return (
    <div
      className={cn(
        "absolute inset-x-3 bottom-3 z-10 translate-y-[calc(100%+1rem)] rounded-[20px] border border-white/80 bg-white/95 p-3 opacity-0 shadow-[0_20px_60px_rgba(15,23,42,0.20)] backdrop-blur transition-all duration-300 ease-out group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100",
        isOpen && "translate-y-0 opacity-100",
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
            Giá bán
          </p>
          <p className="mt-0.5 text-xl font-bold text-slate-950">
            {formatCurrency(product.sell_price)}
          </p>
        </div>
        <ProductStatusPill status={product.stock_status} />
      </div>
      <p className="mt-2 text-xs font-medium text-slate-500">
        Xem kỹ mô tả trước khi mua.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Link
          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-800 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-emerald-200 hover:text-emerald-700"
          href={`/product/${product.slug}`}
          onClick={(event) => event.stopPropagation()}
        >
          <Eye size={15} />
          Chi tiết
        </Link>
        {isOutOfStock ? (
          <button
            className="inline-flex h-10 cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-slate-100 text-sm font-bold text-slate-400"
            disabled
            type="button"
          >
            <ShoppingCart size={15} />
            Hết hàng
          </button>
        ) : (
          <Link
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-slate-950 text-sm font-bold text-white transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-emerald-600"
            href={`/checkout/${product.slug}`}
            onClick={(event) => event.stopPropagation()}
          >
            <ShoppingCart size={15} />
            Mua ngay
          </Link>
        )}
      </div>
    </div>
  );
}

export function ProductCard({
  product,
  index = 0,
}: {
  product: Product;
  index?: number;
}) {
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const tags = useMemo(() => getTags(product), [product]);
  const isOutOfStock = product.stock_status === "OUT_OF_STOCK";

  return (
    <article
      className={cn(
        "group relative flex min-h-[21rem] cursor-pointer flex-col overflow-hidden rounded-[24px] border border-slate-200 bg-white p-4 shadow-[0_16px_50px_rgba(15,23,42,0.07)] transition-all duration-200 ease-out hover:-translate-y-1 hover:border-emerald-200 hover:shadow-xl",
        isOutOfStock && "opacity-75",
      )}
      onClick={() => setIsPanelOpen((value) => !value)}
      style={{
        animation: "ticketFadeUp 420ms ease-out both",
        animationDelay: `${Math.min(index * 35, 280)}ms`,
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={cn(
              "grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-[0_14px_30px_rgba(15,23,42,0.18)]",
              getIconTone(product),
            )}
          >
            <ProductIcon product={product} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold uppercase tracking-wide text-slate-400">
              {product.category ?? "Digital access"}
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-slate-500">
              <CheckCircle2 className="text-emerald-500" size={14} />
              {product.fulfillment_type === "API" ? "Giao tự động" : "Shop xử lý"}
            </p>
          </div>
        </div>
        <ProductStatusPill status={product.stock_status} />
      </div>

      <div className="mt-5 flex flex-1 flex-col">
        <h3 className="line-clamp-2 min-h-[3.25rem] text-lg font-bold leading-snug text-slate-950">
          {product.name}
        </h3>
        <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-600">
          {getShortDescription(product)}
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {tags.length > 0 ? (
            tags.map((tag) => (
              <span
                className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600"
                key={tag}
              >
                {tag}
              </span>
            ))
          ) : (
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
              Digital
            </span>
          )}
        </div>

        <div className="mt-auto flex items-end justify-between gap-3 pt-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
              Giá bán
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-950">
              {formatCurrency(product.sell_price)}
            </p>
          </div>
          <div className="grid h-10 w-10 place-items-center rounded-2xl bg-emerald-50 text-emerald-600 transition-all duration-200 ease-out group-hover:scale-105">
            <Box size={18} />
          </div>
        </div>
      </div>

      <ProductSlidePanel
        isOpen={isPanelOpen}
        isOutOfStock={isOutOfStock}
        product={product}
      />
    </article>
  );
}
