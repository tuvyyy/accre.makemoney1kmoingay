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
}> = [
  { href: "/admin", label: "Dashboard", icon: Gauge, permission: "dashboard.read" },
  { href: "/admin/otp", label: "Quản lý 2FA OTP", icon: KeyRound, permission: "dashboard.read" },
  { href: "/admin/revenue", label: "Doanh thu", icon: BarChart3, permission: "finance.read" },
  { href: "/admin/orders", label: "Đơn hàng", icon: ReceiptText, permission: "orders.read" },
  { href: "/admin/users", label: "Người dùng", icon: Users, permission: "customers.read" },
  { href: "/admin/products", label: "Sản phẩm", icon: Boxes, permission: "catalog.read" },
  { href: "/admin/payments", label: "Thanh toán", icon: CreditCard, permission: "finance.read" },
  { href: "/admin/fulfillment-jobs", label: "Xử lý giao hàng", icon: ListChecks, permission: "fulfillment.read" },
  { href: "/admin/providers", label: "Nguồn hàng/API", icon: Plug, permission: "providers.read" },
  { href: "/admin/balances", label: "Số dư ví", icon: WalletCards, permission: "providers.read" },
  { href: "/admin/vouchers", label: "Mã giảm giá", icon: TicketPercent, permission: "marketing.read" },
  { href: "/admin/activity", label: "Nhật ký & Theo dõi", icon: Activity, permission: "audit.read" },
  { href: "/admin/telegram", label: "Telegram", icon: Send, permission: "marketing.read" },
  { href: "/admin/support", label: "Hỗ trợ & Bảo hành", icon: LifeBuoy, permission: "support.read" },
  { href: "/admin/admins", label: "Phân quyền", icon: ShieldCheck, permission: "admins.manage" },
  { href: "/admin/settings", label: "Cài đặt", icon: Settings, permission: "settings.read" },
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
  const [navigatingHref, setNavigatingHref] = useState<string | null>(null);
  const previousOrderTotal = useRef(initialOrderSummary.total);
  const canReadOrders = hasAdminPermission(role, "orders.read");
  const visibleNavigation = navigation.filter((item) => hasAdminPermission(role, item.permission));

  useEffect(() => {
    setNavigatingHref(null);
  }, [pathname]);

  useEffect(() => {
    if (!canReadOrders) return;
    let pollTimer: number | undefined;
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

    pollTimer = window.setInterval(checkSummary, 30_000);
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
    <aside className="sticky top-0 z-50 shrink-0 border-b border-slate-200 bg-ink text-white lg:flex lg:h-screen lg:w-72 lg:flex-col lg:self-start lg:overflow-y-auto lg:border-b-0 lg:border-r lg:border-slate-800">
      <div className="flex items-center justify-between gap-3 px-4 py-3 lg:block lg:px-6 lg:py-4">
        <div>
          <AccReLogo markClassName="h-10 w-10 text-[1.2rem] lg:h-12 lg:w-12 lg:text-[1.45rem]" tone="light" />
          <p className="mt-1 hidden text-xs font-semibold uppercase tracking-[0.24em] text-slate-400 lg:block">Admin system</p>
        </div>
        <div className="flex items-center gap-2 lg:hidden">
          <AdminThemeToggle />
          <button
            aria-controls="admin-navigation"
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? "Đóng menu quản trị" : "Mở menu quản trị"}
            className="grid h-10 w-10 place-items-center rounded-md border border-white/15 text-slate-100 hover:bg-white/10 cursor-pointer"
            onClick={() => setMobileMenuOpen((open) => !open)}
            type="button"
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      <nav
        className={cn(
          "max-h-[calc(100dvh-4.5rem)] grid-cols-2 gap-2 overflow-y-auto border-t border-white/10 px-3 py-3 lg:flex lg:max-h-none lg:flex-1 lg:flex-col lg:overflow-visible lg:border-0 lg:px-3 lg:pb-4 lg:pt-0",
          mobileMenuOpen ? "grid" : "hidden lg:flex",
        )}
        id="admin-navigation"
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a")) setMobileMenuOpen(false);
        }}
      >
        {visibleNavigation.map((item) => {
          const Icon = item.icon;
          const active = item.href === "/admin" ? pathname === item.href : pathname.startsWith(item.href);
          const isNavigating = navigatingHref === item.href;
          return (
            <Link
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex min-w-0 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-slate-200 transition hover:bg-white/10 hover:text-white lg:gap-3 cursor-pointer",
                active && "bg-white/10 text-white ring-1 ring-white/10",
                isNavigating && "opacity-75 bg-white/5",
              )}
              href={item.href}
              key={item.href}
              onClick={() => {
                if (pathname !== item.href) {
                  setNavigatingHref(item.href);
                }
              }}
            >
              <Icon size={17} className={cn(isNavigating && "animate-spin text-emerald-400")} />
              <span className="truncate">{item.label}</span>
              {item.href === "/admin/orders" ? (
                <span className="ml-auto inline-flex items-center gap-1.5">
                  {orderSummary.attention > 0 ? <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" title={`${orderSummary.attention} đơn cần xử lý`} /> : null}
                  <span className="min-w-6 rounded-full bg-white/10 px-2 py-0.5 text-center text-[11px] font-bold text-white">{orderSummary.total}</span>
                </span>
              ) : null}
              {item.href === "/admin/users" ? (
                <span className={cn(
                  "ml-auto min-w-6 rounded-full px-2 py-0.5 text-center text-[11px] font-bold",
                  initialCustomerSummary.pending > 0 ? "bg-amber-400 text-amber-950" : "bg-white/10 text-white",
                )}>{initialCustomerSummary.pending}</span>
              ) : null}
              {item.href === "/admin/support" && initialSupportAttention > 0 ? (
                <span className="ml-auto min-w-6 rounded-full bg-amber-400 px-2 py-0.5 text-center text-[11px] font-bold text-amber-950">{initialSupportAttention}</span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="hidden border-t border-white/10 px-6 py-4 lg:block">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-slate-200">{email}</p>
            <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{ADMIN_ROLE_LABELS[role]}</p>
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
