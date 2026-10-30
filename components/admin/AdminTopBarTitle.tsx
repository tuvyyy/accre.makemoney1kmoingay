"use client";

import { usePathname } from "next/navigation";

const TAB_TITLES: Array<{ prefix: string; exact?: boolean; title: string }> = [
  { prefix: "/admin/users", title: "Người dùng" },
  { prefix: "/admin/orders", title: "Đơn hàng" },
  { prefix: "/admin/products", title: "Sản phẩm" },
  { prefix: "/admin/otp", title: "Quản lý 2FA OTP" },
  { prefix: "/admin/revenue", title: "Doanh thu" },
  { prefix: "/admin/payments", title: "Thanh toán" },
  { prefix: "/admin/fulfillment-jobs", title: "Xử lý giao hàng" },
  { prefix: "/admin/providers", title: "Nguồn hàng/API" },
  { prefix: "/admin/balances", title: "Số dư ví" },
  { prefix: "/admin/vouchers", title: "Mã giảm giá" },
  { prefix: "/admin/activity", title: "Nhật ký & Theo dõi" },
  { prefix: "/admin/telegram", title: "Telegram" },
  { prefix: "/admin/support", title: "Hỗ trợ & Bảo hành" },
  { prefix: "/admin/admins", title: "Phân quyền" },
  { prefix: "/admin/settings", title: "Cài đặt" },
  { prefix: "/admin", exact: true, title: "Dashboard" },
];

export function AdminTopBarTitle() {
  const pathname = usePathname();

  const matched = TAB_TITLES.find((item) =>
    item.exact ? pathname === item.prefix : pathname.startsWith(item.prefix),
  );

  const title = matched?.title ?? "Hệ thống quản trị";

  return (
    <div className="flex items-center gap-2 min-w-0 shrink-0">
      <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
        {title}
      </h1>
    </div>
  );
}

