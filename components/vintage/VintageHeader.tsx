"use client";

import { ArrowUpRight, KeyRound, LifeBuoy, PackageSearch, ShoppingBag, UserRound } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import styles from "./vintage-header.module.css";

export type HeaderCustomer = { email: string | null; name: string | null; hasOtpAccess: boolean };

export function VintageHeader({ customer }: { customer: HeaderCustomer | null }) {
  const customerLabel = customer?.name?.trim() || "Tài khoản";
  const navigation = [
    { href: "/#products", label: "Sản phẩm", icon: ShoppingBag },
    { href: "/#lookup", label: "Tra đơn", icon: PackageSearch },
    { href: "/#support", label: "Hỗ trợ", icon: LifeBuoy },
  ];
  return (
    <header className={styles.header + " customerContainer"}>
      <Link aria-label="Trang chủ acc re" className={styles.brand} href="/">
        <span className={styles.logo}><Image alt="" aria-hidden="true" height={64} width={64} priority src="/brand/acc-re-logo.png" /></span>
        <span className={styles.brandCopy}>
          <span className={styles.mark}>acc re<span>.</span></span>
          <span className={styles.descriptor}>Digital merchant archive</span>
        </span>
      </Link>

      <nav aria-label="Điều hướng cửa hàng" className={styles.navigation}>
        {navigation.map(({ href, label, icon: Icon }) => <a key={href} href={href} className={styles.navLink}>
          <Icon size={17} aria-hidden="true" /><span>{label}</span>
        </a>)}
      </nav>

      <div className={styles.actions}>
        {customer?.hasOtpAccess && <Link href="/otp" className={styles.otp} aria-label="Lấy OTP">
          <KeyRound size={17} aria-hidden="true" /><span><span className={styles.desktopOnly}>Lấy </span>OTP</span>
          <ArrowUpRight size={14} aria-hidden="true" className={styles.desktopOnly} />
        </Link>}
        <Link href={customer ? "/account" : "/login"} className={customer ? styles.account : styles.signIn}
          aria-label={customer ? "Tài khoản của " + customerLabel : "Đăng nhập"} title={customer ? customerLabel : undefined}>
          <UserRound size={18} aria-hidden="true" />
          <span className={customer ? styles.accountName : undefined}>{customer ? customerLabel : "Đăng nhập"}</span>
        </Link>
      </div>
    </header>
  );
}
