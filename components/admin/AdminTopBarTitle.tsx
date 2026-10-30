"use client";

import { usePathname } from "next/navigation";

const TAB_TITLES: Array<{ prefix: string; exact?: boolean; title: string }> = [
  { prefix: "/admin/orders", title: "TRUNG TÂM XỬ LÝ ĐƠN HÀNG" },
  { prefix: "/admin/revenue", title: "TRUNG TÂM DOANH THU TỔNG HỢP" },
  { prefix: "/admin/fulfillment-jobs", title: "TRUNG TÂM XỬ LÝ GIAO HÀNG" },
  { prefix: "/admin/support", title: "TRUNG TÂM HỖ TRỢ & BẢO HÀNH" },
  { prefix: "/admin/otp", title: "TRUNG TÂM QUẢN LÝ OTP 2FA" },
  { prefix: "/admin/products", title: "TRUNG TÂM QUẢN LÝ SẢN PHẨM" },
  { prefix: "/admin/payments", title: "TRUNG TÂM ĐỐI SOÁT THANH TOÁN" },
  { prefix: "/admin/balances", title: "TRUNG TÂM SỐ DƯ VÍ NGUỒN" },
  { prefix: "/admin/providers", title: "TRUNG TÂM NGUỒN HÀNG & API" },
  { prefix: "/admin/vouchers", title: "TRUNG TÂM VOUCHER & GIẢM GIÁ" },
  { prefix: "/admin/activity", title: "TRUNG TÂM NHẬT KÝ & THEO DÕI" },
  { prefix: "/admin/telegram", title: "TRUNG TÂM TELEGRAM BOT" },
  { prefix: "/admin/admins", title: "TRUNG TÂM PHÂN QUYỀN HỆ THỐNG" },
  { prefix: "/admin/settings", title: "TRUNG TÂM CÀI ĐẶT VẬN HÀNH" },
  { prefix: "/admin/users", title: "Người dùng" },
  { prefix: "/admin", exact: true, title: "TRUNG TÂM ĐIỀU HÀNH - DASHBOARD" },
];

export function AdminTopBarTitle() {
  const pathname = usePathname();

  const matched = TAB_TITLES.find((item) =>
    item.exact ? pathname === item.prefix : pathname.startsWith(item.prefix),
  );

  const title = matched?.title ?? "TRUNG TÂM QUẢN TRỊ HỆ THỐNG";

  return (
    <div className="flex items-center gap-2 min-w-0 shrink-0">
      <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 truncate">
        {title}
      </h1>
    </div>
  );
}
