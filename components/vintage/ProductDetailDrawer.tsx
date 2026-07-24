"use client";

import { ArrowRight, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ProductArtwork } from "@/components/shop/ProductArtwork";
import type { VintageProductPresentation } from "@/components/vintage/ProductCatalogueCard";
import { formatCurrency } from "@/lib/utils";
import { displayWarrantyPolicy } from "@/lib/warranty";

function getStatus(product: VintageProductPresentation) {
  if (product.stock_status === "OUT_OF_STOCK") return { label: "Hết hàng", danger: true };
  if (product.stock_status === "DISABLED") return { label: "Tạm ngưng", danger: true };
  if (product.stock_status === "CONTACT") return { label: "Admin xử lý", danger: false };
  return { label: "Còn hàng", danger: false };
}

export function ProductDetailDrawer({
  onClose,
  product,
}: {
  onClose: () => void;
  product: VintageProductPresentation | null;
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!product) return;

    const previousActiveElement = document.activeElement as HTMLElement | null;
    const scroller = document.getElementById("customer-content-scroller");
    const previousScrollerOverflow = scroller?.style.overflow;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    if (scroller) scroller.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    window.requestAnimationFrame(() => closeButtonRef.current?.focus());

    return () => {
      if (scroller) scroller.style.overflow = previousScrollerOverflow ?? "";
      window.removeEventListener("keydown", onKeyDown);
      previousActiveElement?.focus();
    };
  }, [onClose, product]);

  if (!product || typeof document === "undefined") return null;

  const warranty = displayWarrantyPolicy(product.warranty_policy) || "Theo mô tả sản phẩm";
  const status = getStatus(product);
  const unavailable = product.stock_status === "OUT_OF_STOCK" || product.stock_status === "DISABLED";
  const delivery = product.stock_status === "CONTACT"
    ? "Admin chuẩn bị và giao sau"
    : product.fulfillment_type === "API"
      ? "Giao tự động sau thanh toán"
      : "Shop xử lý sau thanh toán";

  return createPortal(
    <>
      <button
        aria-label="Đóng chi tiết sản phẩm"
        className="vintage-drawer-backdrop"
        onClick={onClose}
        tabIndex={-1}
        type="button"
      />
      <div className="vintage-drawer-layer">
        <aside
          aria-label={`Chi tiết ${product.name}`}
          aria-modal="true"
          className="vintage-drawer"
          role="dialog"
        >
          <div className="vintage-drawer__media">
            <ProductArtwork product={{ ...product, warehouse_color: product.displayHue }} />
            <div className="vintage-drawer__media-copy">
              <div className="vintage-drawer__category">{product.displayCategory}</div>
              <h2 className="vintage-drawer__product-title">{product.name}</h2>
            </div>
          </div>

          <div className="vintage-drawer__content">
            <button
              aria-label="Đóng chi tiết sản phẩm"
              className="vintage-drawer__close"
              onClick={onClose}
              ref={closeButtonRef}
              type="button"
            >
              <X aria-hidden="true" size={18} />
            </button>

            <div className="vintage-drawer__status">
              <span className={`vintage-pill ${status.danger ? "vintage-pill--danger" : "vintage-pill--success"}`}>
                {status.label}
              </span>
              <span className="vintage-pill">Digital access</span>
              {product.is_featured ? <span className="vintage-pill">Bán chạy</span> : null}
            </div>

            <section className="vintage-drawer__section">
              <div className="vintage-drawer__label">Mô tả sản phẩm</div>
              <p className="vintage-drawer__description">
                {product.description?.trim() || product.displayNote}
              </p>
            </section>

            <section className="vintage-drawer__section">
              <div className="vintage-drawer__label">Thông tin đơn hàng</div>
              <div className="vintage-drawer__facts">
                <div className="vintage-drawer__fact">
                  <span>Số lượng</span>
                  <strong>01 sản phẩm</strong>
                </div>
                <div className="vintage-drawer__fact">
                  <span>Bảo hành</span>
                  <strong>{warranty}</strong>
                </div>
                <div className="vintage-drawer__fact">
                  <span>Phương thức giao</span>
                  <strong>{delivery}</strong>
                </div>
                <div className="vintage-drawer__fact">
                  <span>Hỗ trợ</span>
                  <strong>{product.support_level && product.support_level !== "STANDARD" ? product.support_level : "Hỗ trợ sau mua"}</strong>
                </div>
              </div>
            </section>

            <div className="vintage-drawer__purchase">
              <div>
                <div className="vintage-drawer__label">Giá thanh toán</div>
                <div className="vintage-drawer__price">{formatCurrency(product.sell_price)}</div>
              </div>

              {unavailable ? (
                <span className="vintage-drawer__buy" aria-disabled="true">
                  {product.stock_status === "DISABLED" ? "Đang tạm ngưng" : "Đã hết hàng"}
                </span>
              ) : (
                <Link className="vintage-drawer__buy" href={`/checkout/${product.slug}`}>
                  Mua ngay <ArrowRight aria-hidden="true" size={17} />
                </Link>
              )}
            </div>
          </div>
        </aside>
      </div>
    </>,
    document.body,
  );
}
