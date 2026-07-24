"use client";

import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  Check,
  Heart,
  Play,
  Plus,
  Search,
  Shield,
  Star,
  Users,
  X,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AccReMark, AccReWordmark } from "@/components/brand/AccReLogo";
import { ProductArtwork } from "@/components/shop/ProductArtwork";
import { useLiveProducts } from "@/components/shop/useLiveProducts";
import { cn, formatCurrency, getShortDescription } from "@/lib/utils";
import type { Product } from "@/types";

const INK = "#0a0f1c";
const PAPER = "#f4ecdc";
const PAPER2 = "#ebe0c9";
const SIG = "#ff5c39";

const SERIF = "var(--font-store-serif)";
const SANS = "var(--font-store-sans)";
const MONO = "var(--font-store-mono)";

const grain =
  "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 400 400' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E\")";

type DisplayProduct = Product & {
  brand: string;
  displayCategory: string;
  displayHue: string;
  displayNote: string;
  displayTag: string | null;
  originalPrice: number;
  features: string[];
};

const fallbackCategories = ["Tất cả", "AI", "Streaming", "Design", "Office", "Mail", "Cloud", "API"];

function inferCategory(product: Product) {
  const text = `${product.name} ${product.category ?? ""}`.toLowerCase();

  if (product.category) {
    return product.category;
  }

  if (text.includes("gpt") || text.includes("gemini") || text.includes("ai")) {
    return "AI";
  }

  if (text.includes("netflix") || text.includes("youtube")) {
    return "Streaming";
  }

  if (text.includes("capcut") || text.includes("canva") || text.includes("adobe")) {
    return "Design";
  }

  if (text.includes("mail") || text.includes("gmail") || text.includes("outlook")) {
    return "Mail";
  }

  if (text.includes("drive") || text.includes("cloud")) {
    return "Cloud";
  }

  return "Digital";
}

function getProviderKey(product: Product) {
  return `${product.provider?.code ?? ""} ${product.provider?.name ?? ""} ${
    product.provider_product?.provider?.code ?? ""
  } ${product.provider_product?.provider?.name ?? ""}`.toLowerCase();
}

function getHue(product: Product, category: string) {
  const providerKey = getProviderKey(product);

  if (providerKey.includes("hatde") || providerKey.includes("hạt dẻ")) {
    return "#b7791f";
  }

  if (providerKey.includes("sumistore") || providerKey.includes("sumi")) {
    return "#b8875b";
  }

  if (providerKey.includes("canboso")) {
    return "#256f8a";
  }

  if (providerKey.includes("blackhatworld") || providerKey.includes("bhw")) {
    return "#111827";
  }

  if (providerKey.includes("hsoulz")) {
    return "#15803d";
  }

  const text = `${product.name} ${category}`.toLowerCase();

  if (text.includes("netflix") || text.includes("youtube")) {
    return "#8a1a1a";
  }

  if (text.includes("gpt") || text.includes("mail") || text.includes("gmail")) {
    return "#2d5f4e";
  }

  if (text.includes("gemini") || text.includes("outlook") || text.includes("office")) {
    return "#2b4785";
  }

  if (text.includes("capcut") || text.includes("canva") || text.includes("design")) {
    return "#a13858";
  }

  if (text.includes("drive") || text.includes("cloud")) {
    return "#5a3b8f";
  }

  return ["#2d5f4e", "#8a5a1a", "#1e3a8a", "#245e3a"][product.name.length % 4];
}

function buildFeatures(product: Product, category: string) {
  const values = [
    product.fulfillment_type === "API" ? "Giao tự động" : "Shop xử lý",
    product.support_level || category,
    product.warranty_policy ? "Bảo hành" : "Check kỹ mô tả",
  ];

  return Array.from(new Set(values)).slice(0, 3);
}

function toDisplayProduct(product: Product, index: number): DisplayProduct {
  const displayCategory = inferCategory(product);
  const providerName = product.provider?.name ?? product.provider_product?.provider?.name;
  const brand =
    providerName ??
    product.external_product_id?.split("_").at(0)?.toUpperCase() ??
    displayCategory;
  const originalPrice = product.compare_at_price && product.compare_at_price > product.sell_price
    ? product.compare_at_price
    : 0;
  const tags = ["BEST", "NEW", "HOT", "SALE", "AUTO"];
  const displayTag =
    product.stock_status === "OUT_OF_STOCK"
      ? "HẾT"
      : product.fulfillment_type === "API"
        ? "AUTO"
        : tags[index % tags.length];

  return {
    ...product,
    brand,
    displayCategory,
    displayHue: getHue(product, displayCategory),
    displayNote: getShortDescription(product),
    displayTag,
    originalPrice,
    features: buildFeatures(product, displayCategory),
  };
}

function useStorefrontProducts(products: Product[]) {
  return useMemo(() => {
    return products.map(toDisplayProduct);
  }, [products]);
}

function productHref(product: DisplayProduct) {
  return `/checkout/${product.slug}`;
}

function Rail() {
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-16 flex-col items-center justify-between border-r border-white/10 bg-[#0a0f1c] py-6 lg:flex">
      <Link className="grid h-9 w-9 place-items-center" href="/">
        <AccReMark className="h-9 w-9 text-[1.05rem]" />
      </Link>
      <div className="flex-1 items-center justify-center">
        <div
          className="mt-56 -rotate-90 whitespace-nowrap text-[10px] uppercase tracking-[0.4em] text-[#f4ecdc]/45"
          style={{ fontFamily: MONO }}
        >
          ACC RE · DIGITAL GOODS
        </div>
      </div>
      <div className="flex flex-col gap-2.5 text-[9px] font-semibold text-[#f4ecdc]/45">
        {["TG", "ZL", "FB"].map((item) => (
          <a className="transition hover:text-[#ff5c39]" href="#contact" key={item}>
            {item}
          </a>
        ))}
      </div>
    </aside>
  );
}

function TopNav({ count }: { count: number }) {
  return (
    <div className="fixed left-0 right-0 top-0 z-40 flex h-14 items-center justify-between bg-[#f4ecdc]/90 px-4 backdrop-blur-xl lg:left-16 lg:px-8">
      <div className="flex items-center gap-4 sm:gap-6">
        <Link className="flex items-center" href="/">
          <AccReWordmark />
        </Link>
        <span
          className="hidden text-[10px] uppercase tracking-[0.24em] text-[#0a0f1c]/45 sm:block"
          style={{ fontFamily: MONO }}
        >
          Số 12 · Tháng 07 · 2026
        </span>
      </div>
      <nav className="hidden items-center gap-1 text-xs font-semibold text-[#0a0f1c]/60 lg:flex">
        <a className="px-3 py-1.5 text-[#0a0f1c] transition hover:text-[#ff5c39]" href="#top">
          Chỉ mục
        </a>
        <Link className="px-3 py-1.5 transition hover:text-[#ff5c39]" href="/#products">
          Sản phẩm
        </Link>
        <Link className="px-3 py-1.5 transition hover:text-[#ff5c39]" href="/order/RH20260707001">
          Tra đơn
        </Link>
        <a className="px-3 py-1.5 transition hover:text-[#ff5c39]" href="#contact">
          Hỗ trợ
        </a>
      </nav>
      <div className="flex items-center gap-2">
        <a
          className="rounded-full bg-[#0a0f1c] px-3 py-1.5 text-[11px] uppercase tracking-[0.12em] text-[#f4ecdc] transition hover:-translate-y-0.5"
          href="#products"
          style={{ fontFamily: MONO }}
        >
          Kho [{String(count).padStart(2, "0")}]
        </a>
        <Link
          className="rounded-full bg-[#ff5c39] px-4 py-1.5 text-xs font-bold text-[#0a0f1c] transition hover:-translate-y-0.5"
          href="/admin"
        >
          Admin ↗
        </Link>
      </div>
    </div>
  );
}

function Hero({
  minPrice,
  onSearch,
}: {
  minPrice: number;
  onSearch: (value: string) => void;
}) {
  const [value, setValue] = useState("");
  const chips = ["ChatGPT", "Netflix", "Gemini", "Canva", "CapCut", "Mail"];

  function submit(query = value) {
    onSearch(query);
    document.getElementById("products")?.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <section
      className="relative min-h-screen px-5 pb-12 pt-32 sm:px-8 lg:px-12"
      id="top"
      style={{ background: PAPER }}
    >
      <div className="absolute right-5 top-28 hidden text-right sm:block">
        <div className="text-[10px] uppercase tracking-[0.3em] text-[#0a0f1c]/60" style={{ fontFamily: MONO }}>
          Vol. 12
        </div>
        <div className="text-[13px] italic text-[#0a0f1c]/60" style={{ fontFamily: SERIF }}>
          fresh · vietnam
        </div>
      </div>

      <div className="mb-6 flex items-baseline gap-3 animate-[storeFadeUp_700ms_ease-out_both]">
        <span className="text-2xl font-light italic text-[#ff5c39]" style={{ fontFamily: SERIF }}>
          —
        </span>
        <span className="text-[11px] uppercase tracking-[0.3em] text-[#0a0f1c]/60" style={{ fontFamily: MONO }}>
          01 / Chỉ mục
        </span>
      </div>

      <div className="relative">
        <h1
          className="max-w-[1200px] animate-[storeFadeUp_900ms_ease-out_120ms_both] text-[clamp(4.25rem,12vw,11.25rem)] font-normal leading-[0.88] tracking-[-0.04em] text-[#0a0f1c]"
          style={{ fontFamily: SERIF }}
        >
          Tài khoản
          <br />
          <span className="font-light italic">premium</span>{" "}
          <span className="inline-flex translate-y-[-0.1em] rounded-lg bg-[#0a0f1c] px-[0.4em] py-[0.12em] align-middle text-[0.55em] font-black not-italic tracking-[-0.02em] text-[#f4ecdc]">
            50+
          </span>
          <br />
          <span className="font-medium italic text-[#ff5c39]">giá rẻ</span> bất ngờ.
        </h1>

        <div className="pointer-events-none absolute right-[18%] top-[8%] hidden animate-[storeFloat_5s_ease-in-out_infinite] items-center gap-2 rounded-full bg-[#ff5c39] px-3 py-1.5 text-[10px] uppercase tracking-[0.2em] text-[#0a0f1c] lg:flex" style={{ fontFamily: MONO }}>
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-black" />
          Sale đang diễn ra
        </div>

        <div className="pointer-events-none absolute bottom-[10%] right-[3%] hidden max-w-[220px] animate-[storeFloat_6s_ease-in-out_infinite] lg:block">
          <div className="text-[15px] italic leading-6 text-[#0a0f1c]/55" style={{ fontFamily: SERIF }}>
            <span className="align-[-12px] text-[40px] leading-none text-[#ff5c39]">&ldquo;</span>
            Giao hàng nhanh, giá lại tốt hơn thị trường.
          </div>
          <div className="mt-2 flex items-center gap-2">
            <div className="h-px w-6 bg-[#0a0f1c]/30" />
            <span className="text-[9px] uppercase tracking-[0.2em] text-[#0a0f1c]/50" style={{ fontFamily: MONO }}>
              Khách quen
            </span>
          </div>
        </div>
      </div>

      <div className="mt-12 grid gap-8 animate-[storeFadeUp_700ms_ease-out_260ms_both] lg:grid-cols-12 lg:items-end">
        <div className="lg:col-span-5">
          <div className="mb-2 text-[10px] uppercase tracking-[0.3em] text-[#0a0f1c]/50" style={{ fontFamily: MONO }}>
            Trong số này ↓
          </div>
          <p className="text-[17px] leading-7 text-[#0a0f1c]/75" style={{ fontFamily: SERIF }}>
            ChatGPT · Netflix · Gemini · YouTube · CapCut · Mail · Drive · API và nhiều tài nguyên MMO khác.
          </p>
        </div>

        <div className="lg:col-span-5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 text-[#0a0f1c]/70"
              size={15}
            />
            <input
              className="w-full border-0 border-b-[1.5px] border-[#0a0f1c] bg-transparent py-3 pl-7 pr-24 text-[13px] text-[#0a0f1c] outline-none transition focus:border-[#ff5c39]"
              onChange={(event) => setValue(event.target.value)}
              onKeyDown={(event) => event.key === "Enter" && submit()}
              placeholder="Tìm dịch vụ..."
              value={value}
            />
            <button
              className="absolute right-0 top-1/2 flex -translate-y-1/2 items-center gap-1.5 text-xs font-bold text-[#0a0f1c] transition hover:text-[#ff5c39]"
              onClick={() => submit()}
              type="button"
            >
              Tìm <ArrowRight size={13} />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {chips.map((chip) => (
              <button
                className="rounded-full border border-[#0a0f1c]/25 px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] text-[#0a0f1c]/90 transition hover:border-[#ff5c39] hover:text-[#ff5c39]"
                key={chip}
                onClick={() => submit(chip)}
                style={{ fontFamily: MONO }}
                type="button"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>

        <div className="text-left lg:col-span-2 lg:text-right">
          <div className="text-[64px] font-light leading-none text-[#ff5c39]" style={{ fontFamily: SERIF }}>
            {minPrice ? Math.round(minPrice / 1000) : 35}
            <span className="text-xl">k</span>
          </div>
          <div className="text-[9px] uppercase tracking-[0.2em] text-[#0a0f1c]/50" style={{ fontFamily: MONO }}>
            Từ · giá khởi điểm
          </div>
        </div>
      </div>
    </section>
  );
}

function StatsStrip({ count }: { count: number }) {
  return (
    <div className="border-y border-[#f4ecdc]/20 bg-[#0a0f1c] px-5 py-6 text-[#f4ecdc] sm:px-8 lg:px-12">
      <div className="text-4xl font-normal leading-none tracking-normal" style={{ fontFamily: SERIF }}>
        {String(count).padStart(2, "0")}
      </div>
      <div className="mt-1.5 text-[10px] uppercase tracking-[0.3em] text-[#f4ecdc]/55" style={{ fontFamily: MONO }}>
        sản phẩm thật trong database
      </div>
    </div>
  );
}

function Featured({
  onView,
  products,
}: {
  onView: (product: DisplayProduct) => void;
  products: DisplayProduct[];
}) {
  return (
    <section className="px-5 py-20 sm:px-8 lg:px-12" style={{ background: PAPER }}>
      <div className="mb-10 flex items-baseline justify-between gap-4">
        <div>
          <div className="mb-4 flex items-baseline gap-3">
            <span className="text-[22px] font-light italic text-[#ff5c39]" style={{ fontFamily: SERIF }}>
              —
            </span>
            <span className="text-[11px] uppercase tracking-[0.3em] text-[#0a0f1c]/60" style={{ fontFamily: MONO }}>
              02 / Tuyển chọn của shop
            </span>
          </div>
          <h2 className="text-[clamp(2.5rem,6vw,3.5rem)] font-normal leading-none tracking-[-0.03em] text-[#0a0f1c]" style={{ fontFamily: SERIF }}>
            Được chọn <span className="italic text-[#ff5c39]">thủ công</span>.
          </h2>
        </div>
        <div className="hidden text-[10px] uppercase tracking-[0.2em] text-[#0a0f1c]/50 sm:block" style={{ fontFamily: MONO }}>
          Cuộn ngang →
        </div>
      </div>

      <div className="-mx-5 flex gap-6 overflow-x-auto px-5 pb-4 [scrollbar-width:none] sm:-mx-8 sm:px-8 lg:-mx-12 lg:px-12">
        {products.slice(0, 5).map((product, index) => (
          <article
            className="w-[300px] shrink-0 animate-[storeFadeUp_540ms_ease-out_both] sm:w-[340px]"
            key={product.id}
            style={{ animationDelay: `${index * 80}ms` }}
          >
            <div
              className="group relative mb-4 aspect-[3/4] cursor-pointer overflow-hidden rounded-lg transition-all duration-300 hover:-translate-y-1"
              onClick={() => onView(product)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onView(product);
                }
              }}
              role="button"
              tabIndex={0}
            >
              <ProductArtwork product={product} />
              <div className="absolute left-4 top-4 flex items-center gap-2">
                {product.displayTag && (
                  <span className="rounded-full bg-[#ff5c39] px-2 py-0.5 text-[9px] uppercase tracking-[0.2em] text-[#0a0f1c]" style={{ fontFamily: MONO }}>
                    {product.displayTag}
                  </span>
                )}
              </div>
              <span className="absolute right-4 top-4 text-[10px] uppercase tracking-[0.2em] text-[#f4ecdc]/70" style={{ fontFamily: MONO }}>
                N° {String(index + 1).padStart(2, "0")}
              </span>
              <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-3">
                <div>
                  <div className="text-[9px] uppercase tracking-[0.25em] text-[#f4ecdc]/60" style={{ fontFamily: MONO }}>
                    {product.warehouse_label ?? "Kho khác"} · {product.brand}
                  </div>
                  <div className="mt-1 text-[28px] font-normal leading-none tracking-[-0.02em] text-[#f4ecdc]" style={{ fontFamily: SERIF }}>
                    {product.name}
                  </div>
                </div>
                <Link
                  className="relative z-20 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#f4ecdc] text-[#0a0f1c] transition group-hover:scale-105"
                  href={productHref(product)}
                  onClick={(event) => event.stopPropagation()}
                >
                  <Plus size={17} />
                </Link>
              </div>
            </div>
            <div className="flex items-start justify-between gap-4">
              <p className="line-clamp-2 flex-1 text-sm italic leading-5 text-[#0a0f1c]/70" style={{ fontFamily: SERIF }}>
                {product.displayNote}
              </p>
              <div className="text-right">
                <div className="text-[22px] font-medium leading-none text-[#0a0f1c]" style={{ fontFamily: SERIF }}>
                  {formatCurrency(product.sell_price)}
                </div>
                {product.originalPrice > 0 && (
                  <div className="mt-1 text-[9px] text-[#0a0f1c]/40 line-through" style={{ fontFamily: MONO }}>
                    {formatCurrency(product.originalPrice)}
                  </div>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function BentoCard({
  product,
  index,
  big,
  className,
  onToast,
  onView,
}: {
  product: DisplayProduct;
  index: number;
  big: boolean;
  className: string;
  onToast: () => void;
  onView: (product: DisplayProduct) => void;
}) {
  const [liked, setLiked] = useState(false);
  const discount =
    product.originalPrice > product.sell_price && product.originalPrice > 0
      ? Math.round(((product.originalPrice - product.sell_price) / product.originalPrice) * 100)
      : 0;

  return (
    <article
      className={cn(
        "group relative min-h-[180px] cursor-pointer overflow-hidden rounded-2xl transition-all duration-300 hover:-translate-y-1",
        className,
        product.stock_status === "OUT_OF_STOCK" && "opacity-70",
      )}
      style={{
        animation: "storeFadeUp 520ms ease-out both",
        animationDelay: `${Math.min(index * 45, 360)}ms`,
      }}
      onClick={() => onView(product)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onView(product);
        }
      }}
      role="button"
      tabIndex={0}
    >
      <ProductArtwork product={product} />

      <div className="relative z-10 flex h-full flex-col p-5">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2">
            {product.displayTag && (
              <span className="rounded-full bg-[#ff5c39] px-2 py-0.5 text-[8.5px] uppercase tracking-[0.2em] text-[#0a0f1c]" style={{ fontFamily: MONO }}>
                {product.displayTag}
              </span>
            )}
            <span className="text-[9px] uppercase tracking-[0.2em] text-[#f4ecdc]/55" style={{ fontFamily: MONO }}>
              N° {String(index + 1).padStart(2, "0")}
            </span>
          </div>
          <button
            className="text-[#f4ecdc]/55 transition hover:scale-110 hover:text-[#ff5c39]"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setLiked((value) => !value);
            }}
            type="button"
          >
            <Heart fill={liked ? SIG : "transparent"} size={14} />
          </button>
        </div>

        <div className="flex-1" />

        <div>
          <div className="mb-1 text-[9px] uppercase tracking-[0.25em] text-[#f4ecdc]/55" style={{ fontFamily: MONO }}>
            {product.warehouse_label ?? "Kho khác"} · {product.brand}
          </div>
          <h3 className={cn("line-clamp-2 font-normal leading-none tracking-[-0.02em] text-[#f4ecdc]", big ? "text-[34px]" : "text-[22px]")} style={{ fontFamily: SERIF }}>
            {product.name}
          </h3>
          {big && (
            <p className="mt-3 line-clamp-2 text-[13px] italic leading-5 text-[#f4ecdc]/75" style={{ fontFamily: SERIF }}>
              {product.displayNote}
            </p>
          )}

          <div className="mt-3 flex items-end justify-between gap-3">
            <div>
              <div className={cn("font-medium leading-none text-[#f4ecdc]", big ? "text-[26px]" : "text-xl")} style={{ fontFamily: SERIF }}>
                {formatCurrency(product.sell_price)}
              </div>
              <div className="mt-1 flex items-center gap-2">
                {product.originalPrice > 0 && (
                  <span className="text-[9px] text-[#f4ecdc]/50 line-through" style={{ fontFamily: MONO }}>
                    {formatCurrency(product.originalPrice)}
                  </span>
                )}
                {discount > 0 && (
                  <span className="text-[9px] font-bold text-[#ff5c39]" style={{ fontFamily: MONO }}>
                    -{discount}%
                  </span>
                )}
              </div>
            </div>

            <Link
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#f4ecdc] font-bold text-[#0a0f1c] transition hover:-translate-y-0.5",
                big ? "px-4 py-2.5 text-xs" : "px-3 py-2 text-[11px]",
                product.stock_status === "OUT_OF_STOCK" && "pointer-events-none opacity-60",
              )}
              href={productHref(product)}
              onClick={(event) => {
                event.stopPropagation();
                onToast();
              }}
            >
              {product.stock_status === "OUT_OF_STOCK" ? "Hết" : "Mua"} <ArrowRight size={12} />
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}

function Bento({
  products,
  query,
  onToast,
  onView,
}: {
  products: DisplayProduct[];
  query: string;
  onToast: () => void;
  onView: (product: DisplayProduct) => void;
}) {
  const categories = useMemo(
    () => Array.from(new Set([...fallbackCategories, ...products.map((item) => item.displayCategory)])),
    [products],
  );
  const [category, setCategory] = useState("Tất cả");

  const list = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return products.filter((product) => {
      const matchCategory = category === "Tất cả" || product.displayCategory === category;
      const matchQuery =
        !normalizedQuery ||
        product.name.toLowerCase().includes(normalizedQuery) ||
        product.displayNote.toLowerCase().includes(normalizedQuery) ||
        product.displayCategory.toLowerCase().includes(normalizedQuery);

      return matchCategory && matchQuery;
    });
  }, [category, products, query]);

  return (
    <section className="px-5 py-20 sm:px-8 lg:px-12" id="products" style={{ background: PAPER2 }}>
      <div className="mb-12">
        <div className="mb-4 flex items-baseline gap-3">
          <span className="text-[22px] font-light italic text-[#ff5c39]" style={{ fontFamily: SERIF }}>
            —
          </span>
          <span className="text-[11px] uppercase tracking-[0.3em] text-[#0a0f1c]/60" style={{ fontFamily: MONO }}>
            03 / Bộ sưu tập đầy đủ
          </span>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <h2 className="max-w-[760px] text-[clamp(2.5rem,6vw,3.5rem)] font-normal leading-none tracking-[-0.03em] text-[#0a0f1c]" style={{ fontFamily: SERIF }}>
            Cả một <span className="italic text-[#ff5c39]">vũ trụ</span> tài khoản, sắp xếp gọn gàng.
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {categories.map((item) => (
              <button
                className={cn(
                  "rounded-full border px-3 py-1.5 text-[11px] uppercase tracking-[0.15em] transition",
                  category === item
                    ? "border-[#0a0f1c] bg-[#0a0f1c] text-[#f4ecdc]"
                    : "border-[#0a0f1c]/25 text-[#0a0f1c] hover:border-[#ff5c39] hover:text-[#ff5c39]",
                )}
                key={item}
                onClick={() => setCategory(item)}
                style={{ fontFamily: MONO }}
                type="button"
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      </div>

      {list.length > 0 ? (
        <div className="grid auto-rows-[180px] grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-6">
          {list.map((product, index) => {
            const bigIndexes = [0, 5, 8];
            const wideIndexes = [3, 11];
            const tallIndexes = [1];
            const big = bigIndexes.includes(index) || tallIndexes.includes(index);
            let className = "md:col-span-1 xl:col-span-2";

            if (bigIndexes.includes(index)) {
              className = "md:col-span-1 md:row-span-2 xl:col-span-2";
            }

            if (wideIndexes.includes(index)) {
              className = "md:col-span-2 xl:col-span-3";
            }

            if (tallIndexes.includes(index)) {
              className = "md:col-span-1 md:row-span-2 xl:col-span-2";
            }

            return (
              <BentoCard
                big={big}
                className={className}
                index={index}
                key={product.id}
                onToast={onToast}
                onView={onView}
                product={product}
              />
            );
          })}
        </div>
      ) : (
        <div className="py-24 text-center">
          <div className="text-[40px] italic text-[#0a0f1c]/30" style={{ fontFamily: SERIF }}>
            không có gì phù hợp
          </div>
        </div>
      )}
    </section>
  );
}

function Manifesto() {
  const items = [
    {
      n: "i.",
      t: "Giao sau xác nhận",
      d: "Sản phẩm chỉ được chuẩn bị sau khi giao dịch của khách đã được xác nhận thành công.",
    },
    {
      n: "ii.",
      t: "Bảo hành rõ từng gói",
      d: "Mỗi gói bán ra có chính sách riêng, snapshot vào đơn để khách và shop cùng đối chiếu.",
    },
    {
      n: "iii.",
      t: "Nguồn hàng linh hoạt",
      d: "Mỗi sản phẩm có thể được chia thành nhiều gói với mức giá, thời hạn và chính sách hỗ trợ rõ ràng.",
    },
    {
      n: "iv.",
      t: "Hỗ trợ như người thật",
      d: "Khách có mã đơn, có trạng thái, có nơi tra cứu và có kênh liên hệ khi cần xử lý.",
    },
  ];

  return (
    <section className="px-5 py-24 text-[#f4ecdc] sm:px-8 lg:px-12" style={{ background: INK }}>
      <div className="mb-16 max-w-4xl">
        <div className="mb-4 flex items-baseline gap-3">
          <span className="text-[22px] font-light italic text-[#ff5c39]" style={{ fontFamily: SERIF }}>
            —
          </span>
          <span className="text-[11px] uppercase tracking-[0.3em] text-[#f4ecdc]/55" style={{ fontFamily: MONO }}>
            04 / Tuyên ngôn
          </span>
        </div>
        <h2 className="text-[clamp(3rem,7vw,4.5rem)] font-light leading-[0.95] tracking-[-0.03em]" style={{ fontFamily: SERIF }}>
          Bốn <span className="font-normal italic text-[#ff5c39]">lời hứa</span>,<br />
          không thêm không bớt.
        </h2>
      </div>

      <div className="grid gap-x-16 gap-y-14 md:grid-cols-2">
        {items.map((item, index) => (
          <div className="animate-[storeFadeUp_560ms_ease-out_both]" key={item.n} style={{ animationDelay: `${index * 90}ms` }}>
            <div className="flex items-start gap-6">
              <div className="min-w-[72px] shrink-0 text-[60px] font-light italic leading-[0.9] text-[#ff5c39]" style={{ fontFamily: SERIF }}>
                {item.n}
              </div>
              <div className="pt-3">
                <h3 className="mb-2.5 text-[28px] font-medium leading-tight tracking-[-0.02em]" style={{ fontFamily: SERIF }}>
                  {item.t}
                </h3>
                <p className="text-[15px] font-light leading-6 text-[#f4ecdc]/70" style={{ fontFamily: SERIF }}>
                  {item.d}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function CTA() {
  return (
    <section className="relative overflow-hidden px-5 py-24 text-[#0a0f1c] sm:px-8 lg:px-12" style={{ background: SIG }}>
      <div className="absolute inset-0 opacity-15" style={{ backgroundImage: grain }} />
      <div className="relative">
        <div className="mb-6 flex items-baseline gap-3">
          <span className="text-[22px] font-light italic" style={{ fontFamily: SERIF }}>
            —
          </span>
          <span className="text-[11px] uppercase tracking-[0.3em] text-[#0a0f1c]/70" style={{ fontFamily: MONO }}>
            05 / Bắt đầu ở đây
          </span>
        </div>

        <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-8">
            <h2 className="text-[clamp(4rem,9vw,8.25rem)] font-normal leading-[0.88] tracking-[-0.04em]" style={{ fontFamily: SERIF }}>
              Chọn gói,
              <br />
              <span className="font-light italic">chuyển khoản</span>{" "}
              <span className="rounded-2xl bg-[#0a0f1c] px-[0.25em] py-[0.05em] font-black not-italic tracking-[-0.03em] text-[#ff5c39]" style={{ fontFamily: SANS }}>
                nhận
              </span>
            </h2>
            <p className="mt-8 max-w-lg text-[17px] leading-7 text-[#0a0f1c]/75" style={{ fontFamily: SERIF }}>
              Sau khi tạo đơn, trang thanh toán sẽ hiển thị mã đơn và nội dung chuyển khoản. Đơn sẽ tự cập nhật và chuẩn bị sản phẩm khi giao dịch được xác nhận.
            </p>
          </div>

          <div className="flex flex-col gap-3 lg:col-span-4">
            <a
              className="flex w-full items-center justify-between rounded-full bg-[#0a0f1c] px-7 py-5 text-[15px] font-bold text-[#f4ecdc] transition hover:-translate-y-1"
              href="#products"
            >
              <span>Xem sản phẩm</span>
              <ArrowUpRight size={20} />
            </a>
            <Link
              className="flex w-full items-center justify-between rounded-full border-[1.5px] border-[#0a0f1c] px-7 py-5 text-[15px] font-bold text-[#0a0f1c] transition hover:-translate-y-1"
              href="/order/RH20260707001"
            >
              <span>Tra cứu đơn</span>
              <Play fill={INK} size={17} />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

function StoreFooter() {
  return (
    <footer className="px-5 pb-8 pt-16 text-[#f4ecdc] sm:px-8 lg:px-12" id="contact" style={{ background: INK }}>
      <div className="mb-16 grid gap-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <AccReWordmark className="text-[40px]" tone="light" />
          <p className="mt-4 max-w-xs text-sm font-light leading-6 text-[#f4ecdc]/60" style={{ fontFamily: SERIF }}>
            Mini shop tài nguyên số với quy trình chọn sản phẩm, thanh toán và nhận hàng rõ ràng.
          </p>
        </div>

        {[
          { h: "Chỉ mục", ls: ["AI Tools", "Streaming", "Design", "Mail", "API", "Cloud"] },
          { h: "Hỗ trợ", ls: ["Hướng dẫn mua", "Chính sách bảo hành", "Báo lỗi tài khoản", "Tra cứu đơn"] },
          { h: "Liên hệ", ls: ["Zalo · cập nhật", "Telegram · cập nhật", "Email · cập nhật", "Facebook"] },
        ].map((col) => (
          <div className="lg:col-span-2" key={col.h}>
            <div className="mb-4 text-[10px] uppercase tracking-[0.3em] text-[#f4ecdc]/50" style={{ fontFamily: MONO }}>
              {col.h}
            </div>
            <ul className="space-y-2.5">
              {col.ls.map((item) => (
                <li key={item}>
                  <a className="text-sm font-light text-[#f4ecdc]/75 transition hover:text-[#ff5c39]" href="#top" style={{ fontFamily: SERIF }}>
                    {item}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="overflow-hidden border-t border-[#f4ecdc]/20 pt-5">
        <div className="whitespace-nowrap text-[clamp(5rem,14vw,13.75rem)] font-light italic leading-[0.85] tracking-[-0.06em] text-[#ff5c39]/90" style={{ fontFamily: SERIF }}>
          buôn bán đắt.
        </div>
      </div>

      <div className="flex flex-col gap-4 border-t border-[#f4ecdc]/15 pt-6 text-[10px] uppercase tracking-[0.2em] text-[#f4ecdc]/40 sm:flex-row sm:items-center sm:justify-between" style={{ fontFamily: MONO }}>
        <span>© 2026 acc re · vietnam</span>
        <div className="flex gap-6">
          <a href="#top">Điều khoản</a>
          <a href="#top">Bảo mật</a>
          <a href="#top">Cookie</a>
        </div>
      </div>
    </footer>
  );
}

function ProductDetailDrawer({
  onClose,
  product,
}: {
  onClose: () => void;
  product: DisplayProduct | null;
}) {
  const [liked, setLiked] = useState(false);

  useEffect(() => {
    if (!product) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose, product]);

  if (!product) {
    return null;
  }

  const discount =
    product.originalPrice > product.sell_price && product.originalPrice > 0
      ? Math.round(((product.originalPrice - product.sell_price) / product.originalPrice) * 100)
      : 0;
  const isOutOfStock = product.stock_status === "OUT_OF_STOCK";
  const statusLabel =
    product.stock_status === "AVAILABLE"
      ? "Còn hàng"
      : product.stock_status === "CONTACT"
        ? "Liên hệ"
        : isOutOfStock
          ? "Hết hàng"
          : "Đang cập nhật";

  return (
    <>
      <button
        aria-label="Đóng chi tiết sản phẩm"
        className="fixed inset-0 z-[70] cursor-default bg-[#0a0f1c]/65 backdrop-blur-sm animate-[storeBackdropIn_220ms_ease-out_both]"
        onClick={onClose}
        type="button"
      />

      <aside
        aria-label={`Chi tiết ${product.name}`}
        className="fixed bottom-0 right-0 top-0 z-[80] w-full max-w-[560px] overflow-y-auto border-l border-[#0a0f1c]/15 bg-[#f4ecdc] text-[#0a0f1c] shadow-[0_30px_90px_rgba(10,15,28,0.35)] animate-[storeDrawerIn_360ms_cubic-bezier(0.22,1,0.36,1)_both]"
      >
        <div className="group relative h-[300px] overflow-hidden">
          <ProductArtwork product={product} />

          <button
            className="absolute right-5 top-5 grid h-10 w-10 place-items-center rounded-full bg-[#f4ecdc]/25 text-[#f4ecdc] backdrop-blur transition hover:bg-[#f4ecdc]/35"
            onClick={onClose}
            type="button"
          >
            <X size={17} />
          </button>

          {product.displayTag ? (
            <span
              className="absolute left-5 top-5 rounded-full bg-[#ff5c39] px-3 py-1 text-[10px] uppercase tracking-[0.2em] text-[#0a0f1c]"
              style={{ fontFamily: MONO }}
            >
              {product.displayTag}
            </span>
          ) : null}

          <div className="absolute bottom-6 left-7 right-7">
            <div
              className="mb-1 text-[10px] uppercase tracking-[0.3em] text-[#f4ecdc]/62"
              style={{ fontFamily: MONO }}
            >
              {product.warehouse_label ?? "Kho khác"} · {product.brand} · {product.displayCategory}
            </div>
            <h2
              className="text-[40px] font-normal leading-none tracking-[-0.03em] text-[#f4ecdc]"
              style={{ fontFamily: SERIF }}
            >
              {product.name}
            </h2>
          </div>
        </div>

        <div className="space-y-8 px-7 py-8">
          <div className="flex flex-wrap items-center gap-5">
            <div className="flex items-center gap-2">
              {Array.from({ length: 5 }).map((_, index) => (
                <Star
                  fill={index < 4 ? SIG : "transparent"}
                  key={index}
                  size={14}
                  style={{ color: SIG, opacity: index < 4 ? 1 : 0.35 }}
                />
              ))}
              <span className="ml-1 text-xs font-bold" style={{ fontFamily: MONO }}>
                4.8
              </span>
            </div>
            <span
              className="text-[11px] uppercase tracking-[0.16em] text-[#0a0f1c]/45"
              style={{ fontFamily: MONO }}
            >
              {statusLabel}
            </span>
            <span
              className="text-[11px] uppercase tracking-[0.16em] text-[#0a0f1c]/45"
              style={{ fontFamily: MONO }}
            >
              {product.fulfillment_type === "API" ? "Giao tự động sau thanh toán" : "Shop xử lý"}
            </span>
          </div>

          <section>
            <div
              className="mb-3 text-[9px] uppercase tracking-[0.3em] text-[#0a0f1c]/40"
              style={{ fontFamily: MONO }}
            >
              Mô tả
            </div>
            <p className="whitespace-pre-line text-base leading-7 text-[#0a0f1c]/78" style={{ fontFamily: SERIF }}>
              {product.description?.trim() || product.displayNote}
            </p>
          </section>

          <section>
            <div
              className="mb-4 text-[9px] uppercase tracking-[0.3em] text-[#0a0f1c]/40"
              style={{ fontFamily: MONO }}
            >
              Tính năng bao gồm
            </div>
            <div className="grid gap-3">
              {product.features.map((feature) => (
                <div className="flex items-center gap-3" key={feature}>
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#0a0f1c]/10 text-[#ff5c39]">
                    <Check size={12} />
                  </span>
                  <span className="text-[15px] leading-6 text-[#0a0f1c]/78" style={{ fontFamily: SERIF }}>
                    {feature}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <div className="h-px bg-[#0a0f1c]/12" />

          <section>
            <div
              className="mb-2 text-[9px] uppercase tracking-[0.3em] text-[#0a0f1c]/40"
              style={{ fontFamily: MONO }}
            >
              Giá
            </div>
            <div className="flex flex-wrap items-baseline gap-4">
              <div
                className="text-[52px] font-normal leading-none tracking-[-0.03em] text-[#0a0f1c]"
                style={{ fontFamily: SERIF }}
              >
                {formatCurrency(product.sell_price)}
              </div>
              {product.originalPrice > 0 ? (
                <div>
                  <div className="text-xs text-[#0a0f1c]/35 line-through" style={{ fontFamily: MONO }}>
                    {formatCurrency(product.originalPrice)}
                  </div>
                  {discount > 0 ? (
                    <div
                      className="mt-1 inline-flex rounded-full bg-[#ff5c39] px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] text-white"
                      style={{ fontFamily: MONO }}
                    >
                      -{discount}% OFF
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </section>

          <div className="flex flex-wrap gap-3">
            {[
              { icon: Zap, text: "Không mua kho trước" },
              { icon: Shield, text: product.warranty_policy ?? "Bảo hành theo chính sách shop" },
              { icon: Users, text: "Hỗ trợ qua Zalo" },
            ].map(({ icon: Icon, text }) => (
              <div
                className="flex items-center gap-2 rounded-full bg-[#0a0f1c]/8 px-3 py-2 text-xs font-semibold text-[#0a0f1c]/75"
                key={text}
              >
                <Icon size={13} />
                {text}
              </div>
            ))}
          </div>

          <div className="space-y-3 pb-2">
            <button
              className="flex w-full items-center justify-between rounded-2xl bg-[#0a0f1c] px-6 py-4 text-[15px] font-semibold text-[#f4ecdc] transition hover:-translate-y-0.5"
              onClick={() => setLiked((value) => !value)}
              type="button"
            >
              <span className="flex items-center gap-2">
                <Heart fill={liked ? SIG : "transparent"} size={16} />
                {liked ? "Đã lưu sản phẩm" : "Lưu lại sản phẩm"}
              </span>
              <ChevronRight size={18} />
            </button>

            {isOutOfStock ? (
              <button
                className="flex w-full cursor-not-allowed items-center justify-between rounded-2xl bg-[#0a0f1c]/15 px-6 py-4 text-[15px] font-semibold text-[#0a0f1c]/45"
                disabled
                type="button"
              >
                Hết hàng
                <ChevronRight size={18} />
              </button>
            ) : (
              <Link
                className="flex w-full items-center justify-between rounded-2xl bg-[#ff5c39] px-6 py-4 text-[15px] font-semibold text-white transition hover:-translate-y-0.5"
                href={productHref(product)}
                onClick={onClose}
              >
                <span>Mua ngay</span>
                <ArrowUpRight size={18} />
              </Link>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}

function Toast({ show }: { show: boolean }) {
  if (!show) {
    return null;
  }

  return (
    <div className="fixed bottom-6 right-6 z-50 flex animate-[storeToast_260ms_ease-out_both] items-center gap-3 rounded-full bg-[#0a0f1c] px-5 py-3.5 text-[#f4ecdc] shadow-[0_12px_40px_rgba(10,15,28,0.3)]">
      <div className="grid h-6 w-6 place-items-center rounded-full bg-[#ff5c39] text-[#0a0f1c]">
        <Check size={12} />
      </div>
      <div>
        <p className="text-[13px] font-bold">Đang mở trang mua</p>
        <p className="text-[10px] uppercase tracking-[0.1em] text-[#f4ecdc]/60" style={{ fontFamily: MONO }}>
          Kiểm tra kỹ mô tả trước khi thanh toán
        </p>
      </div>
    </div>
  );
}

export function MagazineStorefront({ products }: { products: Product[] }) {
  const { products: liveProducts } = useLiveProducts(products);
  const displayProducts = useStorefrontProducts(liveProducts);
  const [query, setQuery] = useState("");
  const [toast, setToast] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<DisplayProduct | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const minPrice = displayProducts.reduce((min, product) => {
    if (!product.sell_price) {
      return min;
    }

    return min === 0 ? product.sell_price : Math.min(min, product.sell_price);
  }, 0);

  function showToast() {
    setToast(true);
    if (timer.current) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(() => setToast(false), 2200);
  }

  return (
    <div
      className="min-h-screen overflow-x-hidden"
      style={{ background: PAPER, color: INK, fontFamily: SANS }}
    >
      <Rail />
      <TopNav count={displayProducts.length} />
      <main className="lg:pl-16">
        <Hero minPrice={minPrice} onSearch={setQuery} />
        <StatsStrip count={displayProducts.length} />
        <Featured onView={setSelectedProduct} products={displayProducts} />
        <Bento
          onToast={showToast}
          onView={setSelectedProduct}
          products={displayProducts}
          query={query}
        />
        <Manifesto />
        <CTA />
        <StoreFooter />
      </main>
      <ProductDetailDrawer
        onClose={() => setSelectedProduct(null)}
        product={selectedProduct}
      />
      <Toast show={toast} />
    </div>
  );
}
