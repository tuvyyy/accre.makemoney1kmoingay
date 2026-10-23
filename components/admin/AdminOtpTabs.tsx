"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, KeyRound, ScrollText, ExternalLink, Users } from "lucide-react";
import { cn } from "@/lib/utils";

const tabs = [
  { href: "/admin/otp", label: "Tổng quan", icon: LayoutDashboard, exact: true },
  { href: "/admin/otp/accounts", label: "Danh sách Accounts", icon: KeyRound, exact: false },
  { href: "/admin/otp/customers", label: "Khách, gói & thiết bị", icon: Users, exact: false },
  { href: "/admin/otp/logs", label: "Nhật ký cấp OTP", icon: ScrollText, exact: false },
];

import { useState, useEffect } from "react";

export function AdminOtpTabs() {
  const pathname = usePathname();
  const [navigatingHref, setNavigatingHref] = useState<string | null>(null);

  useEffect(() => {
    setNavigatingHref(null);
  }, [pathname]);

  const isActive = (href: string, exact?: boolean) => {
    if (exact) {
      return pathname === href;
    }
    return pathname === href || pathname.startsWith(href + "/");
  };

  return (
    <div className="space-y-4 mb-6">
      {/* Top Banner / Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-emerald-600 text-white font-bold text-xs">
              2FA
            </span>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Quản trị Hệ thống OTP 2FA</h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Quản lý tài khoản kho, bảo mật mã hóa TOTP AES-256-GCM và theo dõi lịch sử cấp mã cho khách hàng.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/otp"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition cursor-pointer"
          >
            <span>Trang khách lấy OTP</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 pb-px">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = isActive(tab.href, tab.exact);
          const isNavigating = navigatingHref === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              onClick={() => {
                if (pathname !== tab.href) {
                  setNavigatingHref(tab.href);
                }
              }}
              className={cn(
                "inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-t-lg transition whitespace-nowrap border-b-2 -mb-px cursor-pointer",
                active
                  ? "border-emerald-600 text-emerald-700 bg-emerald-50/50"
                  : "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100",
                isNavigating && "opacity-75 bg-slate-100/80"
              )}
            >
              <Icon className={cn("w-4 h-4", isNavigating ? "animate-spin text-emerald-600" : active ? "text-emerald-600" : "text-slate-400")} />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
