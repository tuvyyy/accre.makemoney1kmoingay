"use client";

import {
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { useLiveProducts } from "@/components/shop/useLiveProducts";
import { SortDropdown } from "@/components/shop/SortDropdown";
import { StoreFooter } from "@/components/shop/storefront/StoreFooter";
import { BestSellerRail, pickBestSellers } from "@/components/shop/storefront/BestSellerRail";
import { CatalogueHeading } from "@/components/shop/storefront/CatalogueHeading";
import { EmptyEnvelope } from "@/components/shop/storefront/EmptyEnvelope";
import { ProductGridSkeleton } from "@/components/loading/ProductSkeleton";
import { getEnvelopeStatus, ProductCatalogueCard, type VintageProductPresentation } from "@/components/vintage/ProductCatalogueCard";
import { VintageHeader, type HeaderCustomer } from "@/components/vintage/VintageHeader";
import { VintageShell } from "@/components/vintage/VintageShell";
import { getShortDescription } from "@/lib/utils";
import { trackActivity } from "@/lib/tracking/client";
import type { PaymentSettings, Product } from "@/types";
import catalogueStyles from "./catalogue.module.css";

const ProductDetailDrawer = dynamic(
  () => import("@/components/vintage/ProductDetailDrawer").then((module) => module.ProductDetailDrawer),
  { ssr: false },
);

const DEFAULT_CATEGORY = "Tất cả";
const PAGE_SIZE = 12;
const SORT_OPTIONS = [
  { value: "best_selling", label: "Bán chạy" },
  { value: "price_asc", label: "Giá thấp" },
  { value: "price_desc", label: "Giá cao" },
] as const;
type ProductSort = (typeof SORT_OPTIONS)[number]["value"];
const FALLBACK_CATEGORIES = [
  DEFAULT_CATEGORY,
  "AI",
  "Streaming",
  "Design",
  "Mail",
  "Cloud",
  "API",
];

function inferCategory(product: Product) {
  const text = `${product.name} ${product.category ?? ""}`.toLowerCase();
  const explicitCategory = product.category?.trim();
  const normalizedCategory = explicitCategory
    ?.normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const categoryIsWarehouse = Boolean(
    normalizedCategory &&
      (/^kho\b/.test(normalizedCategory) ||
        /(sumistore|hatde|canboso|blackhatworld|own_store)/.test(normalizedCategory)),
  );

  if (explicitCategory && !categoryIsWarehouse) return explicitCategory;
  if (text.includes("gpt") || text.includes("gemini") || text.includes("ai")) return "AI";
  if (text.includes("netflix") || text.includes("youtube")) return "Streaming";
  if (text.includes("capcut") || text.includes("canva") || text.includes("adobe")) return "Design";
  if (text.includes("mail") || text.includes("gmail") || text.includes("outlook")) return "Mail";
  if (text.includes("drive") || text.includes("cloud")) return "Cloud";
  return product.fulfillment_type === "API" ? "API" : "Digital";
}

function getProviderKey(product: Product) {
  return `${product.provider?.code ?? ""} ${product.provider?.name ?? ""} ${
    product.provider_product?.provider?.code ?? ""
  } ${product.provider_product?.provider?.name ?? ""}`.toLowerCase();
}

function getProductHue(product: Product) {
  const providerKey = getProviderKey(product);
  if (providerKey.includes("hatde")) return "#874b35";
  if (providerKey.includes("sumistore") || providerKey.includes("sumi")) return "#b99b6d";
  if (providerKey.includes("canboso")) return "#576450";
  if (providerKey.includes("blackhatworld") || providerKey.includes("bhw")) return "#4b4038";
  if (providerKey.includes("own") || providerKey.includes("của tôi")) return "#8c4037";
  return "#6d5c4b";
}

export function toDisplayProduct(product: Product): VintageProductPresentation {
  const displayCategory = inferCategory(product);
  const providerName = product.provider?.name ?? product.provider_product?.provider?.name;
  const originalPrice =
    product.compare_at_price && product.compare_at_price > product.sell_price
      ? product.compare_at_price
      : 0;

  return {
    ...product,
    brand:
      providerName ??
      product.external_product_id?.split("_").at(0)?.toUpperCase() ??
      displayCategory,
    displayCategory,
    displayHue: getProductHue(product),
    displayNote: getShortDescription(product),
    displayTag:
      product.stock_status === "OUT_OF_STOCK"
        ? "Hết hàng"
        : product.stock_status === "DISABLED"
          ? "Tạm ngưng"
          : product.stock_status === "CONTACT"
            ? "Giao sau"
            : product.fulfillment_type === "API"
              ? "Tự động"
              : null,
    originalPrice,
  };
}

export function MagazineProductsPage({
  banner,
  customer,
  initialCategory,
  initialProductSlug,
  products,
  refreshProducts = true,
  support,
}: {
  banner?: ReactNode;
  customer: HeaderCustomer | null;
  initialCategory?: string;
  initialProductSlug?: string;
  products: Product[];
  refreshProducts?: boolean;
  support: PaymentSettings;
}) {
  const { products: liveProducts, status: liveStatus } = useLiveProducts(products, refreshProducts);
  const [query, setQuery] = useState("");
  // Category links from the home page arrive as /products?category=...; unknown names fall back to all.
  const [category, setCategory] = useState(() =>
    initialCategory && products.some((product) => toDisplayProduct(product).displayCategory === initialCategory)
      ? initialCategory
      : DEFAULT_CATEGORY,
  );
  const [showScrollTop, setShowScrollTop] = useState(false);
  const footerRef = useRef<HTMLElement>(null);
  const [selectedProduct, setSelectedProduct] = useState<VintageProductPresentation | null>(() => {
    const initialProduct = initialProductSlug
      ? products.find((product) => product.slug === initialProductSlug)
      : null;
    return initialProduct ? toDisplayProduct(initialProduct) : null;
  });
  const [sort, setSort] = useState<ProductSort>("best_selling");
  const closeProductDetail = useCallback(() => {
    setSelectedProduct(null);
    const url = new URL(window.location.href);
    if (!url.searchParams.has("product")) return;
    url.searchParams.delete("product");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash || "#products"}`);
  }, []);
  const openProductDetail = useCallback((product: VintageProductPresentation) => {
    trackActivity("PRODUCT_VIEW", {
      path: window.location.pathname,
      productSlug: product.slug,
      source: "catalogue",
    });
    setSelectedProduct(product);
  }, []);

  const displayProducts = useMemo(() => liveProducts.map(toDisplayProduct), [liveProducts]);
  const categories = useMemo(() => {
    const available = new Set(displayProducts.map((item) => item.displayCategory));
    const ordered = FALLBACK_CATEGORIES.filter(
      (item) => item === DEFAULT_CATEGORY || available.has(item),
    );
    const extras = Array.from(available)
      .filter((item) => !ordered.includes(item))
      .sort((a, b) => a.localeCompare(b, "vi"));
    return [...ordered, ...extras];
  }, [displayProducts]);

  const list = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("vi");
    const filtered = displayProducts.filter((product) => {
      const matchesCategory =
        category === DEFAULT_CATEGORY || product.displayCategory === category;
      const matchesQuery =
        !normalizedQuery ||
        product.name.toLocaleLowerCase("vi").includes(normalizedQuery) ||
        product.brand.toLocaleLowerCase("vi").includes(normalizedQuery) ||
        product.displayNote.toLocaleLowerCase("vi").includes(normalizedQuery);
      return matchesCategory && matchesQuery;
    });

    return filtered.sort((a, b) => {
      const availabilityOrder = Number(getEnvelopeStatus(a) === "unavailable") -
        Number(getEnvelopeStatus(b) === "unavailable");
      if (availabilityOrder !== 0) return availabilityOrder;
      if (sort === "price_asc") return a.sell_price - b.sell_price;
      if (sort === "price_desc") return b.sell_price - a.sell_price;
      return (b.sold_count ?? 0) - (a.sold_count ?? 0) || Number(b.is_featured) - Number(a.is_featured);
    });
  }, [category, displayProducts, query, sort]);

  const resultKey = `${category}|${query.trim().toLocaleLowerCase("vi")}|${sort}`;
  const [pageState, setPageState] = useState({ key: resultKey, page: 1 });
  const pageCount = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const currentPage = Math.min(pageState.key === resultKey ? pageState.page : 1, pageCount);
  const visibleProducts = list.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const bestSellers = useMemo(() => pickBestSellers(displayProducts), [displayProducts]);
  const isBrowsingAll = category === DEFAULT_CATEGORY && !query.trim() && currentPage === 1;
  function clearFilters() {
    setQuery("");
    setCategory(DEFAULT_CATEGORY);
    setPageState({ key: "", page: 1 });
  }
  function updateQuery(value: string) {
    setQuery(value);
    setPageState({ key: "", page: 1 });
  }
  function changePage(page: number) {
    setPageState({ key: resultKey, page });
    document.getElementById("customer-content-scroller")?.scrollTo({ top: 0, behavior: "instant" });
  }

  useEffect(() => {
    const scroller = document.getElementById("customer-content-scroller");
    const footer = footerRef.current;
    if (!scroller || !footer) return;

    let frame = 0;
    let footerIsNear = true;

    const updateScrollState = () => {
      setShowScrollTop(scroller.scrollTop > 520 && !footerIsNear);
      frame = 0;
    };

    function onScroll() {
      if (!frame) frame = window.requestAnimationFrame(updateScrollState);
    }

    const footerObserver = new IntersectionObserver(([entry]) => {
      footerIsNear = entry.isIntersecting;
      onScroll();
    }, { root: scroller, rootMargin: "0px 0px 12px 0px" });

    footerObserver.observe(footer);
    scroller.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      footerObserver.disconnect();
      scroller.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <VintageShell
      header={
        <VintageHeader
          customer={customer}
        />
      }
      overlay={
        <>
          <button
            aria-label="Cuộn lên đầu trang"
            className={`vintage-scroll-top${showScrollTop ? "" : " vintage-scroll-top--hidden"}`}
            onClick={() =>
              document
                .getElementById("customer-content-scroller")
                ?.scrollTo({ top: 0, behavior: "smooth" })
            }
            title="Lên đầu trang"
            type="button"
          >
            <ArrowUp aria-hidden="true" size={18} />
          </button>

          <ProductDetailDrawer
            catalogue={displayProducts}
            key={selectedProduct ? "open-product-detail" : "closed-product-detail"}
            onClose={closeProductDetail}
            onSelect={openProductDetail}
            product={selectedProduct}
          />
        </>
      }
    >
      {banner}
      <CatalogueHeading count={displayProducts.length} />

        <section className={catalogueStyles.catalogue} id="products" aria-label="Danh sách sản phẩm">
          <div className="customerContainer">
            <div className={catalogueStyles.topbar} id="top">
              <div className={catalogueStyles.search}>
                <Search aria-hidden="true" size={17} />
                <input
                  aria-label="Tìm sản phẩm"
                  onChange={(event) => updateQuery(event.target.value)}
                  placeholder="Tìm sản phẩm…"
                  value={query}
                />
                {query ? (
                  <button aria-label="Xóa tìm kiếm" onClick={() => updateQuery("")} type="button">
                    <X aria-hidden="true" size={15} />
                  </button>
                ) : null}
              </div>

              <SortDropdown
                onChange={(next) => {
                  setSort(next);
                  setPageState({ key: "", page: 1 });
                }}
                options={SORT_OPTIONS}
                value={sort}
              />
            </div>

            <div className={catalogueStyles.filters}>
              <span className={catalogueStyles.filterLabel}>Danh mục</span>
              <div className={catalogueStyles.tabs} role="tablist" aria-label="Danh mục">
                {categories.map((item) => (
                  <button
                    aria-selected={category === item}
                    className={`${catalogueStyles.tab}${
                      category === item ? ` ${catalogueStyles.activeTab}` : ""
                    }`}
                    key={item}
                    onClick={() => {
                      setCategory(item);
                      setPageState({ key: "", page: 1 });
                    }}
                    role="tab"
                    type="button"
                  >
                    {item} ({item === DEFAULT_CATEGORY ? displayProducts.length : displayProducts.filter((product) => product.displayCategory === item).length})
                  </button>
                ))}
              </div>
            </div>

            {isBrowsingAll && list.length > 0 ? (
              <BestSellerRail onView={openProductDetail} products={bestSellers} />
            ) : null}

            {liveStatus === "loading" && list.length === 0 ? (
              <ProductGridSkeleton />
            ) : list.length > 0 ? (
              <>
                <div className={`vintage-product-grid ${catalogueStyles.grid}`}>
                  {visibleProducts.map((product, index) => (
                    <ProductCatalogueCard
                      attention={index === 0}
                      key={product.id}
                      onView={openProductDetail}
                      product={product}
                    />
                  ))}
                </div>

                {pageCount > 1 ? (
                  <nav className={catalogueStyles.pagination} aria-label="Phân trang sản phẩm">
                    <button aria-label="Trang trước" disabled={currentPage === 1} onClick={() => changePage(currentPage - 1)} type="button"><ChevronLeft size={18} aria-hidden="true" /></button>
                    <label>
                      <span>Trang</span>
                      <select aria-label="Chọn trang sản phẩm" value={currentPage} onChange={(event) => changePage(Number(event.target.value))}>
                        {Array.from({ length: pageCount }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}
                      </select>
                      <span aria-live="polite">/ {pageCount}</span>
                    </label>
                    <button aria-label="Trang sau" disabled={currentPage === pageCount} onClick={() => changePage(currentPage + 1)} type="button"><ChevronRight size={18} aria-hidden="true" /></button>
                  </nav>
                ) : null}
              </>
            ) : (
              <EmptyEnvelope
                action={
                  liveStatus === "error" ? (
                    <button onClick={() => window.location.reload()} type="button">Tải lại danh mục</button>
                  ) : query.trim() || category !== DEFAULT_CATEGORY ? (
                    <button onClick={clearFilters} type="button"><X aria-hidden="true" size={15} /> Xoá bộ lọc</button>
                  ) : null
                }
                note={
                  liveStatus === "error" ? (
                    "Chưa tải được danh mục, bạn thử tải lại nhé."
                  ) : query.trim() ? (
                    <>Không thấy gói nào có chữ <strong>“{query.trim()}”</strong>{category !== DEFAULT_CATEGORY ? <> trong mục <strong>{category}</strong></> : null}. Thử từ khoá ngắn hơn hoặc xoá bộ lọc.</>
                  ) : category !== DEFAULT_CATEGORY ? (
                    <>Mục <strong>{category}</strong> đang trống. Xem các mục khác nhé.</>
                  ) : (
                    "Shop đang sắp xếp lại hàng, bạn quay lại sau ít phút nhé."
                  )
                }
                title={liveStatus === "loading" ? "Đang mở sổ hàng…" : "Không có thư nào khớp…"}
              />
            )}
          </div>
        </section>


      <StoreFooter ref={footerRef} support={support} />
    </VintageShell>
  );
}
