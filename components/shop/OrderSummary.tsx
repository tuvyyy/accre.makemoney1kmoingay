"use client";

/* eslint-disable @next/next/no-img-element */
import { Check, Shield, Zap } from "lucide-react";
import { resolveProductArtwork } from "@/components/shop/ProductArtwork";
import { formatCurrency, getShortDescription, getStockStatusLabel } from "@/lib/utils";
import type { Product } from "@/types";
import styles from "@/components/shop/checkout.module.css";

export function OrderSummary({ product }: { product: Product }) {
  const originalPrice = product.compare_at_price && product.compare_at_price > product.sell_price
    ? product.compare_at_price
    : 0;
  const discount =
    originalPrice > product.sell_price
      ? Math.round(((originalPrice - product.sell_price) / originalPrice) * 100)
      : 0;
  const artwork = resolveProductArtwork(product);
  const handling = product.stock_status === "CONTACT"
    ? "Admin xử lý"
    : product.fulfillment_type === "API" ? "Tự động" : "Shop xử lý";

  const ledger: Array<{ label: string; value: string; muted?: boolean; saving?: boolean }> = [
    { label: originalPrice ? "Giá gốc" : "Giá sản phẩm", value: formatCurrency(originalPrice || product.sell_price), muted: Boolean(originalPrice) },
    ...(discount ? [{ label: `Giảm ${discount}%`, value: `-${formatCurrency(originalPrice - product.sell_price)}`, saving: true }] : []),
    { label: "Phí xử lý", value: "Miễn phí" },
  ];

  return (
    <aside className={styles.receipt}>
      <div className={styles.receiptContent}>
        <div className={styles.receiptHeader}>
          <div className={styles.postage} aria-hidden="true">
            <span className={styles.postageInner}>
              <img alt="" className={styles.postageArt} src={artwork.src} />
            </span>
          </div>
          <span className={styles.postmark} aria-hidden="true">
            <span>acc re</span>
            <b>✦</b>
            <span>{handling}</span>
          </span>
          <div className={styles.receiptHeading}>
            <p className={styles.receiptEyebrow}>Tóm tắt đơn</p>
            <h2 className={styles.receiptTitle} title={product.name}>{product.name}</h2>
          </div>
        </div>

        <p className={styles.receiptDescription}>{getShortDescription(product)}</p>

        <div className={styles.priceLedger}>
          {ledger.map(({ label, value, muted, saving }) => (
            <div className={styles.ledgerRow} key={label}>
              <span className={styles.ledgerLabel}>{label}</span>
              <span aria-hidden="true" className={styles.ledgerLeader} />
              <span className={`${styles.ledgerValue} ${muted ? styles.ledgerMuted : ""} ${saving ? styles.ledgerSaving : ""}`}>{value}</span>
            </div>
          ))}
        </div>

        <div className={styles.perforation} aria-hidden="true" />

        <div className={styles.receiptTotal}>
          <span className={styles.totalLabel}>Tổng thanh toán</span>
          <span className={styles.receiptPrice}>{formatCurrency(product.sell_price)}</span>
        </div>

        <ul className={styles.facts}>
          {[
            { icon: Check, text: getStockStatusLabel(product.stock_status) },
            { icon: Zap, text: product.stock_status === "CONTACT"
              ? "Thanh toán trước, admin chuẩn bị và giao sau"
              : product.fulfillment_type === "API" ? "Giao tự động sau thanh toán" : "Shop trực tiếp xử lý" },
            { icon: Shield, text: product.warranty_policy ?? "Bảo hành theo chính sách shop" },
          ].map(({ icon: Icon, text }) => (
            <li className={styles.fact} key={text}>
              <span className={styles.factIcon}><Icon size={12} /></span>
              {text}
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
