import { ArrowLeft } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { CustomerLogoutButton } from "@/components/shop/CustomerLogoutButton";
import { VintageShell } from "@/components/vintage/VintageShell";
import brandStyles from "@/components/vintage/vintage-header.module.css";
import styles from "./account-vintage.module.css";

export function VintageAccountShell({ children, active, name, email }: {
  children: React.ReactNode;
  active: "orders" | "support";
  name: string | null;
  email: string | null;
}) {
  return (
    <div className={styles.vintage}>
      <VintageShell header={
        <header className={styles.header}>
          <Link aria-label="Trang chủ acc re" href="/" className={brandStyles.brand}>
            <span className={brandStyles.logo}><Image alt="" aria-hidden="true" src="/brand/acc-re-logo.png" width={64} height={64} priority /></span>
            <span className={brandStyles.brandCopy}>
              <span className={brandStyles.mark}>acc re<span>.</span></span>
              <span className={brandStyles.descriptor}>Digital merchant archive</span>
            </span>
          </Link>
          <CustomerLogoutButton className={styles.logout} />
        </header>
      }>
        <div className={styles.content}>
          <Link className={styles.back} href="/"><ArrowLeft size={16} aria-hidden="true" />Quay lại cửa hàng</Link>
          <section className={styles.identity} aria-labelledby="account-name">
            <p className={styles.eyebrow}>Tài khoản</p>
            <h1 id="account-name">{name || "Tài khoản của tôi"}</h1>
            {email && <p className={styles.email}>{email}</p>}
          </section>
          <nav className={styles.tabs} aria-label="Điều hướng tài khoản">
            <Link aria-current={active === "orders" ? "page" : undefined} href="/account">Đơn hàng</Link>
            <Link aria-current={active === "support" ? "page" : undefined} href="/account/support">Hỗ trợ & Bảo hành</Link>
          </nav>
          {children}
        </div>
      </VintageShell>
    </div>
  );
}
