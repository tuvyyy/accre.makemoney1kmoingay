"use client";

import { ArrowUpRight, House, KeyRound, LifeBuoy, Menu, PackageSearch, ShoppingBag, UserRound, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CustomerLogoutButton } from "@/components/shop/CustomerLogoutButton";
import styles from "./vintage-header.module.css";

export type HeaderCustomer = { email: string | null; name: string | null; hasOtpAccess: boolean };

const NAVIGATION = [
  { id: "home", href: "/", label: "Trang chủ", icon: House },
  { id: "products", href: "/products", label: "Sản phẩm", icon: ShoppingBag },
  { id: "lookup", href: "/#lookup", label: "Tra đơn", icon: PackageSearch },
  { id: "support", href: "/#support", label: "Hỗ trợ", icon: LifeBuoy },
] as const;
type NavigationSection = (typeof NAVIGATION)[number]["id"];

function StoreSectionLinks({ activeSection, litSection, onClick, onHover }: {
  activeSection: NavigationSection;
  litSection?: NavigationSection;
  onClick?: () => void;
  onHover?: (section: NavigationSection | null) => void;
}) {
  return NAVIGATION.map(({ id, href, label, icon: Icon }) => (
    <a
      aria-current={activeSection === id ? "location" : undefined}
      className={styles.navLink}
      data-lit={litSection === id ? "true" : undefined}
      data-nav-id={id}
      href={href}
      key={id}
      onBlur={onHover ? () => onHover(null) : undefined}
      onClick={onClick}
      onFocus={onHover ? () => onHover(id) : undefined}
      onMouseEnter={onHover ? () => onHover(id) : undefined}
    >
      <Icon size={17} aria-hidden="true" /><span>{label}</span>
    </a>
  ));
}

export function VintageHeader({ customer }: { customer: HeaderCustomer | null }) {
  const menuRef = useRef<HTMLDialogElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const [activeSection, setActiveSection] = useState<NavigationSection>("products");
  const [hoveredSection, setHoveredSection] = useState<NavigationSection | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const litSection = hoveredSection ?? activeSection;
  const customerLabel = customer?.name?.trim() || "Tài khoản";
  const closeMenu = () => menuRef.current?.close();

  useEffect(() => {
    const scroller = document.getElementById("customer-content-scroller");
    if (!scroller) return;
    const fallback: NavigationSection = window.location.pathname === "/" ? "home" : "products";

    const sections = NAVIGATION.flatMap(({ id }) => {
      const element = document.getElementById(id);
      return element ? [{ id, element }] : [];
    });
    let frame = 0;

    const updateActiveSection = () => {
      frame = 0;
      const scrollTop = scroller.scrollTop;
      setScrolled(scrollTop > 12);
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const hash = window.location.hash.slice(1);
      if (maxScroll <= 2) {
        setActiveSection(sections.find(({ id }) => id === hash)?.id ?? fallback);
        return;
      }

      const scrollerTop = scroller.getBoundingClientRect().top;
      const candidates = sections.map(({ id, element }) => {
        const margin = Number.parseFloat(getComputedStyle(element).scrollMarginTop) || 0;
        const naturalTop = Math.round(element.getBoundingClientRect().top - scrollerTop + scrollTop - margin);
        const anchorTop = Math.min(maxScroll, Math.max(0, naturalTop));
        return { id, naturalTop, anchorTop };
      }).filter(({ anchorTop }) => anchorTop <= scrollTop + 2);

      // Side-by-side sections and anchors near the bottom can share a scroll position.
      candidates.sort((a, b) => b.anchorTop - a.anchorTop ||
        Number(b.id === hash) - Number(a.id === hash) || b.naturalTop - a.naturalTop);
      setActiveSection(candidates[0]?.id ?? fallback);
    };

    const scheduleUpdate = () => {
      if (!frame) frame = window.requestAnimationFrame(updateActiveSection);
    };

    const resizeObserver = new ResizeObserver(scheduleUpdate);
    resizeObserver.observe(scroller);
    sections.forEach(({ element }) => resizeObserver.observe(element));
    scroller.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("hashchange", scheduleUpdate);
    scheduleUpdate();

    return () => {
      resizeObserver.disconnect();
      scroller.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("hashchange", scheduleUpdate);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  // Slide the gold pill under whichever link is hovered, or the current section.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const place = () => {
      const link = nav.querySelector<HTMLElement>(`[data-nav-id="${litSection}"]`);
      if (!link) return;
      nav.style.setProperty("--ind-x", `${link.offsetLeft}px`);
      nav.style.setProperty("--ind-w", `${link.offsetWidth}px`);
      nav.dataset.ready = "true";
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [litSection]);

  return (
    <header className={styles.header + " customerContainer"} data-scrolled={scrolled ? "true" : undefined}>
      <Link aria-label="Trang chủ acc re" className={styles.brand} href="/">
        <span className={styles.logo}><Image alt="" aria-hidden="true" height={64} width={64} priority src="/brand/acc-re-logo.png" /></span>
        <span className={styles.brandText}>
          <span className={styles.mark}>acc re<span>.</span></span>
          <span className={styles.tagline}>Tiệm tài khoản số</span>
        </span>
      </Link>

      <nav
        aria-label="Điều hướng cửa hàng"
        className={styles.navigation}
        onMouseLeave={() => setHoveredSection(null)}
        ref={navRef}
      >
        <span aria-hidden="true" className={styles.indicator} />
        <StoreSectionLinks activeSection={activeSection} litSection={litSection} onHover={setHoveredSection} />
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
          <button type="button" aria-label="Đóng menu" onClick={closeMenu}><X size={22} aria-hidden="true" /></button>
        </div>
        <nav aria-label="Điều hướng di động">
          <StoreSectionLinks activeSection={activeSection} onClick={closeMenu} />
          {customer?.hasOtpAccess && <Link href="/otp" onClick={closeMenu}><KeyRound size={19} aria-hidden="true" />Lấy OTP</Link>}
          <Link href={customer ? "/account" : "/login"} onClick={closeMenu}><UserRound size={19} aria-hidden="true" /><span>{customer ? customerLabel : "Đăng nhập"}</span></Link>
          {customer && <CustomerLogoutButton className={styles.menuLogout} />}
        </nav>
      </dialog>
    </header>
  );
}
