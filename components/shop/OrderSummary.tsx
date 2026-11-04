import { Check, Shield, Zap } from "lucide-react";
import { formatCurrency, getShortDescription, getStockStatusLabel } from "@/lib/utils";
import type { Product } from "@/types";
import styles from "@/components/shop/checkout.module.css";

const SERIF = "var(--font-vintage-heading)";
const MONO = "var(--font-vintage-mono)";
export function OrderSummary({ product }: { product: Product }) {
  const originalPrice = product.compare_at_price && product.compare_at_price > product.sell_price
    ? product.compare_at_price
    : 0;
  const discount =
    originalPrice > product.sell_price
      ? Math.round(((originalPrice - product.sell_price) / originalPrice) * 100)
      : 0;

  return (
    <aside className={styles.receipt}>
      <div className={styles.receiptContent}>
        <div className={styles.receiptHeader}>
          <div>
            <p className={styles.receiptEyebrow} style={{ fontFamily: MONO }}>
              Tóm tắt đơn
            </p>
            <h2 className={styles.receiptTitle} style={{ fontFamily: SERIF }} title={product.name}>
              {product.name}
            </h2>
          </div>
          <span className={styles.stamp} style={{ fontFamily: MONO }}>
            {product.stock_status === "CONTACT"
              ? "Admin xử lý"
              : product.fulfillment_type === "API" ? "Tự động" : "Shop xử lý"}
          </span>
        </div>

        <p className={styles.receiptDescription}>
          {getShortDescription(product)}
        </p>

        <div className={styles.priceLedger}>
          {[
            [originalPrice ? "Giá gốc" : "Giá sản phẩm", formatCurrency(originalPrice || product.sell_price), Boolean(originalPrice)],
            ...(discount ? [[`Giảm giá -${discount}%`, `-${formatCurrency(originalPrice - product.sell_price)}`, false]] : []),
            ["Phí xử lý", "Miễn phí", false],
          ].map(([label, value, muted]) => (
            <div className={styles.ledgerRow} key={String(label)}>
              <span style={{ fontFamily: SERIF }}>
                {label}
              </span>
              <span
                className={`${styles.ledgerValue} ${muted ? styles.ledgerMuted : ""}`}
                style={{ fontFamily: MONO, fontSize: 13 }}
              >
                {value}
              </span>
            </div>
          ))}
          <div className={styles.receiptTotal}>
            <span className={styles.totalLabel} style={{ fontFamily: SERIF }}>
              Tổng thanh toán
            </span>
            <span className={styles.receiptPrice} style={{ fontFamily: SERIF }}>
              {formatCurrency(product.sell_price)}
            </span>
          </div>
        </div>

        <div className={styles.facts}>
          {[
            { icon: Check, text: getStockStatusLabel(product.stock_status) },
            { icon: Zap, text: product.stock_status === "CONTACT"
              ? "Thanh toán trước, admin chuẩn bị và giao sau"
              : product.fulfillment_type === "API" ? "Giao tự động sau thanh toán" : "Shop trực tiếp xử lý" },
            { icon: Shield, text: product.warranty_policy ?? "Bảo hành theo chính sách shop" },
          ].map(({ icon: Icon, text }) => (
            <div className={styles.fact} key={text}>
              <Icon size={14} />
              {text}
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}
