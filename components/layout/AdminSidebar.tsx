"use client";

import {
  Activity,
  BarChart3,
  Boxes,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Gauge,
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
import { AccReLogo, AccReMark } from "@/components/brand/AccReLogo";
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
  icon: typeof Gauge;
  permission: AdminPermission;
  section: "overview" | "commerce" | "ops" | "system";
}> = [
  { href: "/admin", label: "Dashboard", icon: Gauge, permission: "dashboard.read", section: "overview" },
  { href: "/admin/otp", label: "Quản lý 2FA OTP", icon: KeyRound, permission: "dashboard.read", section: "overview" },
  { href: "/admin/revenue", label: "Doanh thu", icon: BarChart3, permission: "finance.read", section: "overview" },
  { href: "/admin/orders", label: "Đơn hàng", icon: ReceiptText, permission: "orders.read", section: "commerce" },
  { href: "/admin/users", label: "Người dùng", icon: Users, permission: "customers.read", section: "commerce" },
  { href: "/admin/products", label: "Sản phẩm", icon: Boxes, permission: "catalog.read", section: "commerce" },
  { href: "/admin/payments", label: "Thanh toán", icon: CreditCard, permission: "finance.read", section: "commerce" },
  { href: "/admin/fulfillment-jobs", label: "Xử lý giao hàng", icon: ListChecks, permission: "fulfillment.read", section: "ops" },
  { href: "/admin/providers", label: "Nguồn hàng/API", icon: Plug, permission: "providers.read", section: "ops" },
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

  return (
    <aside
      ref={asideRef}
      data-collapsed={collapsed ? "true" : "false"}
      className={cn(
        "relative sticky top-0 z-50 shrink-0 border-b border-white/[0.08] bg-[radial-gradient(125%_45%_at_0%_0%,rgba(16,185,129,0.09),transparent_58%),radial-gradient(90%_35%_at_100%_100%,rgba(230,207,168,0.06),transparent_60%),linear-gradient(180deg,#090d16_0%,#0b101b_54%,#070a12_100%)] text-slate-100 shadow-[4px_0_28px_rgba(2,6,16,0.34)] transition-[width] duration-200 ease-out lg:flex lg:h-screen lg:flex-col lg:self-start lg:border-b-0 lg:border-r lg:border-white/[0.08]",
        collapsed ? "lg:w-[68px]" : "lg:w-[244px]",
      )}
    >
      {/* Floating desktop collapse/expand handle */}
      <button
        type="button"
        aria-expanded={!collapsed}
        aria-label={collapsed ? "Mở rộng menu bên trái" : "Thu gọn menu bên trái"}
        title={collapsed ? "Mở rộng menu" : "Thu gọn menu"}
        onClick={() => {
          setTooltip(null);
          setSidebarCollapsed(!collapsed);
        }}
        className="hidden lg:grid absolute -right-3 top-[19px] z-50 h-6 w-6 place-items-center rounded-full border border-white/[0.14] bg-[#111827] text-slate-300 shadow-[0_4px_14px_rgba(0,0,0,0.45)] transition hover:border-emerald-400/50 hover:bg-[#172033] hover:text-white active:scale-95 cursor-pointer"
      >
        {collapsed ? <ChevronRight size={13} strokeWidth={2.5} /> : <ChevronLeft size={13} strokeWidth={2.5} />}
      </button>

      {/* Brand Header */}
      <div
        className={cn(
          "flex h-14 shrink-0 items-center justify-between gap-2 px-3 lg:h-[60px]",
          collapsed ? "lg:justify-center lg:px-2" : "lg:px-4",
        )}
      >
        <Link
          href="/admin"
          onMouseEnter={(event) => showTooltip(event.currentTarget, "acc re", "Trang tổng quan")}
          onMouseLeave={() => setTooltip(null)}
          className={cn(
            "group/brand hidden items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/40 lg:inline-flex",
            collapsed ? "justify-center" : "gap-2.5",
          )}
        >
          {collapsed ? (
            <AccReMark className="h-9 w-9 text-[1.1rem] ring-1 ring-white/[0.12] transition-transform duration-200 group-hover/brand:scale-105" />
          ) : (
            <AccReLogo markClassName="h-9 w-9 text-[1.1rem]" tone="light" />
          )}
        </Link>

        <div className="flex min-w-0 flex-1 items-center gap-2 lg:hidden">
          <AdminTopBarTitle compact />
        </div>

        <div className="flex shrink-0 items-center gap-1 lg:hidden">
          <AdminMobileSearch />
          <button
            aria-controls="admin-navigation"
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? "Đóng menu quản trị" : "Mở menu quản trị"}
            className="grid h-10 w-10 place-items-center rounded-xl border border-white/[0.12] bg-white/[0.04] text-slate-100 transition hover:bg-white/10 active:scale-95 cursor-pointer"
            onClick={() => setMobileMenuOpen((open) => !open)}
            type="button"
          >
            {mobileMenuOpen ? <X size={19} /> : <Menu size={19} />}
          </button>
        </div>
      </div>

      <div
        className={cn(
          "hidden shrink-0 h-px bg-gradient-to-r from-transparent via-white/[0.09] to-transparent lg:block",
          collapsed ? "mx-3" : "mx-4",
        )}
      />

      {/* Scrollable Navigation Rail */}
      <nav
        className={cn(
          "admin-sidebar-scroll absolute inset-x-0 top-full max-h-[calc(100dvh-3.5rem)] grid-cols-2 gap-1.5 overflow-y-auto border-t border-white/[0.08] bg-[#0b101b]/95 px-3 py-3 shadow-2xl backdrop-blur-xl lg:static lg:flex lg:max-h-none lg:flex-1 lg:flex-col lg:gap-0.5 lg:border-0 lg:bg-transparent lg:py-3 lg:shadow-none lg:backdrop-blur-none",
          collapsed ? "lg:px-2" : "lg:px-2.5",
          mobileMenuOpen ? "grid" : "hidden lg:flex",
        )}
        id="admin-navigation"
        onScroll={() => setTooltip(null)}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a")) setMobileMenuOpen(false);
        }}
      >
        {visibleNavigation.map((item, index) => {
          const Icon = item.icon;
          const active = item.href === "/admin" ? pathname === item.href : pathname.startsWith(item.href);
          const isNavigating = navigatingHref === item.href;
          const isHighlighted = highlightedHref === item.href;
          const prevSection = index > 0 ? visibleNavigation[index - 1]?.section : item.section;
          const showDivider = index > 0 && prevSection !== item.section;

          const hasAttentionDot =
            (item.href === "/admin/orders" && orderSummary.attention > 0) ||
            (item.href === "/admin/users" && initialCustomerSummary.pending > 0) ||
            (item.href === "/admin/support" && initialSupportAttention > 0);

          return (
            <div key={item.href} className="contents">
              {showDivider ? (
                <div
                  aria-hidden="true"
                  className={cn(
                    "col-span-2 my-1.5 h-px bg-white/[0.06] lg:my-2",
                    collapsed ? "lg:mx-2" : "lg:mx-2.5",
                  )}
                />
              ) : null}

              <Link
                aria-current={active ? "page" : undefined}
                aria-label={item.label}
                href={item.href}
                onMouseEnter={(event) => showTooltip(event.currentTarget, item.label, itemMeta(item.href))}
                onMouseLeave={() => setTooltip(null)}
                onFocus={(event) => showTooltip(event.currentTarget, item.label, itemMeta(item.href))}
                onBlur={() => setTooltip(null)}
                onClick={() => {
                  setTooltip(null);
                  if (pathname !== item.href) {
                    setPendingNav({ fromPathname: pathname, href: item.href });
                  }
                }}
                className={cn(
                  "group relative flex h-10 min-w-0 items-center rounded-xl text-[13px] font-medium leading-none transition-all duration-150 ease-out cursor-pointer lg:h-9",
                  collapsed
                    ? "gap-2.5 px-3 lg:mx-auto lg:w-10 lg:justify-center lg:px-0"
                    : "gap-2.5 px-3",
                  isHighlighted
                    ? "bg-gradient-to-r from-emerald-500/[0.17] via-emerald-500/[0.08] to-white/[0.02] text-white font-semibold shadow-[inset_0_0_0_1px_rgba(52,211,153,0.26),0_6px_18px_-8px_rgba(0,0,0,0.7)]"
                    : "text-slate-300/90 hover:bg-white/[0.05] hover:text-white",
                  isNavigating && "opacity-80",
                )}
              >
                {/* Crisp left active accent bar */}
                {isHighlighted ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute top-1/2 -translate-y-1/2 rounded-full bg-gradient-to-b from-emerald-300 via-emerald-400 to-teal-400 shadow-[0_0_10px_rgba(52,211,153,0.85)]",
                      collapsed ? "left-0.5 h-4 w-[3px] lg:-left-1.5 lg:h-5" : "left-0.5 h-4 w-[3px]",
                    )}
                  />
                ) : null}

                <Icon
                  size={17}
                  strokeWidth={isHighlighted ? 2.15 : 1.85}
                  className={cn(
                    "shrink-0 transition-all duration-150 ease-out",
                    isHighlighted
                      ? "text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.45)]"
                      : "text-slate-400 group-hover:text-slate-100",
                    isNavigating && "animate-spin text-emerald-400",
                  )}
                />

                {/* Label (hidden on desktop when collapsed) */}
                <span
                  className={cn(
                    "truncate tracking-[-0.005em] transition-colors",
                    collapsed && "lg:hidden",
                  )}
                >
                  {item.label}
                </span>

                {/* Collapsed attention dot indicator */}
                {collapsed && hasAttentionDot ? (
                  <span
                    aria-hidden="true"
                    className="hidden lg:block absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-400 ring-2 ring-[#0b101b]"
                  />
                ) : null}

                {/* Expanded Badges */}
                {item.href === "/admin/orders" ? (
                  <span className={cn("ml-auto inline-flex items-center gap-1.5", collapsed && "lg:hidden")}>
                    {orderSummary.attention > 0 ? (
                      <span
                        className="relative flex h-2 w-2"
                        title={`${orderSummary.attention} đơn cần xử lý`}
                      >
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-400" />
                      </span>
                    ) : null}
                    <span
                      className={cn(
                        "inline-flex h-[19px] min-w-[22px] items-center justify-center rounded-md px-1.5 text-[11px] font-semibold leading-none tabular-nums transition-colors",
                        isHighlighted
                          ? "bg-emerald-400/20 text-emerald-200 ring-1 ring-inset ring-emerald-400/30"
                          : "bg-white/[0.07] text-slate-300 group-hover:bg-white/[0.12] group-hover:text-white",
                      )}
                    >
                      {orderSummary.total}
                    </span>
                  </span>
                ) : null}

                {item.href === "/admin/users" && initialCustomerSummary.pending > 0 ? (
                  <span
                    className={cn(
                      "ml-auto inline-flex h-[19px] min-w-[22px] items-center justify-center rounded-md bg-amber-400 px-1.5 text-[11px] font-bold leading-none tabular-nums text-[#2c1a03] shadow-[0_0_12px_rgba(251,191,36,0.35)]",
                      collapsed && "lg:hidden",
                    )}
                  >
                    {initialCustomerSummary.pending}
                  </span>
                ) : null}

                {item.href === "/admin/support" && initialSupportAttention > 0 ? (
                  <span
                    className={cn(
                      "ml-auto inline-flex h-[19px] min-w-[22px] items-center justify-center rounded-md bg-amber-400 px-1.5 text-[11px] font-bold leading-none tabular-nums text-[#2c1a03] shadow-[0_0_12px_rgba(251,191,36,0.35)]",
                      collapsed && "lg:hidden",
                    )}
                  >
                    {initialSupportAttention}
                  </span>
                ) : null}
              </Link>
            </div>
          );
        })}

        <div className="col-span-2 mt-2 flex items-center justify-between gap-3 border-t border-white/[0.08] pt-3 lg:hidden">
          <AdminThemeToggle />
          <AdminLogoutButton />
        </div>
      </nav>

      {/* Pinned Desktop Footer */}
      <div
        className={cn(
          "hidden shrink-0 border-t border-white/[0.07] lg:block",
          collapsed ? "p-2.5" : "p-3",
        )}
      >
        {collapsed ? (
          <div className="flex flex-col items-center gap-2">
            <AdminThemeToggle compact />
            <div
              onMouseEnter={(event) => showTooltip(event.currentTarget, email, ADMIN_ROLE_LABELS[role])}
              onMouseLeave={() => setTooltip(null)}
              className="relative grid h-9 w-9 place-items-center rounded-xl border border-white/[0.1] bg-gradient-to-br from-emerald-500/20 to-slate-800/80 text-xs font-bold text-emerald-200 select-none"
              title={`${email} · ${ADMIN_ROLE_LABELS[role]}`}
            >
              {avatarInitial}
              <span
                aria-hidden="true"
                className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#080c15]"
              />
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] px-2.5 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
            <div className="relative grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-emerald-400/25 bg-gradient-to-br from-emerald-500/20 to-slate-800/90 text-xs font-bold text-emerald-200 select-none">
              {avatarInitial}
              <span
                aria-hidden="true"
                className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-[#0c111e]"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] font-semibold text-slate-100" title={email}>
                {email}
              </p>
              <p className="mt-0.5 truncate text-[10px] font-semibold uppercase tracking-[0.1em] text-[#e6cfa8]/90">
                {ADMIN_ROLE_LABELS[role]}
              </p>
            </div>
            <AdminThemeToggle />
          </div>
        )}
      </div>

      {/* Non-clipping Floating Tooltip for Collapsed Rail */}
      {collapsed && tooltip ? (
        <div
          role="tooltip"
          style={{ top: `${tooltip.top}px` }}
          className="pointer-events-none hidden lg:flex absolute left-[calc(100%+10px)] z-[90] -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-lg border border-white/[0.12] bg-[#0f1626] px-2.5 py-1.5 text-xs font-semibold text-white shadow-[0_10px_30px_rgba(0,0,0,0.5)]"
        >
          <span>{tooltip.label}</span>
          {tooltip.meta ? (
            <span className="rounded bg-white/[0.09] px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
              {tooltip.meta}
            </span>
          ) : null}
        </div>
      ) : null}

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
