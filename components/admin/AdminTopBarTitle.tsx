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
  { prefix: "/admin/users", title: "TRUNG TÂM QUẢN LÝ NGƯỜI DÙNG" },
  { prefix: "/admin", exact: true, title: "TRUNG TÂM ĐIỀU HÀNH - DASHBOARD" },
];

export function AdminTopBarTitle({ compact = false }: { compact?: boolean }) {
  const pathname = usePathname();

  const matched = TAB_TITLES.find((item) =>
    item.exact ? pathname === item.prefix : pathname.startsWith(item.prefix),
  );

  const title = matched?.title ?? "TRUNG TÂM QUẢN TRỊ HỆ THỐNG";
  const mobileTitles: Record<string, string> = {
    "/admin": "Tổng quan",
    "/admin/orders": "Đơn hàng",
    "/admin/revenue": "Doanh thu",
    "/admin/fulfillment-jobs": "Giao hàng",
    "/admin/support": "Hỗ trợ & bảo hành",
    "/admin/otp": "Quản lý 2FA OTP",
    "/admin/products": "Sản phẩm",
    "/admin/payments": "Thanh toán",
    "/admin/balances": "Số dư ví",
    "/admin/providers": "Nguồn hàng / API",
    "/admin/vouchers": "Mã giảm giá",
    "/admin/activity": "Nhật ký",
    "/admin/telegram": "Telegram",
    "/admin/admins": "Phân quyền",
    "/admin/settings": "Cài đặt",
    "/admin/users": "Người dùng",
  };

  if (compact) return <h1 className="min-w-0 flex-1 truncate text-base font-bold text-white">{mobileTitles[matched?.prefix ?? ""] ?? "Quản trị"}</h1>;

  return (
    <div className="flex items-center gap-2 min-w-0 shrink-0">
      <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 truncate">
        {title}
      </h1>
    </div>
  );
}
