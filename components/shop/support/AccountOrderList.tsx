import { ArrowRight, LifeBuoy, PackageCheck, ShieldCheck, ShieldOff } from "lucide-react";
import Link from "next/link";
import { resolveProductArtwork } from "@/components/shop/ProductArtwork";
import { WarrantyDetails } from "@/components/shop/WarrantyDetails";
import styles from "@/components/shop/support/account-orders.module.css";
import { evaluatePublicOrderWarranty, publicWarrantySummary } from "@/lib/support-cases/public-warranty";
import { formatCurrency } from "@/lib/utils";
import { policyLabel } from "@/lib/warranty";
import type { OrderStatus, PublicOrder } from "@/types";

const STATUS: Record<OrderStatus, { label: string; tone: "done" | "wait" | "off" | "alert" }> = {
  CHO_THANH_TOAN: { label: "Chờ thanh toán", tone: "wait" },
  DA_THANH_TOAN: { label: "Đã thanh toán", tone: "wait" },
  DANG_XU_LY: { label: "Đang xử lý", tone: "wait" },
  DANG_GOI_API: { label: "Đang lấy hàng", tone: "wait" },
  DA_GIAO_HANG: { label: "Đã giao", tone: "done" },
  LOI_API: { label: "Cần hỗ trợ", tone: "alert" },
  CHO_XU_LY_THU_CONG: { label: "Chờ admin giao", tone: "wait" },
  DA_HUY: { label: "Đã hủy", tone: "off" },
  DA_HOAN_TIEN: { label: "Đã hoàn tiền", tone: "off" },
};

const orderDate = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });

/** "Đơn hàng" tab: one ticket per order with stamp, name, status pill, warranty line and actions. */
export function AccountOrderList({ orders }: { orders: PublicOrder[] }) {
  if (orders.length === 0) {
    return (
      <div className={styles.empty}>
        <PackageCheck aria-hidden="true" size={36} />
        <p>Bạn chưa có đơn hàng nào.</p>
        <Link className={`${styles.button} ${styles.primary}`} href="/products">Xem sản phẩm <ArrowRight aria-hidden="true" size={15} /></Link>
      </div>
    );
  }

  return (
    <ol className={styles.list}>
      {orders.map((order) => {
        const warranty = evaluatePublicOrderWarranty(order);
        const status = STATUS[order.status];
        const eligible = warranty.status === "ELIGIBLE";
        const artwork = resolveProductArtwork({ name: order.product_name, category: null, image_url: null });
        const terms = order.warranty_terms_snapshot;
        const hasTerms = Boolean(terms?.usage || terms?.conditions || terms?.remedies.length);
        const created = new Date(order.created_at);

        return (
          <li className={styles.card} data-tone={status.tone} key={order.order_code}>
            <span aria-hidden="true" className={styles.stamp}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt="" className={artwork.kind === "photo" ? styles.stampPhoto : undefined} loading="lazy" src={artwork.src} />
            </span>

            <div className={styles.body}>
              <div className={styles.topLine}>
                <h3 className={styles.name}>{order.product_name}</h3>
                <strong className={styles.price}>{formatCurrency(order.sell_price)}</strong>
              </div>
              <p className={styles.meta}>
                <span className={styles.pill} data-tone={status.tone}>{status.label}</span>
                <span className={styles.code}>{order.order_code}</span>
                {Number.isNaN(created.getTime()) ? null : <span>{orderDate.format(created)}</span>}
              </p>
              <p className={styles.warranty} data-eligible={eligible ? "true" : undefined}>
                {eligible ? <ShieldCheck aria-hidden="true" size={15} /> : <ShieldOff aria-hidden="true" size={15} />}
                {publicWarrantySummary(warranty)}
              </p>
              {hasTerms ? (
                <details className={styles.terms}>
                  <summary>{policyLabel(order.warranty_policy_snapshot || "Chi tiết gói", terms?.usage)}</summary>
                  <WarrantyDetails policy={order.warranty_policy_snapshot} terms={terms} />
                </details>
              ) : null}
            </div>

            <div className={styles.actions}>
              <Link className={styles.button} href={`/order/${encodeURIComponent(order.order_code)}`}>Xem đơn</Link>
              <Link
                className={`${styles.button}${eligible ? ` ${styles.primary}` : ""}`}
                href={`/account/orders/${encodeURIComponent(order.order_code)}/support`}
              >
                <LifeBuoy aria-hidden="true" size={15} />
                {eligible ? "Bảo hành" : "Hỗ trợ"}
              </Link>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
