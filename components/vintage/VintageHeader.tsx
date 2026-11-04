"use client";

import { ArrowUpRight, KeyRound, LifeBuoy, Menu, PackageSearch, ShoppingBag, UserRound, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import { CustomerLogoutButton } from "@/components/shop/CustomerLogoutButton";
import styles from "./vintage-header.module.css";

export type HeaderCustomer = { email: string | null; name: string | null; hasOtpAccess: boolean };

export function VintageHeader({ customer }: { customer: HeaderCustomer | null }) {
  const menuRef = useRef<HTMLDialogElement>(null);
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
          <span className={customer ? styles.accountName : styles.signInLabel}>{customer ? customerLabel : "Đăng nhập"}</span>
        </Link>
        {customer && <CustomerLogoutButton className={styles.logout} />}
        <button className={styles.menuButton} type="button" aria-label="Mở menu" aria-haspopup="dialog" onClick={() => menuRef.current?.showModal()}>
          <Menu size={21} aria-hidden="true" />
        </button>
      </div>

      <dialog className={styles.mobileMenu} ref={menuRef} aria-label="Menu cửa hàng" onClick={(event) => {
        if (event.target === event.currentTarget) {
          const bounds = event.currentTarget.getBoundingClientRect();
          if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) event.currentTarget.close();
        }
      }}>
        <div className={styles.menuHeading}>
          <span>acc re.</span>
          <button type="button" aria-label="Đóng menu" onClick={() => menuRef.current?.close()}><X size={22} aria-hidden="true" /></button>
        </div>
        <nav aria-label="Điều hướng di động">
          {navigation.map(({ href, label, icon: Icon }) => <a key={href} href={href} onClick={() => menuRef.current?.close()}><Icon size={19} aria-hidden="true" />{label}</a>)}
          {customer?.hasOtpAccess && <Link href="/otp" onClick={() => menuRef.current?.close()}><KeyRound size={19} aria-hidden="true" />Lấy OTP</Link>}
          <Link href={customer ? "/account" : "/login"} onClick={() => menuRef.current?.close()}><UserRound size={19} aria-hidden="true" /><span>{customer ? customerLabel : "Đăng nhập"}</span></Link>
          {customer && <CustomerLogoutButton className={styles.menuLogout} />}
        </nav>
      </dialog>
    </header>
  );
}
