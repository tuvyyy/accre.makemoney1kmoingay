"use client";

/* eslint-disable @next/next/no-img-element */
import { FormattedProductDescription } from "@/components/shop/FormattedProductDescription";
import { resolveProductArtwork } from "@/components/shop/ProductArtwork";
import { WarrantyDetails } from "@/components/shop/WarrantyDetails";
import { policyLabel } from "@/lib/warranty";
import { formatCurrency } from "@/lib/utils";
import type { Product } from "@/types";
import styles from "@/components/shop/checkout.module.css";

export type OrderSheetProps = {
  name: string;
  /** Used only to pick the stamp artwork. */
  artwork: Pick<Product, "name" | "category" | "image_url">;
  handling: string;
  warranty?: string | null;
  terms?: Product["warranty_terms"];
  description?: string | null;
  total: number;
  wasPrice?: number | null;
  /** Extra line above the total, e.g. a voucher discount. */
  adjustment?: { label: string; value: string } | null;
  orderCode?: string | null;
};

/** The stamped envelope on the left of checkout and payment. */
export function OrderSheet({ name, artwork, handling, warranty, terms, description, total, wasPrice, adjustment, orderCode }: OrderSheetProps) {
  const art = resolveProductArtwork(artwork);
  const details = description?.trim();

  return (
    <aside className={styles.receipt}>
      <div className={styles.receiptContent}>
        <div className={styles.receiptHeader}>
          <div className={styles.postage} aria-hidden="true">
            <span className={styles.postageInner}>
              <img alt="" className={styles.postageArt} src={art.src} />
            </span>
          </div>
          <span className={styles.postmark} aria-hidden="true">
            <span>acc re</span>
            <b>✦</b>
            <span>{handling}</span>
          </span>
          <div className={styles.receiptHeading}>
            {orderCode ? <p className={styles.receiptCode}>Đơn {orderCode}</p> : null}
            <h2 className={styles.receiptTitle} title={name}>{name}</h2>
            {warranty ? <p className={styles.receiptMeta}>{policyLabel(warranty, terms?.usage)}</p> : null}
          </div>
        </div>

        <section aria-label="Chi tiết gói" className={styles.receiptDescription}>
          <p className={styles.noteTitle}>Chi tiết gói</p>
          <WarrantyDetails terms={terms} policy={warranty} />
          <div className={styles.noteBody}>
            <FormattedProductDescription fallback="Thông tin gói sẽ được shop xác nhận khi xử lý đơn." value={details ? structureProductNote(details) : null} />
          </div>
        </section>

        <div className={styles.perforation} aria-hidden="true" />

        {adjustment ? (
          <p className={styles.receiptAdjustment}><span>{adjustment.label}</span><b>{adjustment.value}</b></p>
        ) : null}
        <div className={styles.receiptTotal}>
          <span className={styles.totalLabel}>Thanh toán</span>
          <span className={styles.receiptPrices}>
            {wasPrice ? <s className={styles.receiptWas}>{formatCurrency(wasPrice)}</s> : null}
            <span className={styles.receiptPrice}>{formatCurrency(total)}</span>
          </span>
        </div>
      </div>
    </aside>
  );
}

export function OrderSummary({ product }: { product: Product }) {
  const originalPrice = product.compare_at_price && product.compare_at_price > product.sell_price
    ? product.compare_at_price
    : 0;
  return (
    <OrderSheet
      artwork={product}
      description={product.description}
      handling={product.stock_status === "CONTACT" ? "Admin xử lý" : product.fulfillment_type === "API" ? "Tự động" : "Shop xử lý"}
      name={product.name}
      total={product.sell_price}
      terms={product.warranty_terms}
      warranty={product.warranty_policy}
      wasPrice={originalPrice || null}
    />
  );
}

/**
 * Shop descriptions are often written inline as "✦ HEADING • item • item ✦ …".
 * Turn that into a heading plus a bullet list so it reads as a note.
 */
export function structureProductNote(text: string) {
  if (!text.includes("•")) return text;
  return text
    .split(/\s*✦\s*/)
    .map((section) => section.trim())
    .filter(Boolean)
    .map((section) => {
      const [head, ...items] = section.split(/\s*•\s*/).map((part) => part.trim()).filter(Boolean);
      if (!items.length) return head;
      const heading = head !== head.toLocaleUpperCase("vi") || head.length > 40 ? `- ${head}` : `**${head}**`;
      return [heading, ...items.map((item) => `- ${item}`)].join("\n");
    })
    .join("\n\n");
}
