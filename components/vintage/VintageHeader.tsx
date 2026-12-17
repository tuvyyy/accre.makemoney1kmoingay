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
  { id: "lookup", href: "/order", label: "Tra đơn", icon: PackageSearch },
  { id: "support", href: "/ho-tro", label: "Hỗ trợ", icon: LifeBuoy },
] as const;
export type NavigationSection = (typeof NAVIGATION)[number]["id"];

// Page sections and the menu item each one belongs to. Order breaks ties between side-by-side
// sections (lookup before support) when the URL hash does not pick one.
const SECTION_MENU: { elementId: string; nav: NavigationSection }[] = [
  { elementId: "home", nav: "home" },
  { elementId: "best-sellers", nav: "products" },
  { elementId: "categories", nav: "products" },
  { elementId: "how-to-buy", nav: "home" },
  { elementId: "products", nav: "products" },
  { elementId: "service", nav: "lookup" },
  { elementId: "lookup", nav: "lookup" },
  { elementId: "support", nav: "support" },
];

function StoreSectionLinks({ activeSection, litSection, onClick, onHover }: {
  activeSection: NavigationSection | null;
  litSection?: NavigationSection | null;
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

// currentPage "otp" | "account": the page is outside the store sections, so no section is current.
// initialSection: the item lit on first paint, before the scroll tracker runs (pages without sections).
export function VintageHeader({ customer, currentPage, initialSection = "products" }: {
  customer: HeaderCustomer | null;
  currentPage?: "otp" | "account";
  initialSection?: NavigationSection;
}) {
  const menuRef = useRef<HTMLDialogElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const [scrolledSection, setActiveSection] = useState<NavigationSection>(initialSection);
  const activeSection = currentPage ? null : scrolledSection;
  const [hoveredSection, setHoveredSection] = useState<NavigationSection | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const litSection = hoveredSection ?? activeSection;
  const otpCurrent = currentPage === "otp" ? "page" as const : undefined;
  const customerLabel = customer?.name?.trim() || "Tài khoản";
  const closeMenu = () => menuRef.current?.close();

  useEffect(() => {
    const scroller = document.getElementById("customer-content-scroller");
    if (!scroller) return;
    const path = window.location.pathname.replace(/\/+$/, "") || "/";
    const fallback: NavigationSection =
      path === "/" ? "home" : path === "/order" ? "lookup" : path === "/ho-tro" ? "support" : "products";

    const sections = SECTION_MENU.flatMap(({ elementId, nav }, order) => {
      const element = document.getElementById(elementId);
      return element ? [{ element, nav, order }] : [];
    });
    let frame = 0;

    const updateActiveSection = () => {
      frame = 0;
      const scrollTop = scroller.scrollTop;
      setScrolled(scrollTop > 12);
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const hash = window.location.hash.slice(1);
      // A section is current once its top passes 40% of the visible area; at the very bottom
      // every section counts, so the last one wins.
      const probe = scrollTop >= maxScroll - 2 ? Number.POSITIVE_INFINITY : scrollTop + scroller.clientHeight * 0.4;
      const scrollerTop = scroller.getBoundingClientRect().top;
      const candidates = sections
        .map((section) => ({ ...section, top: Math.round(section.element.getBoundingClientRect().top - scrollerTop + scrollTop) }))
        .filter(({ top }) => top <= probe);

      // Side-by-side sections share a top: the one named in the URL hash wins, then list order.
      candidates.sort((a, b) => (Math.abs(b.top - a.top) > 4 ? b.top - a.top : 0) ||
        Number(b.element.id === hash) - Number(a.element.id === hash) || a.order - b.order);
      // A hash pointing inside the current section (e.g. #support within the service page) wins.
      const winner = candidates[0];
      const hashed = sections.find(({ element }) => element.id === hash);
      setActiveSection(winner && hashed && winner.element.contains(hashed.element) ? hashed.nav : winner?.nav ?? fallback);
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
      const link = litSection ? nav.querySelector<HTMLElement>(`[data-nav-id="${litSection}"]`) : null;
      if (!link) {
        delete nav.dataset.ready;
        return;
      }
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
        <span className={styles.mark}>acc re<span>.</span></span>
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
        {customer?.hasOtpAccess && <Link href="/otp" className={styles.otp} aria-label="Lấy OTP" aria-current={otpCurrent}>
          <KeyRound size={17} aria-hidden="true" /><span><span className={styles.desktopOnly}>Lấy </span>OTP</span>
          <ArrowUpRight size={14} aria-hidden="true" className={styles.desktopOnly} />
        </Link>}
        <Link href={customer ? "/account" : "/login"} className={customer ? styles.account : styles.signIn}
          aria-label={customer ? "Tài khoản của " + customerLabel : "Đăng nhập"} title={customer ? customerLabel : undefined}>
          <UserRound size={18} aria-hidden="true" />
          <span className={customer ? styles.accountName : styles.signInLabel}>{customer ? customerLabel : "Đăng nhập"}</span>
        </Link>
        {customer && <CustomerLogoutButton className={styles.logout} title="Đăng xuất" />}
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
          {customer?.hasOtpAccess && <Link href="/otp" onClick={closeMenu} aria-current={otpCurrent}><KeyRound size={19} aria-hidden="true" />Lấy OTP</Link>}
          <Link href={customer ? "/account" : "/login"} onClick={closeMenu}><UserRound size={19} aria-hidden="true" /><span>{customer ? customerLabel : "Đăng nhập"}</span></Link>
          {customer && <CustomerLogoutButton className={styles.menuLogout} />}
        </nav>
      </dialog>
    </header>
  );
}
