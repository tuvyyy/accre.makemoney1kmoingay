"use client";

import {
  ArrowRight,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  PackageSearch,
  Search,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { useLiveProducts } from "@/components/shop/useLiveProducts";
import { InlineLoader } from "@/components/loading/InlineLoader";
import { ProductGridSkeleton } from "@/components/loading/ProductSkeleton";
import { ProductCatalogueCard, type VintageProductPresentation } from "@/components/vintage/ProductCatalogueCard";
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

function toDisplayProduct(product: Product): VintageProductPresentation {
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
  initialProductSlug,
  products,
  support,
}: {
  banner?: ReactNode;
  customer: HeaderCustomer | null;
  initialProductSlug?: string;
  products: Product[];
  support: PaymentSettings;
}) {
  const { products: liveProducts, status: liveStatus } = useLiveProducts(products);
  const router = useRouter();
  const [isLookingUp, startLookup] = useTransition();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(DEFAULT_CATEGORY);
  const [orderCode, setOrderCode] = useState("");
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<VintageProductPresentation | null>(() => {
    const initialProduct = initialProductSlug
      ? products.find((product) => product.slug === initialProductSlug)
      : null;
    return initialProduct ? toDisplayProduct(initialProduct) : null;
  });
  const [sort, setSort] = useState("default");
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

    if (sort === "price_asc") return [...filtered].sort((a, b) => a.sell_price - b.sell_price);
    if (sort === "price_desc") return [...filtered].sort((a, b) => b.sell_price - a.sell_price);
    if (sort === "newest") {
      return [...filtered].sort((a, b) =>
        (b.created_at ?? "").localeCompare(a.created_at ?? ""),
      );
    }
    return [...filtered].sort((a, b) => Number(b.is_featured) - Number(a.is_featured));
  }, [category, displayProducts, query, sort]);

  const resultKey = `${category}|${query.trim().toLocaleLowerCase("vi")}|${sort}`;
  const [pageState, setPageState] = useState({ key: resultKey, page: 1 });
  const pageCount = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const currentPage = Math.min(pageState.key === resultKey ? pageState.page : 1, pageCount);
  const visibleProducts = list.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  function updateQuery(value: string) {
    setQuery(value);
    setPageState({ key: "", page: 1 });
  }
  function changePage(page: number) {
    setPageState({ key: resultKey, page });
    document.getElementById("customer-content-scroller")?.scrollTo({ top: 0, behavior: "instant" });
  }
  const supportHref = support.support_zalo_url || support.support_zalo_qr_image;
  const supportPhone = support.support_zalo_phone?.trim() || "";
  const contactHref = supportHref || (supportPhone.replace(/\D/g, "") ? `https://zalo.me/${supportPhone.replace(/\D/g, "")}` : null);

  useEffect(() => {
    const scroller = document.getElementById("customer-content-scroller");
    if (!(scroller instanceof HTMLElement)) return;

    let frame = 0;

    function updateScrollState() {
      setShowScrollTop(scroller!.scrollTop > 520);
      frame = 0;
    }

    function onScroll() {
      if (!frame) frame = window.requestAnimationFrame(updateScrollState);
    }

    updateScrollState();
    scroller.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      scroller.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  function lookupOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedCode = orderCode.trim();
    if (normalizedCode) {
      startLookup(() => router.push(`/order/${encodeURIComponent(normalizedCode)}`));
    }
  }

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
            key={selectedProduct?.id ?? "closed-product-detail"}
            onClose={closeProductDetail}
            product={selectedProduct}
          />
        </>
      }
    >
      {banner}

        <section className={catalogueStyles.catalogue} id="products" aria-labelledby="catalogue-title">
          <div className="customerContainer">
            <h1 className={catalogueStyles.srOnly} id="catalogue-title">Sản phẩm</h1>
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

              <select
                aria-label="Sắp xếp sản phẩm"
                className={catalogueStyles.sort}
                onChange={(event) => {
                  setSort(event.target.value);
                  setPageState({ key: "", page: 1 });
                }}
                value={sort}
              >
                <option value="default">Ưu tiên</option>
                <option value="newest">Mới nhất</option>
                <option value="price_asc">Giá tăng dần</option>
                <option value="price_desc">Giá giảm dần</option>
              </select>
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
              <div className="vintage-empty">
                <h3 className="vintage-section-title">
                  {liveStatus === "loading" ? "Đang mở sổ hàng..." : "Chưa có sản phẩm phù hợp"}
                </h3>
                {liveStatus === "error" ? (
                  <button
                    className="vintage-button"
                    onClick={() => window.location.reload()}
                    type="button"
                  >
                    Tải lại danh mục
                  </button>
                ) : null}
              </div>
            )}
          </div>
        </section>

        <section className={catalogueStyles.serviceBand} aria-label="Tra đơn và hỗ trợ">
          <div className={`customerContainer ${catalogueStyles.serviceGrid}`}>
            <div className={catalogueStyles.serviceCard} id="lookup">
              <div className={catalogueStyles.serviceHeading}>
                <span className={catalogueStyles.serviceIcon}><PackageSearch aria-hidden="true" size={22} /></span>
                <div><h2>Tra đơn hàng</h2><p>Nhập mã đơn để xem tiến độ và thanh toán.</p></div>
              </div>
              <form aria-busy={isLookingUp} className={catalogueStyles.lookupForm} onSubmit={lookupOrder}>
                <input
                  aria-label="Mã đơn hàng"
                  className={catalogueStyles.lookupInput}
                  onChange={(event) => setOrderCode(event.target.value)}
                  placeholder="Mã đơn DH…"
                  required
                  value={orderCode}
                />
                <button className={catalogueStyles.serviceButton} disabled={isLookingUp} type="submit">
                  {isLookingUp ? <InlineLoader label="Đang tra cứu đơn hàng" /> : null}
                  {isLookingUp ? "Đang tra cứu..." : "Tra cứu"}
                  {!isLookingUp ? <ArrowRight aria-hidden="true" size={15} /> : null}
                </button>
              </form>
            </div>

            <div className={catalogueStyles.serviceCard} id="support">
              <div className={catalogueStyles.serviceHeading}>
                <span className={catalogueStyles.serviceIcon}><MessageCircle aria-hidden="true" size={22} /></span>
                <div><h2>Hỗ trợ từ shop</h2><p>Kích hoạt, sử dụng và bảo hành tài khoản.</p></div>
              </div>
              <div className={catalogueStyles.contactRow}>
                <div className={catalogueStyles.contactIdentity}>
                  <strong>{support.support_zalo_name || "Admin hỗ trợ"}</strong>
                  <span>{supportPhone || "Nhắn shop kèm mã đơn của bạn"}</span>
                </div>
                {contactHref ? (
                  <a
                    className={catalogueStyles.serviceButton}
                    href={contactHref}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    Nhắn Zalo <ArrowRight aria-hidden="true" size={15} />
                  </a>
                ) : (
                  <span className={catalogueStyles.contactPending}>Đang cập nhật liên hệ</span>
                )}
              </div>
            </div>
          </div>
        </section>

      <footer className={`customerContainer ${catalogueStyles.footer}`}>
        <Link href="/" aria-label="Trang chủ acc re">acc re.</Link>
        <span>Tài khoản số · Hỗ trợ tận tâm</span>
      </footer>
    </VintageShell>
  );
}
