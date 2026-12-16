"use client";

import { ChevronRight, PanelsTopLeft } from "lucide-react";
import { usePathname } from "next/navigation";
import styles from "./workspace.module.css";

const titles: Record<string, string> = {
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

export function AdminTopBarTitle({ compact = false }: { compact?: boolean }) {
  const pathname = usePathname();
  const title = titles[pathname.split("/").slice(0, 3).join("/")] ?? "Quản trị";
  return <h1 className={styles.title}>
    {!compact && <><PanelsTopLeft size={17} /><span>Quản trị</span><ChevronRight size={14} /></>}
    {title}
  </h1>;
}
