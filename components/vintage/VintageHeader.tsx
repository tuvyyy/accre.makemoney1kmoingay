"use client";

import { UserRound } from "lucide-react";
import Link from "next/link";

export function VintageHeader({
  customer,
  productCount,
}: {
  customer: { email: string | null; name: string | null } | null;
  productCount: number;
}) {
  const customerLabel = customer?.name?.trim().split(/\s+/).at(-1) || "Tài khoản";

  return (
    <header className="vintage-header customerContainer">
      <Link aria-label="Trang chủ acc re" className="vintage-header__brand" href="/">
        <span className="vintage-header__mark">acc re</span>
        <span className="vintage-header__descriptor">Digital merchant archive</span>
      </Link>

      <nav aria-label="Điều hướng cửa hàng" className="vintage-header__nav">
        <a className="vintage-header__link" href="#products">Sản phẩm</a>
        <a className="vintage-header__link" href="#lookup">Tra đơn</a>
        <a className="vintage-header__link" href="#support">Hỗ trợ</a>
        <span className="vintage-header__link vintage-mono">{productCount} mục</span>
        <Link className="vintage-header__account" href={customer ? "/account" : "/login"}>
          {customer ? <UserRound aria-hidden="true" size={14} /> : null}
          {customer ? customerLabel : "Đăng nhập"}
        </Link>
      </nav>
    </header>
  );
}
