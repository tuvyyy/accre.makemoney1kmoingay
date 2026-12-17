"use client";

import { ArrowRight } from "lucide-react";
import { useRef, type CSSProperties } from "react";
import { resolveProductArtwork } from "@/components/shop/ProductArtwork";
import { ProductPurchaseButton } from "@/components/shop/ProductPurchaseButton";
import styles from "@/components/shop/storefront/product-slip.module.css";
import { rememberEnvelopeOrigin } from "@/lib/envelope-origin";
import { stockLabel } from "@/lib/product-stats";
import { formatCurrency } from "@/lib/utils";
import type { Product } from "@/types";

export type VintageProductPresentation = Product & {
  brand: string;
  displayCategory: string;
  displayHue: string;
  displayNote: string;
  displayTag: string | null;
  originalPrice: number;
};

export type EnvelopeStatus = "available" | "contact" | "unavailable";

export function getEnvelopeStatus(product: Product): EnvelopeStatus {
  if (
    product.stock_status === "OUT_OF_STOCK" ||
    product.stock_status === "DISABLED"
  ) {
    return "unavailable";
  }
  if (product.stock_status === "CONTACT") return "contact";
  return "available";
}

// Small, stable tilt per product so the grid looks hand-laid rather than printed.
function tiltFor(id: string) {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) | 0;
  return ((Math.abs(hash) % 7) - 3) * 0.35;
}

/** Catalogue tile: a paper slip with the product's stamp, its name, price and "Mua ngay". */
export function ProductCatalogueCard({
  index = 0,
  onView,
  product,
  rank,
}: {
  index?: number;
  onView: (product: VintageProductPresentation) => void;
  product: VintageProductPresentation;
  /** 1-3 for the top sellers; shows a wax seal with the number. */
  rank?: number;
}) {
  const slipRef = useRef<HTMLElement>(null);
  const artwork = resolveProductArtwork(product);
  const status = getEnvelopeStatus(product);
  const unavailable = status === "unavailable";
  const stock = stockLabel(product);

  function open() {
    if (slipRef.current) rememberEnvelopeOrigin(slipRef.current);
    onView(product);
  }

  return (
    <article
      className={styles.slip}
      data-status={status}
      ref={slipRef}
      style={{ "--tilt": `${tiltFor(product.id)}deg`, "--i": Math.min(index, 11) } as CSSProperties}
    >
      <div className={styles.top}>
        <span aria-hidden="true" className={styles.stamp}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            alt=""
            className={artwork.kind === "photo" ? styles.stampPhoto : undefined}
            loading="lazy"
            src={artwork.src}
          />
        </span>
        {rank && !unavailable ? (
          <span aria-label={`Bán chạy hạng ${rank}`} className={styles.seal}>{rank}</span>
        ) : null}
      </div>

      <h3 className={styles.name} title={product.name}>{product.name}</h3>
      {stock?.low && !unavailable ? <p className={styles.low}>{stock.text}</p> : null}

      <div className={styles.bottom}>
        <strong className={styles.price}>{formatCurrency(product.sell_price)}</strong>
        {unavailable ? null : (
          <ProductPurchaseButton
            checkoutInputMode={product.checkout_input_mode}
            className={styles.actionButton}
            productSlug={product.slug}
            source="catalogue_card"
          >
            <span>Mua ngay</span>
            <ArrowRight aria-hidden="true" size={14} />
          </ProductPurchaseButton>
        )}
      </div>

      {unavailable ? (
        <span aria-hidden="true" className={styles.mark}>
          {product.stock_status === "DISABLED" ? "Tạm ngưng" : "Hết hàng"}
        </span>
      ) : null}

      <button
        aria-label={`Xem ${product.name}`}
        className={styles.open}
        onClick={open}
        type="button"
      />
    </article>
  );
}
