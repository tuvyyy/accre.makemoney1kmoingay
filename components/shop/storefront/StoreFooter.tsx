import { Landmark, MessageCircle, QrCode, UsersRound } from "lucide-react";
import Link from "next/link";
import type { Ref } from "react";
import { FacebookIcon } from "@/components/shop/storefront/FacebookIcon";
import styles from "@/components/shop/storefront/store-footer.module.css";
import { SHOP_FACEBOOK_URL, SHOP_ZALO_GROUP_URL, SHOP_ZALO_PHONE } from "@/lib/shop-contacts";
import type { PaymentSettings } from "@/types";

const SHOP_LINKS = [
  { href: "/#products", label: "Tất cả sản phẩm" },
  { href: "/huong-dan#mua-hang", label: "Hướng dẫn mua hàng" },
  { href: "/order", label: "Tra cứu đơn hàng" },
  { href: "/account", label: "Tài khoản của tôi" },
] as const;

const POLICY_LINKS = [
  { href: "/huong-dan#bao-hanh", label: "Chính sách bảo hành" },
  { href: "/huong-dan#thanh-toan", label: "Thanh toán & giao hàng" },
  { href: "/huong-dan#dieu-khoan", label: "Điều khoản sử dụng" },
] as const;

/** Direct Zalo chat: the link or number from admin settings, else the shop number. */
export function supportContactHref(support: PaymentSettings | null | undefined) {
  const direct = support?.support_zalo_url || support?.support_zalo_qr_image;
  const digits = (support?.support_zalo_phone || SHOP_ZALO_PHONE).replace(/\D/g, "");
  return direct || `https://zalo.me/${digits}`;
}

/** Full storefront footer: brand, shop links, policies, payment methods and contact. */
export function StoreFooter({ ref, support }: { ref?: Ref<HTMLElement>; support?: PaymentSettings | null }) {
  const contactHref = supportContactHref(support);
  const year = new Date().getFullYear();

  return (
    <footer className={`customerContainer ${styles.footer}`} ref={ref}>
      <div className={styles.top}>
        <div className={styles.brandCol}>
          <Link aria-label="Trang chủ acc re" className={styles.logo} href="/">acc re.</Link>
          <p>Tài khoản số chính chủ, giao nhanh, bảo hành theo từng gói và hỗ trợ tận tâm qua Zalo.</p>
          <div className={styles.contacts}>
            <a className={styles.zalo} href={contactHref} rel="noopener noreferrer" target="_blank">
              <MessageCircle aria-hidden="true" size={15} />
              Nhắn Zalo
            </a>
            <a aria-label="Nhóm Zalo acc re" className={styles.iconLink} href={SHOP_ZALO_GROUP_URL} rel="noopener noreferrer" target="_blank" title="Nhóm Zalo">
              <UsersRound aria-hidden="true" size={16} />
            </a>
            <a aria-label="Facebook acc re" className={styles.iconLink} href={SHOP_FACEBOOK_URL} rel="noopener noreferrer" target="_blank" title="Facebook">
              <FacebookIcon size={17} />
            </a>
          </div>
        </div>

        <nav aria-label="Mua hàng" className={styles.col}>
          <h2>Mua hàng</h2>
          <ul>
            {SHOP_LINKS.map((link) => (
              <li key={link.href}><Link href={link.href}>{link.label}</Link></li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Chính sách" className={styles.col}>
          <h2>Chính sách</h2>
          <ul>
            {POLICY_LINKS.map((link) => (
              <li key={link.href}><Link href={link.href}>{link.label}</Link></li>
            ))}
          </ul>
        </nav>

        <div className={styles.col}>
          <h2>Thanh toán</h2>
          <ul className={styles.payments}>
            <li><QrCode aria-hidden="true" size={16} />Quét mã VietQR</li>
            <li><Landmark aria-hidden="true" size={16} />Chuyển khoản ngân hàng</li>
          </ul>
          <p className={styles.small}>Đơn được ghi nhận tự động sau khi thanh toán.</p>
        </div>
      </div>

      <div className={styles.bottom}>
        <span>© {year} acc re. Tài khoản số · Hỗ trợ tận tâm.</span>
        <span className={styles.signature}>Gửi bằng cả tấm lòng ✦</span>
      </div>
    </footer>
  );
}
