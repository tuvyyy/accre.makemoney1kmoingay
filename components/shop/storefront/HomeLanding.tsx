"use client";

import { ArrowRight, PackageOpen, QrCode, ShoppingBag } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { toDisplayProduct } from "@/components/shop/MagazineProductsPage";
import { resolveProductArtwork } from "@/components/shop/ProductArtwork";
import { ServicePostcards } from "@/components/shop/storefront/ServicePostcards";
import { StoreFooter } from "@/components/shop/storefront/StoreFooter";
import {
  ChapterHeading,
  PromiseRibbon,
  StoryDots,
  StoryPage,
  useStoryScroller,
} from "@/components/shop/storefront/HomeDecor";
import { HomeHero } from "@/components/shop/storefront/HomeHero";
import styles from "@/components/shop/storefront/home-landing.module.css";
import { useLiveProducts } from "@/components/shop/useLiveProducts";
import {
  getEnvelopeStatus,
  ProductCatalogueCard,
  type VintageProductPresentation,
} from "@/components/vintage/ProductCatalogueCard";
import { VintageHeader, type HeaderCustomer } from "@/components/vintage/VintageHeader";
import { VintageShell } from "@/components/vintage/VintageShell";
import { trackActivity } from "@/lib/tracking/client";
import type { PaymentSettings, Product } from "@/types";

const ProductDetailDrawer = dynamic(
  () => import("@/components/vintage/ProductDetailDrawer").then((module) => module.ProductDetailDrawer),
  { ssr: false },
);

const FEATURED_LIMIT = 4;

const STEPS = [
  { icon: ShoppingBag, title: "Chọn gói", text: "Mở thư sản phẩm để xem mô tả, thời hạn và bảo hành." },
  { icon: QrCode, title: "Quét mã QR", text: "Thanh toán bằng app ngân hàng, đơn được ghi nhận tự động." },
  { icon: PackageOpen, title: "Nhận tài khoản", text: "Tài khoản được giao trong trang đơn hàng của bạn." },
] as const;

function categoryHref(category: string) {
  return `/products?category=${encodeURIComponent(category)}`;
}

/** Storefront home: hero, best sellers, categories, how-to, lookup/support. The full catalogue lives on /products. */
export function HomeLanding({
  banner,
  customer,
  initialProductSlug,
  products,
  refreshProducts = true,
  support,
}: {
  banner?: ReactNode;
  customer: HeaderCustomer | null;
  initialProductSlug?: string;
  products: Product[];
  refreshProducts?: boolean;
  support: PaymentSettings;
}) {
  const { products: liveProducts } = useLiveProducts(products, refreshProducts);
  const displayProducts = useMemo(() => liveProducts.map(toDisplayProduct), [liveProducts]);
  const footerRef = useRef<HTMLElement>(null);
  const [selectedProduct, setSelectedProduct] = useState<VintageProductPresentation | null>(() => {
    const initial = initialProductSlug ? products.find((product) => product.slug === initialProductSlug) : null;
    return initial ? toDisplayProduct(initial) : null;
  });

  const soldTotal = useMemo(
    () => liveProducts.reduce((sum, product) => sum + (product.sold_count ?? 0), 0),
    [liveProducts],
  );

  const featured = useMemo(
    () =>
      displayProducts
        .filter((product) => getEnvelopeStatus(product) !== "unavailable")
        .sort((a, b) => (b.sold_count ?? 0) - (a.sold_count ?? 0) || Number(b.is_featured) - Number(a.is_featured))
        .slice(0, FEATURED_LIMIT),
    [displayProducts],
  );

  const categories = useMemo(() => {
    const groups = new Map<string, VintageProductPresentation[]>();
    for (const product of displayProducts) {
      const list = groups.get(product.displayCategory) ?? [];
      list.push(product);
      groups.set(product.displayCategory, list);
    }
    return Array.from(groups, ([name, items]) => ({
      name,
      count: items.length,
      artworks: Array.from(new Set(items.map((item) => resolveProductArtwork(item).src))).slice(0, 3),
    })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "vi"));
  }, [displayProducts]);

  useStoryScroller();

  const storyPages = useMemo(
    () =>
      [
        { id: "home", label: "Lời chào", show: true },
        { id: "best-sellers", label: "Bán chạy", show: featured.length > 0 },
        { id: "categories", label: "Danh mục", show: categories.length > 1 },
        { id: "how-to-buy", label: "Cách mua", show: true },
        { id: "service", label: "Tra đơn & hỗ trợ", show: true },
      ].filter((page) => page.show),
    [categories.length, featured.length],
  );

  const openProductDetail = useCallback((product: VintageProductPresentation) => {
    trackActivity("PRODUCT_VIEW", { path: window.location.pathname, productSlug: product.slug, source: "home" });
    setSelectedProduct(product);
  }, []);

  const closeProductDetail = useCallback(() => {
    setSelectedProduct(null);
    const url = new URL(window.location.href);
    if (!url.searchParams.has("product")) return;
    url.searchParams.delete("product");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}`);
  }, []);

  return (
    <VintageShell
      header={<VintageHeader customer={customer} />}
      overlay={
        <>
          <StoryDots pages={storyPages} />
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
      <HomeHero nextId={storyPages[1]?.id ?? "service"} soldTotal={soldTotal} />

      {/* ---- 02 Best sellers ---- */}
      {featured.length > 0 ? (
        <StoryPage id="best-sellers" labelledBy="home-featured-title" number="02" variant="spotlight">
          <PromiseRibbon />
          <ChapterHeading
            action={<Link className={styles.seeAll} href="/products">Xem tất cả <ArrowRight aria-hidden="true" size={15} /></Link>}
            id="home-featured-title"
            kicker="Được chọn nhiều nhất"
            number="02"
            title="Bán chạy"
          />
          <div className={`vintage-product-grid ${styles.productGrid}`}>
            {featured.map((product, index) => (
              <ProductCatalogueCard
                attention={index === 0}
                key={product.id}
                onView={openProductDetail}
                product={product}
              />
            ))}
          </div>
        </StoryPage>
      ) : null}

      {/* ---- 03 Categories ---- */}
      {categories.length > 1 ? (
        <StoryPage id="categories" labelledBy="home-categories-title" number="03" variant="lotus">
          <ChapterHeading
            action={<Link className={styles.seeAll} href="/products">Mở cả tủ thư <ArrowRight aria-hidden="true" size={15} /></Link>}
            id="home-categories-title"
            kicker="Ngăn kéo thư"
            number="03"
            title="Danh mục"
          />
          <ul className={styles.categoryGrid}>
            {categories.map((category, index) => (
              <li key={category.name} style={{ "--i": index } as CSSProperties}>
                <Link className={styles.categoryTile} href={categoryHref(category.name)}>
                  <span aria-hidden="true" className={styles.categoryStamps}>
                    {category.artworks.map((src) => (
                      <span className={styles.miniStamp} key={src}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img alt="" loading="lazy" src={src} />
                      </span>
                    ))}
                  </span>
                  <span className={styles.categoryText}>
                    <strong>{category.name}</strong>
                    <small>{category.count} gói</small>
                  </span>
                  <ArrowRight aria-hidden="true" className={styles.categoryArrow} size={18} />
                </Link>
              </li>
            ))}
          </ul>
        </StoryPage>
      ) : null}

      {/* ---- 04 How to buy ---- */}
      <StoryPage id="how-to-buy" labelledBy="home-steps-title" number="04" variant="route">
        <ChapterHeading
          action={<Link className={styles.seeAll} href="/huong-dan#mua-hang">Hướng dẫn chi tiết <ArrowRight aria-hidden="true" size={15} /></Link>}
          id="home-steps-title"
          kicker="Ba bước là xong"
          number="04"
          title="Cách mua"
        />
        <ol className={styles.steps}>
          {STEPS.map(({ icon: Icon, text, title }, index) => (
            <li key={title}>
              <span className={styles.stepNumber}>0{index + 1}</span>
              <span className={styles.stepIcon}><Icon aria-hidden="true" size={22} /></span>
              <strong>{title}</strong>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </StoryPage>

      {/* ---- 05 Lookup & support ---- */}
      <StoryPage id="service" labelledBy="home-service-title" number="05" variant="postal">
        <ChapterHeading id="home-service-title" kicker="Luôn ở đây khi bạn cần" number="05" title="Tra đơn & hỗ trợ" />
        <ServicePostcards support={support} />
      </StoryPage>
      <StoreFooter ref={footerRef} support={support} />
    </VintageShell>
  );
}
