import Link from "next/link";
import { VintageHeader } from "@/components/vintage/VintageHeader";
import { VintageShell } from "@/components/vintage/VintageShell";
import styles from "./account-vintage.module.css";

export function VintageAccountShell({ children, active, name, email, hasOtpAccess = false, orderCount }: {
  children: React.ReactNode;
  active: "orders" | "support";
  name: string | null;
  email: string | null;
  hasOtpAccess?: boolean;
  orderCount?: number;
}) {
  return (
    <div className={styles.vintage}>
      <VintageShell header={<VintageHeader currentPage="account" customer={{ email, name, hasOtpAccess }} />}>
        <div className={styles.content}>
          <section className={styles.identity} aria-labelledby="account-name">
            <h1 id="account-name">{name || "Tài khoản của tôi"}</h1>
            {email && <p className={styles.email}>{email}</p>}
          </section>
          <nav className={styles.tabs} aria-label="Điều hướng tài khoản">
            <Link aria-current={active === "orders" ? "page" : undefined} href="/account">
              Đơn hàng{orderCount ? <span className={styles.count}>{orderCount}</span> : null}
            </Link>
            <Link aria-current={active === "support" ? "page" : undefined} href="/account/support">Hỗ trợ & Bảo hành</Link>
          </nav>
          {children}
        </div>
      </VintageShell>
    </div>
  );
}
