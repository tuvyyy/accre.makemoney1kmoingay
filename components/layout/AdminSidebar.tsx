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
import { AdminTopBarTitle } from "@/components/admin/AdminTopBarTitle";
import { AdminMobileSearch } from "@/components/admin/AdminMobileSearch";
import { AdminLogoutButton } from "@/components/admin/AdminLogoutButton";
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
  const previousOrderTotal = useRef(initialOrderSummary.total);
  const canReadOrders = hasAdminPermission(role, "orders.read");
  const visibleNavigation = navigation.filter((item) => hasAdminPermission(role, item.permission));
  const navigatingHref = pendingNav && pendingNav.fromPathname === pathname ? pendingNav.href : null;
  const activeItem = visibleNavigation.find((item) =>
    item.href === "/admin" ? pathname === item.href : pathname.startsWith(item.href),
  );
  const highlightedHref = navigatingHref ?? activeItem?.href ?? null;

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

  return (
    <aside className="relative sticky top-0 z-50 shrink-0 border-b border-slate-800/80 bg-[radial-gradient(120%_60%_at_0%_0%,rgba(56,189,248,0.07),transparent_55%),radial-gradient(90%_50%_at_100%_100%,rgba(213,176,120,0.07),transparent_55%),linear-gradient(180deg,#0d1424_0%,#11192c_52%,#0b101d_100%)] text-white shadow-[4px_0_32px_rgba(4,8,18,0.35)] lg:flex lg:h-screen lg:w-72 lg:flex-col lg:self-start lg:overflow-y-auto lg:border-b-0 lg:border-r lg:border-white/[0.08]">
      <div className="flex h-14 items-center justify-between gap-2 px-3 lg:h-auto lg:gap-3 lg:px-5 lg:pt-5 lg:pb-3.5">
        <Link
          href="/admin"
          className="group/brand hidden items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 lg:inline-flex"
        >
          <AccReLogo markClassName="h-10 w-10 text-[1.2rem] lg:h-11 lg:w-11 lg:text-[1.35rem]" tone="light" />
        </Link>
        <div className="flex min-w-0 flex-1 items-center gap-2 lg:hidden"><AdminTopBarTitle compact /></div>
        <div className="flex shrink-0 items-center gap-1 lg:hidden">
          <AdminMobileSearch />
          <button
            aria-controls="admin-navigation"
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? "Đóng menu quản trị" : "Mở menu quản trị"}
            className="grid h-11 w-11 place-items-center rounded-lg border border-white/15 bg-white/[0.04] text-slate-100 transition hover:bg-white/10 active:scale-95 cursor-pointer"
            onClick={() => setMobileMenuOpen((open) => !open)}
            type="button"
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      <div className="hidden lg:block mx-5 mb-1.5 h-px bg-gradient-to-r from-transparent via-white/[0.1] to-transparent" />

      <nav
        className={cn(
          "absolute inset-x-0 top-full max-h-[calc(100dvh-3.5rem)] grid-cols-2 gap-1.5 overflow-y-auto border-t border-white/10 bg-[#11192c] px-3 py-3 shadow-xl lg:static lg:flex lg:max-h-none lg:flex-1 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:border-0 lg:bg-transparent lg:px-3.5 lg:pb-2 lg:pt-1 lg:shadow-none",
          mobileMenuOpen ? "grid" : "hidden lg:flex",
        )}
        id="admin-navigation"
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
          const hasBadge =
            item.href === "/admin/orders" ||
            item.href === "/admin/users" ||
            (item.href === "/admin/support" && initialSupportAttention > 0);

          return (
            <div key={item.href} className="contents">
              {showDivider ? (
                <div
                  aria-hidden="true"
                  className="col-span-2 my-1 h-px bg-gradient-to-r from-transparent via-white/[0.07] to-transparent lg:mx-2 lg:my-1"
                />
              ) : null}
              <Link
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group relative flex h-10 lg:h-9 min-w-0 items-center gap-3 rounded-xl px-3.5 text-[13.5px] font-medium leading-none transition-all duration-200 ease-out cursor-pointer",
                  isHighlighted
                    ? "bg-gradient-to-r from-white/[0.14] via-white/[0.09] to-white/[0.05] text-white font-semibold ring-1 ring-inset ring-white/[0.15] shadow-[0_6px_20px_-4px_rgba(0,0,0,0.45),inset_0_1px_0_0_rgba(255,255,255,0.2)]"
                    : "text-slate-300/90 hover:bg-white/[0.055] hover:text-white hover:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]",
                  isNavigating && "opacity-80",
                )}
                href={item.href}
                onClick={() => {
                  if (pathname !== item.href) {
                    setPendingNav({ fromPathname: pathname, href: item.href });
                  }
                }}
              >
                <Icon
                  size={17}
                  className={cn(
                    "shrink-0 transition-all duration-200 ease-out group-hover:scale-110",
                    isHighlighted
                      ? "text-[#f3e9d6] drop-shadow-[0_0_8px_rgba(243,233,214,0.4)]"
                      : "text-slate-400 group-hover:text-[#f3e9d6]",
                    isNavigating && "animate-spin text-emerald-400",
                  )}
                />
                <span className="truncate transition-transform duration-200 ease-out group-hover:translate-x-0.5">
                  {item.label}
                </span>
                {item.href === "/admin/orders" ? (
                  <span className="ml-auto inline-flex items-center gap-1.5">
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
                        "inline-flex h-5 min-w-6 items-center justify-center rounded-full px-2 text-[11px] font-bold leading-none tabular-nums transition-colors",
                        isHighlighted
                          ? "bg-white/20 text-white ring-1 ring-inset ring-white/20"
                          : "bg-white/[0.08] text-slate-200 group-hover:bg-white/15",
                      )}
                    >
                      {orderSummary.total}
                    </span>
                  </span>
                ) : null}
                {item.href === "/admin/users" ? (
                  <span
                    className={cn(
                      "ml-auto inline-flex h-5 min-w-6 items-center justify-center rounded-full px-2 text-[11px] font-bold leading-none tabular-nums transition-colors",
                      initialCustomerSummary.pending > 0
                        ? "bg-amber-400 text-amber-950 shadow-[0_0_12px_rgba(251,191,36,0.35)]"
                        : isHighlighted
                          ? "bg-white/20 text-white ring-1 ring-inset ring-white/20"
                          : "bg-white/[0.08] text-slate-300 group-hover:bg-white/15",
                    )}
                  >
                    {initialCustomerSummary.pending}
                  </span>
                ) : null}
                {item.href === "/admin/support" && initialSupportAttention > 0 ? (
                  <span className="ml-auto inline-flex h-5 min-w-6 items-center justify-center rounded-full bg-amber-400 px-2 text-[11px] font-bold leading-none tabular-nums text-amber-950 shadow-[0_0_12px_rgba(251,191,36,0.35)]">
                    {initialSupportAttention}
                  </span>
                ) : null}
                {!hasBadge && isHighlighted ? (
                  <span
                    aria-hidden="true"
                    className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-[#f3e9d6] shadow-[0_0_8px_rgba(243,233,214,0.85)]"
                  />
                ) : null}
              </Link>
            </div>
          );
        })}
        <div className="col-span-2 mt-2 flex items-center justify-between gap-3 border-t border-white/10 pt-3 lg:hidden">
          <AdminThemeToggle />
          <AdminLogoutButton />
        </div>
      </nav>

      <div className="hidden p-3.5 lg:block">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.035] px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-slate-100">{email}</p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#e6cfa8]">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
              {ADMIN_ROLE_LABELS[role]}
            </p>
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
