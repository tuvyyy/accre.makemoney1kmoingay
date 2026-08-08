"use client";

import { UserRound } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export function VintageHeader({
  customer,
  productCount,
}: {
  customer: { email: string | null; name: string | null } | null;
  productCount: number;
}) {
  const customerLabel = customer?.name?.trim().split(/\s+/).at(-1) || "Tài khoản";
  const [hidden, setHidden] = useState(false);
  const lastScrollTop = useRef(0);
  const frameRequested = useRef(false);
  const scrollDirection = useRef<"down" | "up" | null>(null);
  const directionDistance = useRef(0);

  useEffect(() => {
    const scroller = document.getElementById("customer-content-scroller");
    if (!scroller) return;

    const updateVisibility = () => {
      const nextScrollTop = Math.max(scroller.scrollTop, 0);
      const delta = nextScrollTop - lastScrollTop.current;
      const nextDirection = delta > 0 ? "down" : "up";

      if (Math.abs(delta) > 0.5) {
        if (scrollDirection.current === nextDirection) {
          directionDistance.current += Math.abs(delta);
        } else {
          scrollDirection.current = nextDirection;
          directionDistance.current = Math.abs(delta);
        }
      }

      if (nextScrollTop < 28) {
        setHidden(false);
        directionDistance.current = 0;
      } else if (
        scrollDirection.current === "down" &&
        directionDistance.current > 16
      ) {
        setHidden(true);
        directionDistance.current = 0;
      } else if (
        scrollDirection.current === "up" &&
        directionDistance.current > 12
      ) {
        setHidden(false);
        directionDistance.current = 0;
      }

      lastScrollTop.current = nextScrollTop;
      frameRequested.current = false;
    };

    const onScroll = () => {
      if (frameRequested.current) return;
      frameRequested.current = true;
      window.requestAnimationFrame(updateVisibility);
    };

    lastScrollTop.current = scroller.scrollTop;
    scroller.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      scroller.removeEventListener("scroll", onScroll);
      frameRequested.current = false;
    };
  }, []);

  return (
    <header
      className={`vintage-header customerContainer${hidden ? " vintage-header--hidden" : ""}`}
    >
      <Link aria-label="Trang chủ acc re" className="vintage-header__brand" href="/">
        <span className="vintage-header__logo">
          <Image
            alt=""
            aria-hidden="true"
            height={64}
            priority
            src="/brand/acc-re-logo.png"
            width={64}
          />
        </span>
        <span className="vintage-header__brand-copy">
          <span className="vintage-header__mark">acc re</span>
          <span className="vintage-header__descriptor">Digital merchant archive</span>
        </span>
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
