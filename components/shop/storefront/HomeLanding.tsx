"use client";

import { ArrowRight, MessageCircle, PackageOpen, QrCode, ShoppingBag } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { toDisplayProduct } from "@/components/shop/catalogue-product";
import { resolveProductArtwork } from "@/components/shop/ProductArtwork";
import { DeskBackdrop, type DeskControls, type DeskStatus } from "@/components/shop/storefront/desk/DeskBackdrop";
import { nextSceneProducts } from "@/components/shop/storefront/desk/scene-snapshot";
import type { StationKind } from "@/components/shop/storefront/desk/desk-scene";
import styles from "@/components/shop/storefront/desk/home-desk.module.css";
import { StoreFooter } from "@/components/shop/storefront/StoreFooter";
import { useLiveProducts } from "@/components/shop/useLiveProducts";
import { getEnvelopeStatus, type VintageProductPresentation } from "@/components/vintage/ProductCatalogueCard";
import { VintageHeader, type HeaderCustomer } from "@/components/vintage/VintageHeader";
import { VintageShell } from "@/components/vintage/VintageShell";
import { trackActivity } from "@/lib/tracking/client";
import { formatCurrency } from "@/lib/utils";
import type { PaymentSettings, Product } from "@/types";

const ProductDetailDrawer = dynamic(
  () => import("@/components/vintage/ProductDetailDrawer").then((module) => module.ProductDetailDrawer),
  { ssr: false },
);

const FEATURED_LIMIT = 4;

const STEPS = [
  { icon: ShoppingBag, title: "Chọn gói" },
  { icon: QrCode, title: "Quét mã QR" },
  { icon: PackageOpen, title: "Nhận tài khoản" },
] as const;

function categoryHref(category: string) {
  return `/products?category=${encodeURIComponent(category)}`;
}

/** 1.793 -> "1.700+", 342 -> "342". */
function formatSoldTotal(total: number) {
  if (total < 1000) return new Intl.NumberFormat("vi-VN").format(total);
  return `${new Intl.NumberFormat("vi-VN").format(Math.floor(total / 100) * 100)}+`;
}

function SectionHead({ action, id, title }: { action?: ReactNode; id: string; title: string }) {
  return (
    <header className={styles.head}>
      <h2 className={styles.heading} id={id}>{title}</h2>
      {action}
    </header>
  );
}

function Stamp({ src }: { src: string }) {
  return (
    <span aria-hidden="true" className={styles.stamp}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt="" loading="lazy" src={src} />
    </span>
  );
}

/** Order lookup and the Zalo link, as one paper slip. */
function LookupSlip({ support }: { support: PaymentSettings }) {
  const router = useRouter();
  const [isLookingUp, startLookup] = useTransition();
  const [orderCode, setOrderCode] = useState("");
  const phoneDigits = (support.support_zalo_phone ?? "").replace(/\D/g, "");
  const contactHref = support.support_zalo_url || support.support_zalo_qr_image || (phoneDigits ? `https://zalo.me/${phoneDigits}` : null);

  function lookupOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = orderCode.trim();
    if (code) startLookup(() => router.push(`/order/${encodeURIComponent(code)}`));
  }

  return (
    <div className={styles.service}>
      <form aria-busy={isLookingUp} className={styles.lookup} id="lookup" onSubmit={lookupOrder}>
        <input
          aria-label="Mã đơn hàng"
          autoComplete="off"
          onChange={(event) => setOrderCode(event.target.value)}
          placeholder="Nhập mã đơn"
          required
          value={orderCode}
        />
        <button disabled={isLookingUp} type="submit">
          {isLookingUp ? "Đang tra…" : "Tra cứu"} <ArrowRight aria-hidden="true" size={15} />
        </button>
      </form>
      {contactHref ? (
        <a className={styles.zalo} href={contactHref} id="support" rel="noopener noreferrer" target="_blank">
          <MessageCircle aria-hidden="true" size={17} /> Nhắn Zalo hỗ trợ
        </a>
      ) : null}
    </div>
  );
}

/**
 * Storefront home as a night desk: a 3D scene sits behind the page and the camera moves from the
 * propped-up letter (hero) to the best sellers, the drawer cabinet, the stamp and the ledger as the
 * page scrolls. All content stays in HTML; the full catalogue lives on /products.
 */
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
  const deskRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<DeskControls | null>(null);
  const [deskStatus, setDeskStatus] = useState<DeskStatus>("loading");
  const [activeCard, setActiveCard] = useState(0);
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
        // Best-sellers first; is_featured can be missing, and Number(undefined) is NaN.
        .sort((a, b) => Number(Boolean(b.is_featured)) - Number(Boolean(a.is_featured)) || (b.sold_count ?? 0) - (a.sold_count ?? 0))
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

  const kinds = useMemo<StationKind[]>(
    () =>
      [
        "hero" as const,
        featured.length > 0 ? ("best" as const) : null,
        categories.length > 1 ? ("categories" as const) : null,
        "steps" as const,
        "service" as const,
      ].filter((kind): kind is StationKind => kind !== null),
    [categories.length, featured.length],
  );
  // The 3D scene keeps the letters and drawers it was built with (see nextSceneProducts);
  // the HTML around it always shows live data.
  const [sceneProducts, setSceneProducts] = useState(featured);
  const liveById = useMemo(() => new Map(displayProducts.map((product) => [product.id, product])), [displayProducts]);
  const nextScene = nextSceneProducts(sceneProducts, featured, new Set(liveById.keys()));
  if (nextScene !== sceneProducts) setSceneProducts(nextScene);
  const topCategories = categories.slice(0, 3).map(({ name }) => name).join("|");
  const [sceneCategories, setSceneCategories] = useState(() => ({
    names: topCategories,
    list: categories.slice(0, 3).map(({ count, name }) => ({ count, name })),
  }));
  if (sceneCategories.names !== topCategories) {
    setSceneCategories({ names: topCategories, list: categories.slice(0, 3).map(({ count, name }) => ({ count, name })) });
  }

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

  // Fade each station's panel in the first time it scrolls into view.
  useEffect(() => {
    const desk = deskRef.current;
    const scroller = document.getElementById("customer-content-scroller");
    if (!desk) return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          (entry.target as HTMLElement).dataset.in = "true";
          observer.unobserve(entry.target);
        });
      },
      { root: scroller, rootMargin: "0px 0px -20% 0px" },
    );
    desk.querySelectorAll("[data-desk-station]").forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [kinds]);

  const sceneCard = sceneProducts[activeCard] ?? sceneProducts[0];
  const current = sceneCard ? liveById.get(sceneCard.id) ?? sceneCard : undefined;
  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <VintageShell
      header={<VintageHeader customer={customer} />}
      overlay={
        selectedProduct ? (
          <ProductDetailDrawer
            catalogue={displayProducts}
            onClose={closeProductDetail}
            onSelect={openProductDetail}
            product={selectedProduct}
          />
        ) : null
      }
    >
      {banner}
      <div className={styles.desk} data-state={deskStatus} ref={deskRef}>
        <DeskBackdrop
          categories={sceneCategories.list}
          controlsRef={controlsRef}
          deskRef={deskRef}
          kinds={kinds}
          onCardChange={setActiveCard}
          onStatus={setDeskStatus}
          products={sceneProducts}
        />

        <div className={styles.stations}>
          {/* ---- Hero: the letter on the desk ---- */}
          <section aria-labelledby="home-hero-title" className={`${styles.station} ${styles.hero}`} data-desk-station="hero" id="home">
            <div className={styles.copy}>
              <h1 className={styles.title} id="home-hero-title">
                <span>Chào bạn ghé tiệm,</span>
                <em>mở thư, nhận tài khoản.</em>
              </h1>
              <p className={styles.lede}>Tài khoản số chính chủ, giao ngay sau khi thanh toán.</p>
              <div className={styles.actions}>
                <Link className={styles.primary} href="/products">
                  Xem sản phẩm <ArrowRight aria-hidden="true" size={16} />
                </Link>
                <button className={styles.ghost} onClick={() => scrollTo("lookup")} type="button">Tra đơn hàng</button>
              </div>
              <ul className={styles.promises}>
                {soldTotal > 0 ? <li><strong>{formatSoldTotal(soldTotal)}</strong> lượt bán</li> : null}
                <li>Giao tự động</li>
                <li>Bảo hành theo gói</li>
              </ul>
            </div>

            <div
              className={`${styles.window} ${current ? styles.windowClickable : ""}`}
              data-desk-window
              onClick={(event) => {
                if (current && event.target === event.currentTarget) openProductDetail(current);
              }}
              onPointerEnter={() => controlsRef.current?.heroHover(true)}
              onPointerLeave={() => controlsRef.current?.heroHover(false)}
            >
              {current ? (
                <div className={styles.letterBar}>
                  <div aria-live="polite" className={styles.caption}>
                    <span className={styles.captionText}>
                      <small>{current.displayCategory}</small>
                      <strong>{current.name}</strong>
                      <em>{formatCurrency(current.sell_price)}</em>
                    </span>
                    <button className={styles.view} onClick={() => openProductDetail(current)} type="button">
                      Xem gói <ArrowRight aria-hidden="true" size={15} />
                    </button>
                  </div>
                  {sceneProducts.length > 1 ? (
                    <div className={styles.dots}>
                      {sceneProducts.map((product, index) => (
                        <button
                          aria-current={index === activeCard ? "true" : undefined}
                          aria-label={`Xem thư ${product.name}`}
                          className={styles.dot}
                          key={product.id}
                          onClick={() => controlsRef.current?.showCard(index)}
                          type="button"
                        />
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </section>

          {/* ---- Best sellers: letters dealt on the desk ---- */}
          {featured.length > 0 ? (
            <section aria-labelledby="home-featured-title" className={styles.station} data-desk-station="best" data-side="right" id="best-sellers">
              <div className={styles.window} data-desk-window />
              <div className={styles.panel}>
                <SectionHead
                  action={<Link className={styles.seeAll} href="/products">Xem tất cả <ArrowRight aria-hidden="true" size={15} /></Link>}
                  id="home-featured-title"
                  title="Bán chạy"
                />
                <ul className={styles.slips}>
                  {featured.map((product) => (
                    <li key={product.id}>
                      <button className={styles.slip} onClick={() => openProductDetail(product)} type="button">
                        <Stamp src={resolveProductArtwork(product).src} />
                        <span className={styles.slipName}>{product.name}</span>
                        <span className={styles.slipPrice}>{formatCurrency(product.sell_price)}</span>
                        <ArrowRight aria-hidden="true" className={styles.slipArrow} size={17} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          ) : null}

          {/* ---- Categories: the drawer cabinet ---- */}
          {categories.length > 1 ? (
            <section aria-labelledby="home-categories-title" className={styles.station} data-desk-station="categories" id="categories">
              <div className={styles.panel}>
                <SectionHead
                  action={<Link className={styles.seeAll} href="/products">Xem tất cả <ArrowRight aria-hidden="true" size={15} /></Link>}
                  id="home-categories-title"
                  title="Danh mục"
                />
                <ul className={styles.slips}>
                  {categories.map((category) => (
                    <li key={category.name}>
                      <Link className={styles.slip} href={categoryHref(category.name)}>
                        <span className={styles.stampStack}>
                          {category.artworks.map((src) => <Stamp key={src} src={src} />)}
                        </span>
                        <span className={styles.slipName}>{category.name}</span>
                        <ArrowRight aria-hidden="true" className={styles.slipArrow} size={17} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <div className={styles.window} data-desk-window />
            </section>
          ) : null}

          {/* ---- How to buy: the stamp ---- */}
          <section aria-labelledby="home-steps-title" className={styles.station} data-desk-station="steps" data-side="right" id="how-to-buy">
            <div className={styles.window} data-desk-window />
            <div className={styles.panel}>
              <SectionHead
                action={<Link className={styles.seeAll} href="/huong-dan#mua-hang">Chi tiết <ArrowRight aria-hidden="true" size={15} /></Link>}
                id="home-steps-title"
                title="Cách mua"
              />
              <ol className={styles.slips}>
                {STEPS.map(({ icon: Icon, title }, index) => (
                  <li className={styles.slip} key={title}>
                    <span aria-hidden="true" className={styles.stepNumber}>{index + 1}</span>
                    <span className={styles.slipName}>{title}</span>
                    <Icon aria-hidden="true" className={styles.stepIcon} size={19} />
                  </li>
                ))}
              </ol>
            </div>
          </section>

          {/* ---- Lookup & support: the ledger ---- */}
          <section aria-labelledby="home-service-title" className={`${styles.station} ${styles.serviceStation}`} data-desk-station="service" id="service">
            <div className={styles.panel}>
              <SectionHead id="home-service-title" title="Tra đơn & hỗ trợ" />
              <LookupSlip support={support} />
            </div>
            <div className={styles.window} data-desk-window />
          </section>
        </div>
      </div>
      <StoreFooter ref={footerRef} support={support} />
    </VintageShell>
  );
}
