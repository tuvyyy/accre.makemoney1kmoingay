"use client";

import {
  Activity,
  BarChart3,
  Boxes,
  CreditCard,
  Gauge,
  ListChecks,
  LifeBuoy,
  Plug,
  ReceiptText,
  Send,
  Settings,
  TicketPercent,
  Users,
  WalletCards,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { AccReLogo } from "@/components/brand/AccReLogo";
import { AdminThemeToggle } from "@/components/admin/AdminTheme";
import { cn } from "@/lib/utils";
import type { AdminCustomerSummary, AdminOrderSummary } from "@/types/admin";

const links = [
  { href: "/admin", label: "Dashboard", icon: Gauge },
  { href: "/admin/revenue", label: "Doanh thu", icon: BarChart3 },
  { href: "/admin/orders", label: "Đơn hàng", icon: ReceiptText },
  { href: "/admin/payments", label: "Thanh toán", icon: CreditCard },
  { href: "/admin/fulfillment-jobs", label: "Xử lý giao hàng", icon: ListChecks },
  { href: "/admin/providers", label: "Nguồn hàng/API", icon: Plug },
  { href: "/admin/balances", label: "Số dư ví", icon: WalletCards },
  { href: "/admin/vouchers", label: "Mã giảm giá", icon: TicketPercent },
  { href: "/admin/activity", label: "Nhật ký & Theo dõi", icon: Activity },
  { href: "/admin/telegram", label: "Telegram", icon: Send },
  { href: "/admin/support", label: "Hỗ trợ & Bảo hành", icon: LifeBuoy },
  { href: "/admin/settings", label: "Cài đặt", icon: Settings },
];

export function AdminSidebar({
  initialOrderSummary,
  initialCustomerSummary,
  initialSupportAttention,
}: {
  initialOrderSummary: AdminOrderSummary;
  initialCustomerSummary: AdminCustomerSummary;
  initialSupportAttention: number;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const productView = searchParams.get("view") === "source" ? "source" : "shop";
  const [orderSummary, setOrderSummary] = useState(initialOrderSummary);
  const [newOrderCount, setNewOrderCount] = useState(0);
  const previousOrderTotal = useRef(initialOrderSummary.total);

  useEffect(() => {
    let events: EventSource | null = null;
    let notificationTimer: number | undefined;
    const connectTimer = window.setTimeout(() => {
      events = new EventSource("/api/admin/orders/stream");
      events.onmessage = (event) => {
        try {
          const next = JSON.parse(event.data) as AdminOrderSummary;
          if (next.total > previousOrderTotal.current) {
            setNewOrderCount(next.total - previousOrderTotal.current);
            if (notificationTimer) window.clearTimeout(notificationTimer);
            notificationTimer = window.setTimeout(() => setNewOrderCount(0), 5000);
          }
          previousOrderTotal.current = next.total;
          setOrderSummary(next);
          window.dispatchEvent(new CustomEvent("admin-order-summary", { detail: next }));
        } catch {
          // Ignore malformed reconnect frames.
        }
      };
      events.onerror = () => undefined;
    }, 1_500);
    return () => {
      window.clearTimeout(connectTimer);
      events?.close();
      if (notificationTimer) window.clearTimeout(notificationTimer);
    };
  }, []);

  return (
    <aside className="shrink-0 border-b border-slate-200 bg-ink text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-72 lg:flex-col lg:self-start lg:overflow-y-auto lg:border-b-0 lg:border-r lg:border-slate-800">
      <div className="px-4 py-4 lg:px-6">
        <AccReLogo markClassName="h-12 w-12 text-[1.45rem]" tone="light" />
        <p className="mt-2 text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">
          Admin system
        </p>
      </div>
      <nav className="flex gap-2 overflow-x-auto px-4 pb-4 lg:flex-1 lg:flex-col lg:overflow-visible lg:px-3">
        {links.slice(0, 3).map((item) => {
          const Icon = item.icon;
          const active = item.href === "/admin" ? pathname === item.href : pathname.startsWith(item.href);

          return (
            <Link
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex min-w-max items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-slate-200 transition hover:bg-white/10 hover:text-white",
                active && "bg-white/10 text-white ring-1 ring-white/10",
              )}
              href={item.href}
              key={item.href}
            >
              <Icon size={17} />
              {item.label}
              {item.href === "/admin/orders" ? (
                <span className="ml-auto inline-flex items-center gap-1.5">
                  {orderSummary.attention > 0 ? <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" title={`${orderSummary.attention} đơn cần xử lý`} /> : null}
                  <span className="min-w-6 rounded-full bg-white/10 px-2 py-0.5 text-center text-[11px] font-bold text-white">{orderSummary.total}</span>
                </span>
              ) : null}
            </Link>
          );
        })}

        <Link
          aria-current={pathname.startsWith("/admin/users") ? "page" : undefined}
          className={cn(
            "inline-flex min-w-max items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-slate-200 transition hover:bg-white/10 hover:text-white",
            pathname.startsWith("/admin/users") && "bg-white/10 text-white ring-1 ring-white/10",
          )}
          href="/admin/users"
        >
          <Users size={17} />
          Người dùng
          <span className={cn(
            "ml-auto min-w-6 rounded-full px-2 py-0.5 text-center text-[11px] font-bold",
            initialCustomerSummary.pending > 0 ? "bg-amber-400 text-amber-950" : "bg-white/10 text-white",
          )}>
            {initialCustomerSummary.pending}
          </span>
        </Link>

        <Link
          className={cn(
            "inline-flex min-w-max items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-slate-200 transition hover:bg-white/10 hover:text-white lg:hidden",
            pathname.startsWith("/admin/products") && "bg-white/10 text-white ring-1 ring-white/10",
          )}
          href="/admin/products"
        >
          <Boxes size={17} />
          Sản phẩm
        </Link>

        <div className="hidden min-w-max lg:block lg:min-w-0">
          <div className="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-slate-200">
            <span className="inline-flex items-center gap-3">
              <Boxes size={17} />
              Sản phẩm
            </span>
          </div>
          <div className="mt-1 space-y-1 rounded-lg border border-white/10 bg-white/[0.04] p-1 lg:ml-7">
            <Link
              aria-current={pathname === "/admin/products" && productView === "shop" ? "page" : undefined}
              className={cn(
                "flex items-center rounded-md px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10 hover:text-white",
                pathname === "/admin/products" && productView === "shop" && "bg-white/15 text-white ring-1 ring-white/15",
              )}
              href="/admin/products"
              prefetch={false}
            >
              Danh sách
            </Link>
            <Link
              aria-current={pathname === "/admin/products" && productView === "source" ? "page" : undefined}
              className={cn(
                "flex items-center rounded-md px-3 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white",
                pathname === "/admin/products" && productView === "source" && "bg-white/15 text-white ring-1 ring-white/15",
              )}
              href="/admin/products?view=source"
              prefetch={false}
            >
              Thêm từ kho
            </Link>
          </div>
        </div>

        {links.slice(3).map((item) => {
          const Icon = item.icon;
          const active = pathname.startsWith(item.href);

          return (
            <Link
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex min-w-max items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-slate-200 transition hover:bg-white/10 hover:text-white",
                active && "bg-white/10 text-white ring-1 ring-white/10",
              )}
              href={item.href}
              key={item.href}
            >
              <Icon size={17} />
              {item.label}
              {item.href === "/admin/support" && initialSupportAttention > 0 ? (
                <span className="ml-auto min-w-6 rounded-full bg-amber-400 px-2 py-0.5 text-center text-[11px] font-bold text-amber-950">
                  {initialSupportAttention}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
      <div className="flex items-center justify-between border-t border-white/10 px-4 py-4 lg:px-6">
        <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">Giao diện</span>
        <AdminThemeToggle />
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
