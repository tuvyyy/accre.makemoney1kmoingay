"use client";

import { resolveProductArtwork } from "@/components/shop/ProductArtwork";
import styles from "@/components/shop/storefront/best-seller-rail.module.css";
import { getEnvelopeStatus, type VintageProductPresentation } from "@/components/vintage/ProductCatalogueCard";
import { formatCurrency } from "@/lib/utils";

/** Picks the best sellers that can still be bought, most sold first. */
export function pickBestSellers(products: VintageProductPresentation[], limit = 4) {
  return products
    .filter((product) => getEnvelopeStatus(product) !== "unavailable" && (product.sold_count ?? 0) > 0)
    .sort((a, b) => (b.sold_count ?? 0) - (a.sold_count ?? 0))
    .slice(0, limit);
}

/** Swipeable row of ticket stubs for the top sellers: rank, stamp, name and price only. */
export function BestSellerRail({
  onView,
  products,
}: {
  onView: (product: VintageProductPresentation) => void;
  products: VintageProductPresentation[];
}) {
  if (products.length < 2) return null;

  return (
    <section aria-labelledby="best-seller-rail-title" className={styles.rail}>
      <h2 className={styles.title} id="best-seller-rail-title">Bán chạy</h2>

      <ol className={styles.track}>
        {products.map((product, index) => (
          <li key={product.id}>
            <button
              aria-label={`Hạng ${index + 1}: ${product.name}, ${formatCurrency(product.sell_price)}`}
              className={styles.ticket}
              onClick={() => onView(product)}
              type="button"
            >
              <span aria-hidden="true" className={styles.stub}>{index + 1}</span>
              <span aria-hidden="true" className={styles.stamp}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img alt="" loading="lazy" src={resolveProductArtwork(product).src} />
              </span>
              <span className={styles.body}>
                <strong>{product.name}</strong>
                <span className={styles.price}>{formatCurrency(product.sell_price)}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
