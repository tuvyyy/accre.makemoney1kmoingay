"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { LayoutDashboard, KeyRound, ScrollText, ExternalLink, Users } from "lucide-react";
import { cn } from "@/lib/utils";

const tabs = [
  { href: "/admin/otp", label: "Bảng quản lý", icon: LayoutDashboard, exact: true },
  { href: "/admin/otp/overview", label: "Tổng quan", icon: LayoutDashboard, exact: true },
  { href: "/admin/otp/accounts", label: "Tài khoản", icon: KeyRound, exact: false },
  { href: "/admin/users", label: "Người dùng", icon: Users, exact: false },
  { href: "/admin/otp/logs", label: "Nhật ký", icon: ScrollText, exact: false },
];

export function AdminOtpTabs({ actions }: { actions?: ReactNode }) {
  const pathname = usePathname();
  const [pendingNav, setPendingNav] = useState<{ fromPathname: string; href: string } | null>(null);
  const navigatingHref = pendingNav && pendingNav.fromPathname === pathname ? pendingNav.href : null;

  const isActive = (href: string, exact?: boolean) => {
    if (exact) {
      return pathname === href;
    }
    return pathname === href || pathname.startsWith(href + "/");
  };

  return (
    <div className="mb-5 flex flex-col gap-3 border-b border-slate-200 pb-3.5 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 pr-1">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-xs font-bold text-white shadow-2xs">
            2FA
          </span>
          <h1 className="text-lg font-bold tracking-tight text-slate-900">Quản lý OTP</h1>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-slate-200/80 bg-slate-100/80 p-1">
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
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition cursor-pointer",
                  active
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-white/60",
                  isNavigating && "opacity-75",
                )}
              >
                <Icon
                  className={cn(
                    "h-3.5 w-3.5",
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
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {actions}
        <Link
          href="/otp"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-2xs cursor-pointer"
        >
          <span>Trang khách</span>
          <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
        </Link>
      </div>
    </div>
  );
}
