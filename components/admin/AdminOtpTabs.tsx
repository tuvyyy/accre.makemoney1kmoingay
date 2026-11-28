"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { LayoutDashboard, KeyRound, ScrollText, ExternalLink, Users, FileSpreadsheet } from "lucide-react";
import { cn } from "@/lib/utils";

const tabs = [
  { href: "/admin/otp", label: "Bảng quản lý", icon: LayoutDashboard, exact: true },
  { href: "/admin/otp/google-sheet", label: "Sheet đồng bộ", icon: FileSpreadsheet, exact: false },
  { href: "/admin/otp/accounts", label: "Tài khoản", icon: KeyRound, exact: false },
  { href: "/admin/users", label: "Người dùng", icon: Users, exact: false },
  { href: "/admin/otp/logs", label: "Nhật ký", icon: ScrollText, exact: false },
];

export function AdminOtpTabs({ actions }: { actions?: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [pendingNav, setPendingNav] = useState<{ fromPathname: string; href: string } | null>(null);
  const navigatingHref = pendingNav && pendingNav.fromPathname === pathname ? pendingNav.href : null;

  const isActive = (href: string, exact?: boolean) => {
    if (exact) {
      return pathname === href;
    }
    return pathname === href || pathname.startsWith(href + "/");
  };

  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 sm:mb-4 sm:flex-col sm:items-stretch sm:gap-3 lg:flex-row lg:items-center">
      <select
        aria-label="Chuyển trang quản lý OTP"
        className="h-11 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-base font-semibold text-slate-800 sm:hidden"
        value={tabs.find(tab => isActive(tab.href, tab.exact) || tab.href === "/admin/otp" && pathname === "/admin/otp/sheet")?.href ?? "/admin/otp"}
        onChange={event => router.push(event.target.value)}
      >{tabs.map(tab => <option key={tab.href} value={tab.href}>{tab.label}</option>)}</select>
      <div className="hidden items-center gap-1 overflow-x-auto rounded-xl border border-slate-200/80 bg-slate-100/80 p-1 sm:flex">
        {tabs.map(tab => {
          const Icon = tab.icon;
          const active = isActive(tab.href, tab.exact) || tab.href === "/admin/otp" && pathname === "/admin/otp/sheet";
          const isNavigating = navigatingHref === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              onClick={() => {
                if (pathname !== tab.href) {
                  setPendingNav({ fromPathname: pathname, href: tab.href });
                }
              }}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold whitespace-nowrap transition cursor-pointer",
                active
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-white/60",
                isNavigating && "opacity-75",
              )}
            >
              <Icon
                className={cn(
                  "h-4 w-4",
                  isNavigating
                    ? "animate-spin text-emerald-600"
                    : active
                      ? "text-emerald-600"
                      : "text-slate-400",
                )}
              />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </div>

      <div className="flex shrink-0 items-center gap-2 [&>button]:min-h-11 sm:[&>button]:min-h-0">
        {actions}
        <Link
          href="/otp"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Mở trang khách"
          className="inline-flex h-11 w-11 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 transition shadow-2xs cursor-pointer sm:h-auto sm:w-auto sm:px-3 sm:py-1.5"
        >
          <span className="hidden sm:inline">Trang khách</span>
          <ExternalLink className="h-5 w-5 text-slate-500 sm:h-4 sm:w-4" />
        </Link>
      </div>
    </div>
  );
}
