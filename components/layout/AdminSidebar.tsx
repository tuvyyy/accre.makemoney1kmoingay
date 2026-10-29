"use client";

import {
  Activity, BarChart3, Boxes, CreditCard, Gauge, KeyRound, LifeBuoy, ListChecks, Menu,
  Plug, ReceiptText, Send, Settings, ShieldCheck, TicketPercent, Users, WalletCards, X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AccReLogo } from "@/components/brand/AccReLogo";
import { AdminThemeToggle } from "@/components/admin/AdminTheme";
import {
  ADMIN_ROLE_LABELS, hasAdminPermission, type AdminPermission, type AdminRole,
} from "@/lib/auth/rbac";
import { cn } from "@/lib/utils";
import type { AdminCustomerSummary, AdminOrderSummary } from "@/types/admin";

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

export function AdminSidebar({
  role, email, initialOrderSummary, initialCustomerSummary, initialSupportAttention,
}: {
  role: AdminRole;
  email: string;
  initialOrderSummary: AdminOrderSummary;
  initialCustomerSummary: AdminCustomerSummary;
  initialSupportAttention: number;
}) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [orderSummary, setOrderSummary] = useState(initialOrderSummary);
  const [newOrderCount, setNewOrderCount] = useState(0);
  const [pendingNav, setPendingNav] = useState<{ fromPathname: string; href: string } | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const indicatorRef = useRef<HTMLSpanElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const previousOrderTotal = useRef(initialOrderSummary.total);
  const canReadOrders = hasAdminPermission(role, "orders.read");
  const visibleNavigation = navigation.filter((item) => hasAdminPermission(role, item.permission));
  const navigatingHref = pendingNav && pendingNav.fromPathname === pathname ? pendingNav.href : null;
  const activeItem = visibleNavigation.find((item) =>
    item.href === "/admin" ? pathname === item.href : pathname.startsWith(item.href),
  );
  const highlightedHref = navigatingHref ?? activeItem?.href ?? null;

  useEffect(() => {
    const updateIndicator = () => {
      const pill = indicatorRef.current;
      const targetEl = highlightedHref ? itemRefs.current[highlightedHref] : null;
      if (!pill) return;
      if (!targetEl) {
        pill.style.opacity = "0";
        return;
      }
      pill.style.height = `${targetEl.offsetHeight}px`;
      pill.style.transform = `translate3d(0, ${targetEl.offsetTop}px, 0)`;
      pill.style.opacity = "1";
    };

    updateIndicator();
    window.addEventListener("resize", updateIndicator);
    return () => window.removeEventListener("resize", updateIndicator);
  }, [highlightedHref, visibleNavigation.length]);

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

  const avatarInitial = (email.trim()[0] || "A").toUpperCase();

  return (
    <aside className="relative sticky top-0 z-50 shrink-0 border-b border-slate-800/80 bg-gradient-to-b from-[#0e1525] via-[#121b2e] to-[#0b111e] text-white shadow-[4px_0_32px_rgba(6,10,20,0.28)] lg:flex lg:h-screen lg:w-[276px] lg:flex-col lg:self-start lg:overflow-hidden lg:border-b-0 lg:border-r lg:border-white/[0.08]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-[radial-gradient(ellipse_at_top_left,rgba(213,176,120,0.12),transparent_70%)]"
      />

      <div className="relative flex items-center justify-between gap-3 px-4 py-3.5 lg:px-5 lg:pt-5 lg:pb-4">
        <Link
          href="/admin"
          className="group/brand inline-flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d5b078]/60"
        >
          <AccReLogo markClassName="h-10 w-10 text-[1.2rem] lg:h-11 lg:w-11 lg:text-[1.35rem]" tone="light" />
        </Link>
        <div className="flex items-center gap-2 lg:hidden">
          <AdminThemeToggle />
          <button
            aria-controls="admin-navigation"
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? "Đóng menu quản trị" : "Mở menu quản trị"}
            className="grid h-10 w-10 place-items-center rounded-lg border border-white/15 bg-white/[0.04] text-slate-100 transition hover:bg-white/10 active:scale-95 cursor-pointer"
            onClick={() => setMobileMenuOpen((open) => !open)}
            type="button"
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      <div className="hidden lg:block mx-5 mb-2 h-px bg-gradient-to-r from-white/[0.12] via-white/[0.06] to-transparent" />

      <nav
        ref={navRef}
        className={cn(
          "relative max-h-[calc(100dvh-4.5rem)] grid-cols-2 gap-1.5 overflow-y-auto border-t border-white/10 px-3 py-3 lg:flex lg:max-h-none lg:flex-1 lg:flex-col lg:gap-0.5 lg:overflow-y-auto lg:border-0 lg:px-3 lg:py-2 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.12)_transparent]",
          mobileMenuOpen ? "grid" : "hidden lg:flex",
        )}
        id="admin-navigation"
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a")) setMobileMenuOpen(false);
        }}
      >
        <span
          ref={indicatorRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 hidden rounded-xl border border-[#f3e9d6]/15 bg-gradient-to-r from-[#f3e9d6]/[0.13] via-white/[0.07] to-white/[0.03] opacity-0 shadow-[0_8px_24px_-6px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.12)] transition-[transform,height,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] lg:block"
        >
          <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-gradient-to-b from-[#f5ebdc] to-[#d5b078] shadow-[0_0_12px_rgba(213,176,120,0.85)]" />
        </span>

        {visibleNavigation.map((item, index) => {
          const Icon = item.icon;
          const active = item.href === "/admin" ? pathname === item.href : pathname.startsWith(item.href);
          const isNavigating = navigatingHref === item.href;
          const isHighlighted = highlightedHref === item.href;
          const prevSection = index > 0 ? visibleNavigation[index - 1]?.section : item.section;
          const showDivider = index > 0 && prevSection !== item.section;

          return (
            <div key={item.href} className="contents">
              {showDivider ? (
                <div
                  aria-hidden="true"
                  className="col-span-2 my-1 h-px bg-gradient-to-r from-transparent via-white/[0.07] to-transparent lg:mx-2 lg:my-1.5"
                />
              ) : null}
              <Link
                ref={(node) => {
                  itemRefs.current[item.href] = node;
                }}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group relative z-10 inline-flex min-w-0 items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13.5px] font-medium transition-all duration-200 cursor-pointer",
                  isHighlighted
                    ? "bg-white/[0.08] text-white font-semibold ring-1 ring-white/10 lg:bg-transparent lg:ring-0"
                    : "text-slate-300/90 hover:bg-white/[0.045] hover:text-white",
                  isNavigating && "opacity-85",
                )}
                href={item.href}
                onClick={() => {
                  if (pathname !== item.href) {
                    setPendingNav({ fromPathname: pathname, href: item.href });
                  }
                }}
              >
                <span
                  className={cn(
                    "grid h-7 w-7 shrink-0 place-items-center rounded-lg transition-all duration-200",
                    isHighlighted
                      ? "bg-[#f3e9d6]/15 text-[#f3e9d6] shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
                      : "text-slate-400 group-hover:scale-105 group-hover:bg-white/[0.07] group-hover:text-[#f3e9d6]",
                  )}
                >
                  <Icon
                    size={16}
                    className={cn(
                      "transition-transform duration-200",
                      isNavigating && "animate-spin text-emerald-400",
                    )}
                  />
                </span>
                <span className="truncate transition-transform duration-200 group-hover:translate-x-0.5">
                  {item.label}
                </span>
                {item.href === "/admin/orders" ? (
                  <span className="ml-auto inline-flex items-center gap-1.5 pl-1">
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
                        "min-w-6 rounded-full px-2 py-0.5 text-center text-[11px] font-bold tabular-nums transition-colors",
                        isHighlighted
                          ? "bg-white/15 text-white ring-1 ring-white/15"
                          : "bg-white/[0.07] text-slate-200 group-hover:bg-white/12",
                      )}
                    >
                      {orderSummary.total}
                    </span>
                  </span>
                ) : null}
                {item.href === "/admin/users" ? (
                  <span
                    className={cn(
                      "ml-auto min-w-6 rounded-full px-2 py-0.5 text-center text-[11px] font-bold tabular-nums transition-colors",
                      initialCustomerSummary.pending > 0
                        ? "bg-amber-400 text-amber-950 shadow-[0_0_12px_rgba(251,191,36,0.35)]"
                        : isHighlighted
                          ? "bg-white/15 text-white ring-1 ring-white/15"
                          : "bg-white/[0.07] text-slate-300",
                    )}
                  >
                    {initialCustomerSummary.pending}
                  </span>
                ) : null}
                {item.href === "/admin/support" && initialSupportAttention > 0 ? (
                  <span className="ml-auto min-w-6 rounded-full bg-amber-400 px-2 py-0.5 text-center text-[11px] font-bold tabular-nums text-amber-950 shadow-[0_0_12px_rgba(251,191,36,0.35)]">
                    {initialSupportAttention}
                  </span>
                ) : null}
              </Link>
            </div>
          );
        })}
      </nav>

      <div className="hidden p-3 lg:block">
        <div className="flex items-center justify-between gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#f3e9d6]/20 to-[#d5b078]/10 text-xs font-bold text-[#f3e9d6] ring-1 ring-[#f3e9d6]/25"
            >
              {avatarInitial}
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-100">{email}</p>
              <p className="mt-0.5 truncate text-[10px] font-semibold uppercase tracking-[0.14em] text-[#d5b078]/90">
                {ADMIN_ROLE_LABELS[role]}
              </p>
            </div>
          </div>
          <AdminThemeToggle />
        </div>
      </div>

      {newOrderCount > 0 ? (
        <div aria-live="polite" className="fixed right-4 top-4 z-[140] flex items-center gap-3 rounded-md border border-emerald-300 bg-white px-4 py-3 text-sm font-semibold text-emerald-800 shadow-xl">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-500" />
          Có {newOrderCount} đơn hàng mới
        </div>
      ) : null}
    </aside>
  );
}
