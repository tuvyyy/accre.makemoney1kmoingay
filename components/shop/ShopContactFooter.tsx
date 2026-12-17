import { ExternalLink, MessageCircle, PhoneCall, Search } from "lucide-react";
import Link from "next/link";
import styles from "@/components/shop/shop-contact-footer.module.css";
import type { PaymentSettings } from "@/types";
import { SHOP_ZALO_PHONE } from "@/lib/shop-contacts";

/** Where "Nhắn Zalo Admin" should go, from the shop payment settings. */
export function supportZaloHref(support?: PaymentSettings | null) {
  const rawPhone = (support?.support_zalo_phone?.trim() || "").replace(/\D/g, "");
  return (
    support?.support_zalo_url ||
    (rawPhone ? `https://zalo.me/${rawPhone}` : null) ||
    support?.support_zalo_qr_image ||
    `https://zalo.me/${SHOP_ZALO_PHONE}`
  );
}

export function ShopContactFooter({
  support,
  compact = false,
}: {
  support?: PaymentSettings | null;
  compact?: boolean;
}) {
  const adminName = support?.support_zalo_name?.trim() || "Admin hỗ trợ";
  const phone = support?.support_zalo_phone?.trim() || "";
  const zaloHref = supportZaloHref(support);

  return (
    <footer className={`${styles.footerWrapper}${compact ? ` ${styles.compact}` : ""}`}>
      <section aria-label="Thông tin liên hệ hỗ trợ" className={styles.supportCard}>
        <div className={styles.supportMain}>
          <span className={styles.kicker}>
            <MessageCircle aria-hidden="true" size={15} />
            {compact ? "Hỗ trợ đơn hàng" : "Hỗ trợ & Liên hệ Admin"}
          </span>
          {!compact && <h2 className={styles.title}>{adminName}</h2>}
          {!compact && <p className={styles.copy}>
            Cần kích hoạt nhanh, hướng dẫn sử dụng, đối soát chuyển khoản hoặc yêu cầu bảo hành? Hãy nhắn trực tiếp cho Admin kèm mã đơn để được giải quyết nhanh nhất.
          </p>}
          {phone ? (
            <div className={styles.hotlineBadge}>
              <PhoneCall aria-hidden="true" size={13} />
              <span>Hotline / Zalo: {phone}</span>
            </div>
          ) : null}
        </div>

        <div className={styles.actions}>
          <a
            className={styles.primaryButton}
            href={zaloHref}
            rel="noopener noreferrer"
            target="_blank"
          >
            <MessageCircle aria-hidden="true" size={16} />
            <span>Nhắn Zalo Admin</span>
            <ExternalLink aria-hidden="true" size={14} />
          </a>

          <Link className={styles.secondaryButton} href="/order">
            <Search aria-hidden="true" size={14} />
            <span>Tra cứu đơn hàng</span>
          </Link>
        </div>
      </section>

      {!compact && <div className={styles.bottomBar}>
        <span className={styles.brand}>acc re · Digital Accounts Curated for You</span>
        <span>Bảo hành uy tín · Hỗ trợ sau mua · Giao dịch bảo mật</span>
      </div>}
    </footer>
  );
}

