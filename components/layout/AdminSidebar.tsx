"use client";

import {
  Activity,
  BarChart3,
  Boxes,
  PanelLeftClose,
  PanelLeftOpen,
  CreditCard,
  LayoutDashboard,
  KeyRound,
  LifeBuoy,
  ListChecks,
  Menu,
  Plug,
  ReceiptText,
  Send,
  Settings,
  ShieldCheck,
  TicketPercent,
  Users,
  WalletCards,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import styles from "@/components/admin/workspace.module.css";
import { AccReMark } from "@/components/brand/AccReLogo";
import { AdminThemeToggle } from "@/components/admin/AdminTheme";
import { AdminTopBarTitle } from "@/components/admin/AdminTopBarTitle";
import { AdminMobileSearch } from "@/components/admin/AdminMobileSearch";
import { AdminLogoutButton } from "@/components/admin/AdminLogoutButton";
import {
  ADMIN_ROLE_LABELS,
  hasAdminPermission,
  type AdminPermission,
  type AdminRole,
} from "@/lib/auth/rbac";
import { cn } from "@/lib/utils";
import type { AdminCustomerSummary, AdminOrderSummary } from "@/types/admin";

const COLLAPSE_STORAGE_KEY = "accre-admin-sidebar-collapsed";
const COLLAPSE_CHANGE_EVENT = "accre-admin-sidebar-collapsed-change";

function getCollapsedSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === "1";
}

function subscribeCollapsed(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(COLLAPSE_CHANGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(COLLAPSE_CHANGE_EVENT, onStoreChange);
  };
}

function useSidebarCollapsed() {
  return useSyncExternalStore(subscribeCollapsed, getCollapsedSnapshot, () => false);
}

function setSidebarCollapsed(collapsed: boolean) {
  window.localStorage.setItem(COLLAPSE_STORAGE_KEY, collapsed ? "1" : "0");
  window.dispatchEvent(new Event(COLLAPSE_CHANGE_EVENT));
}

const navigation: ReadonlyArray<{
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  permission: AdminPermission;
  section: "overview" | "commerce" | "ops" | "system";
}> = [
  { href: "/admin", label: "Tổng quan", icon: LayoutDashboard, permission: "dashboard.read", section: "overview" },
  { href: "/admin/otp", label: "Quản lý 2FA OTP", icon: KeyRound, permission: "dashboard.read", section: "overview" },
  { href: "/admin/revenue", label: "Doanh thu", icon: BarChart3, permission: "finance.read", section: "overview" },
  { href: "/admin/orders", label: "Đơn hàng", icon: ReceiptText, permission: "orders.read", section: "commerce" },
  { href: "/admin/users", label: "Người dùng", icon: Users, permission: "customers.read", section: "commerce" },
  { href: "/admin/products", label: "Sản phẩm", icon: Boxes, permission: "catalog.read", section: "commerce" },
  { href: "/admin/payments", label: "Thanh toán", icon: CreditCard, permission: "finance.read", section: "commerce" },
  { href: "/admin/fulfillment-jobs", label: "Xử lý giao hàng", icon: ListChecks, permission: "fulfillment.read", section: "ops" },
  { href: "/admin/providers", label: "Nguồn hàng & API", icon: Plug, permission: "providers.read", section: "ops" },
  { href: "/admin/balances", label: "Số dư ví", icon: WalletCards, permission: "providers.read", section: "ops" },
  { href: "/admin/vouchers", label: "Mã giảm giá", icon: TicketPercent, permission: "marketing.read", section: "ops" },
  { href: "/admin/activity", label: "Nhật ký & Theo dõi", icon: Activity, permission: "audit.read", section: "system" },
  { href: "/admin/telegram", label: "Telegram", icon: Send, permission: "marketing.read", section: "system" },
  { href: "/admin/support", label: "Hỗ trợ & Bảo hành", icon: LifeBuoy, permission: "support.read", section: "system" },
  { href: "/admin/admins", label: "Phân quyền", icon: ShieldCheck, permission: "admins.manage", section: "system" },
  { href: "/admin/settings", label: "Cài đặt", icon: Settings, permission: "settings.read", section: "system" },
];

type FloatingTooltip = {
  label: string;
  meta?: string;
  top: number;
};

export function AdminSidebar({
  role,
  email,
  initialOrderSummary,
  initialCustomerSummary,
  initialSupportAttention,
}: {
  role: AdminRole;
  email: string;
  initialOrderSummary: AdminOrderSummary;
  initialCustomerSummary: AdminCustomerSummary;
  initialSupportAttention: number;
}) {
  const pathname = usePathname();
  const asideRef = useRef<HTMLElement>(null);
  const collapsed = useSidebarCollapsed();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [orderSummary, setOrderSummary] = useState(initialOrderSummary);
  const [newOrderCount, setNewOrderCount] = useState(0);
  const [pendingNav, setPendingNav] = useState<{ fromPathname: string; href: string } | null>(null);
  const [tooltip, setTooltip] = useState<FloatingTooltip | null>(null);
  const previousOrderTotal = useRef(initialOrderSummary.total);

  const canReadOrders = hasAdminPermission(role, "orders.read");
  const visibleNavigation = navigation.filter((item) => hasAdminPermission(role, item.permission));
  const navigatingHref = pendingNav && pendingNav.fromPathname === pathname ? pendingNav.href : null;
  const activeItem = visibleNavigation.find((item) =>
    item.href === "/admin" ? pathname === item.href : pathname.startsWith(item.href),
  );
  const highlightedHref = navigatingHref ?? activeItem?.href ?? null;
  const avatarInitial = (email.trim()[0] ?? "A").toUpperCase();

  useEffect(() => {
    if (!canReadOrders) return;
    let notificationTimer: number | undefined;

    const checkSummary = async () => {
      try {
        const response = await fetch("/api/admin/orders?summary_only=true", { cache: "no-store" });
        if (!response.ok) return;
        const payload = await response.json();
        const next = payload.summary as AdminOrderSummary | undefined;
        if (next && next.total > previousOrderTotal.current) {
          setNewOrderCount(next.total - previousOrderTotal.current);
          if (notificationTimer) window.clearTimeout(notificationTimer);
          notificationTimer = window.setTimeout(() => setNewOrderCount(0), 5_000);
        }
        if (next) {
          previousOrderTotal.current = next.total;
          setOrderSummary(next);
          window.dispatchEvent(new CustomEvent("admin-order-summary", { detail: next }));
        }
      } catch {
        // ignore network error
      }
    };

    const pollTimer = window.setInterval(checkSummary, 30_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void checkSummary();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      window.clearInterval(pollTimer);
      document.removeEventListener("visibilitychange", onVisible);
      if (notificationTimer) window.clearTimeout(notificationTimer);
    };
  }, [canReadOrders]);

  function showTooltip(element: HTMLElement, label: string, meta?: string) {
    if (!collapsed || !asideRef.current) return;
    const asideRect = asideRef.current.getBoundingClientRect();
    const itemRect = element.getBoundingClientRect();
    setTooltip({
      label,
      meta,
      top: itemRect.top - asideRect.top + itemRect.height / 2,
    });
  }

  function itemMeta(href: string) {
    if (href === "/admin/orders") {
      return orderSummary.attention > 0
        ? `${orderSummary.total} đơn · ${orderSummary.attention} cần xử lý`
        : `${orderSummary.total} đơn`;
    }
    if (href === "/admin/users" && initialCustomerSummary.pending > 0) {
      return `${initialCustomerSummary.pending} chờ duyệt`;
    }
    if (href === "/admin/support" && initialSupportAttention > 0) {
      return `${initialSupportAttention} cần xử lý`;
    }
    return undefined;
  }

  const sections = { overview: "Tổng quan", commerce: "Bán hàng", ops: "Vận hành", system: "Hệ thống" };
  return (
    <aside ref={asideRef} className={styles.sidebar} data-collapsed={collapsed}
      onKeyDown={event => { if (event.key === "Escape") setMobileMenuOpen(false); }}>
      <div className={styles.brand}>
        <Link className={styles.logo} href="/admin" aria-label="AccRe · Tổng quan">
          <AccReMark className="h-9 w-9" /><strong>AccRe<span>.</span></strong>
        </Link>
        <button type="button" className={styles.collapse} aria-expanded={!collapsed}
          aria-label={collapsed ? "Mở rộng menu bên trái" : "Thu gọn menu bên trái"}
          onClick={() => { setTooltip(null); setSidebarCollapsed(!collapsed); }}>
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
        <div className={styles.mobile}>
          <AdminTopBarTitle compact />
          <AdminMobileSearch />
          <button aria-controls="admin-navigation" aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? "Đóng menu quản trị" : "Mở menu quản trị"}
            onClick={() => setMobileMenuOpen(open => !open)} type="button">
            {mobileMenuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
      </div>
      {mobileMenuOpen && <button type="button" aria-label="Đóng nền menu" className={styles.backdrop} onClick={() => setMobileMenuOpen(false)} />}
      <nav id="admin-navigation" aria-label="Quản trị" data-open={mobileMenuOpen}
        className={cn("admin-sidebar-scroll", styles.nav)}
        onScroll={() => setTooltip(null)} onClick={event => {
          if ((event.target as HTMLElement).closest("a")) setMobileMenuOpen(false);
        }}>
        {visibleNavigation.map((item, index) => {
          const Icon = item.icon;
          const count = item.href === "/admin/orders" ? orderSummary.attention
            : item.href === "/admin/users" ? initialCustomerSummary.pending
            : item.href === "/admin/support" ? initialSupportAttention : 0;
          return <div key={item.href} className="contents">
            {visibleNavigation[index - 1]?.section !== item.section &&
              <p className={styles.group}>{sections[item.section]}</p>}
            <Link href={item.href} aria-current={item === activeItem ? "page" : undefined}
              aria-label={item.label} data-highlight={highlightedHref === item.href}
              onMouseEnter={event => showTooltip(event.currentTarget, item.label, itemMeta(item.href))}
              onMouseLeave={() => setTooltip(null)}
              onFocus={event => showTooltip(event.currentTarget, item.label, itemMeta(item.href))}
              onBlur={() => setTooltip(null)}
              onClick={() => {
                setTooltip(null);
                if (pathname !== item.href) setPendingNav({ fromPathname: pathname, href: item.href });
              }}>
              <Icon size={17} strokeWidth={1.8} />
              <span>{item.label}</span>
              {count > 0 && <b title={itemMeta(item.href)}>{count}</b>}
            </Link>
          </div>;
        })}
        <div className={styles.mobileTools}><AdminThemeToggle compact /><AdminLogoutButton /></div>
      </nav>
      <div className={styles.account} title={email}>
        <span>{avatarInitial}</span>
        <div><strong>{email}</strong><small>{ADMIN_ROLE_LABELS[role]}</small></div>
      </div>
      {collapsed && tooltip && <div className={styles.tip} role="tooltip" style={{ top: tooltip.top }}>
        {tooltip.label} {tooltip.meta && <span> · {tooltip.meta}</span>}
      </div>}

      {/* New Order Live Toast */}
      {newOrderCount > 0 ? (
        <div
          aria-live="polite"
          className="fixed right-4 top-4 z-[140] flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-[#0d1524] px-4 py-3 text-sm font-semibold text-emerald-200 shadow-2xl"
        >
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400" />
          Có {newOrderCount} đơn hàng mới
        </div>
      ) : null}
    </aside>
  );
}
