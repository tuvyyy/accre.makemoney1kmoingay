"use client";

import {
  ArrowRight,
  ArrowUp,
  MessageCircle,
  PackageSearch,
  Search,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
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
import { VintageHeader } from "@/components/vintage/VintageHeader";
import { VintageShell } from "@/components/vintage/VintageShell";
import { getShortDescription } from "@/lib/utils";
import { trackActivity } from "@/lib/tracking/client";
import type { PaymentSettings, Product } from "@/types";

const ProductDetailDrawer = dynamic(
  () => import("@/components/vintage/ProductDetailDrawer").then((module) => module.ProductDetailDrawer),
  { ssr: false },
);

const DEFAULT_CATEGORY = "Tất cả";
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
  customer: { email: string | null; name: string | null } | null;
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
  const [visibleState, setVisibleState] = useState({ key: resultKey, count: 30 });
  const visibleCount = visibleState.key === resultKey ? visibleState.count : 30;
  const visibleProducts = list.slice(0, visibleCount);
  const minPrice = displayProducts.reduce((minimum, product) => {
    if (product.sell_price <= 0) return minimum;
    return minimum === 0 ? product.sell_price : Math.min(minimum, product.sell_price);
  }, 0);
  const supportHref = support.support_zalo_url || support.support_zalo_qr_image;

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
          productCount={displayProducts.length}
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

        <section className="customerContainer vintage-hero" id="top">
          <div>
            <div className="vintage-kicker">Danh mục tài khoản số</div>
            <h1 className="vintage-hero__title">
              Tài nguyên số, <em>ghi chép rõ ràng.</em>
            </h1>
            <p className="vintage-hero__copy">
              ChatGPT, Gemini, CapCut, Google Drive và các dịch vụ số được sắp xếp
              như một danh mục hàng hóa cổ điển: rõ giá, rõ bảo hành và rõ phương thức giao.
            </p>
          </div>

          <aside className="vintage-hero__aside" aria-label="Tóm tắt danh mục">
            <div className="vintage-hero__count">
              <strong>{displayProducts.length}</strong>
              <span>mặt hàng đang bán</span>
            </div>
            <div className="vintage-hero__stat">
              <span>{categories.length - 1} danh mục</span>
              <span>từ {minPrice ? `${Math.round(minPrice / 1000)}k` : "-"}</span>
            </div>
          </aside>
        </section>

        <div aria-hidden="true" className="vintage-section-divider customerContainer" />

        <section className="vintage-catalogue" id="products">
          <div className="customerContainer">
            <div className="vintage-catalogue__intro-row">
              <div className="vintage-catalogue__identity">
                <div className="vintage-kicker">Antique product catalogue</div>
                <h2 className="vintage-catalogue__title">Chọn tài khoản phù hợp</h2>
              </div>

              <div aria-live="polite" className="vintage-catalogue__count">
                <strong>{list.length}</strong>
                <span>sản phẩm phù hợp</span>
              </div>
            </div>

            <div className="vintage-catalogue__control-panel">
              <div className="vintage-search">
                <Search aria-hidden="true" size={17} />
                <input
                  aria-label="Tìm sản phẩm"
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Tìm tên sản phẩm, dịch vụ..."
                  value={query}
                />
                {query ? (
                  <button aria-label="Xóa tìm kiếm" onClick={() => setQuery("")} type="button">
                    <X aria-hidden="true" size={15} />
                  </button>
                ) : null}
              </div>

              <select
                aria-label="Sắp xếp sản phẩm"
                className="vintage-sort"
                onChange={(event) => setSort(event.target.value)}
                value={sort}
              >
                <option value="default">Ưu tiên</option>
                <option value="newest">Mới nhất</option>
                <option value="price_asc">Giá tăng dần</option>
                <option value="price_desc">Giá giảm dần</option>
              </select>
            </div>

            <div className="vintage-catalogue__filter-row">
              <div className="vintage-catalogue__tabs" role="tablist" aria-label="Danh mục">
                {categories.map((item) => (
                  <button
                    aria-selected={category === item}
                    className={`vintage-catalogue__tab${
                      category === item ? " vintage-catalogue__tab--active" : ""
                    }`}
                    key={item}
                    onClick={() => setCategory(item)}
                    role="tab"
                    type="button"
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            {liveStatus === "loading" && list.length === 0 ? (
              <ProductGridSkeleton />
            ) : list.length > 0 ? (
              <>
                <div className="vintage-product-grid">
                  {visibleProducts.map((product, index) => (
                    <ProductCatalogueCard
                      attention={index === 0}
                      key={product.id}
                      onView={openProductDetail}
                      product={product}
                    />
                  ))}
                </div>

                {visibleProducts.length < list.length ? (
                  <div className="vintage-more">
                    <button
                      className="vintage-button"
                      onClick={() =>
                        setVisibleState({ key: resultKey, count: visibleCount + 30 })
                      }
                      type="button"
                    >
                      Xem thêm {Math.min(30, list.length - visibleProducts.length)} sản phẩm
                      <ArrowRight aria-hidden="true" size={15} />
                    </button>
                  </div>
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

        <section className="vintage-service-band">
          <div className="customerContainer vintage-service-grid">
            <div className="vintage-service" id="lookup">
              <div className="vintage-kicker">
                <PackageSearch aria-hidden="true" size={16} />
                Tra cứu đơn hàng
              </div>
              <h2 className="vintage-service__title">Đã thanh toán? Xem đơn tại đây.</h2>
              <form aria-busy={isLookingUp} className="vintage-service__form" onSubmit={lookupOrder}>
                <input
                  className="vintage-service__input vintage-mono"
                  onChange={(event) => setOrderCode(event.target.value)}
                  placeholder="Nhập mã đơn DH..."
                  value={orderCode}
                />
                <button className="vintage-button" disabled={isLookingUp} type="submit">
                  {isLookingUp ? <InlineLoader label="Đang tra cứu đơn hàng" /> : null}
                  {isLookingUp ? "Đang tra cứu..." : "Tra cứu"}
                  {!isLookingUp ? <ArrowRight aria-hidden="true" size={15} /> : null}
                </button>
              </form>
            </div>

            <div className="vintage-service" id="support">
              <div className="vintage-kicker">
                <MessageCircle aria-hidden="true" size={16} />
                Hỗ trợ Zalo
              </div>
              <h2 className="vintage-service__title">
                {support.support_zalo_name || "Admin hỗ trợ"}
              </h2>
              <p className="vintage-service__copy">
                Gửi kèm mã đơn và mô tả ngắn vấn đề để được kiểm tra nhanh. Không gửi
                mật khẩu tài khoản cá nhân qua tin nhắn.
              </p>
              {supportHref ? (
                <a
                  className="vintage-button"
                  href={supportHref}
                  rel="noreferrer"
                  target="_blank"
                >
                  Mở Zalo hỗ trợ <ArrowRight aria-hidden="true" size={15} />
                </a>
              ) : (
                <p className="vintage-service__copy">Thông tin liên hệ đang được cập nhật.</p>
              )}
            </div>
          </div>
        </section>

      <footer className="customerContainer vintage-footer">
        <span className="vintage-heading">acc re</span>
        <span>Sản phẩm, tra cứu đơn và hỗ trợ trong cùng một trang.</span>
      </footer>
    </VintageShell>
  );
}
