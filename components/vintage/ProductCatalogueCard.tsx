"use client";

import { ArrowRight, Flag } from "lucide-react";
import Link from "next/link";
import { ProductArtwork } from "@/components/shop/ProductArtwork";
import { formatCurrency } from "@/lib/utils";
import { displayWarrantyPolicy } from "@/lib/warranty";
import type { Product } from "@/types";

export type VintageProductPresentation = Product & {
  brand: string;
  displayCategory: string;
  displayHue: string;
  displayNote: string;
  displayTag: string | null;
  originalPrice: number;
};

function getStatusLabel(product: Product) {
  if (product.stock_status === "OUT_OF_STOCK") return "Hết hàng";
  if (product.stock_status === "DISABLED") return "Tạm ngưng";
  if (product.stock_status === "CONTACT") return "Liên hệ";
  return "Còn hàng";
}

function getDeliveryLabel(product: Product) {
  if (product.stock_status === "CONTACT") return "Admin giao";
  return product.fulfillment_type === "API" ? "Tự động" : "Shop giao";
}

export function ProductCatalogueCard({
  onView,
  product,
}: {
  onView: (product: VintageProductPresentation) => void;
  product: VintageProductPresentation;
}) {
  const warranty = displayWarrantyPolicy(product.warranty_policy) || "Theo mô tả";
  const unavailable = product.stock_status === "OUT_OF_STOCK" || product.stock_status === "DISABLED";
  const discount = product.originalPrice > product.sell_price && product.originalPrice > 0
    ? Math.round(((product.originalPrice - product.sell_price) / product.originalPrice) * 100)
    : 0;

  function openProduct() {
    onView(product);
  }

  return (
    <article
      aria-label={`Xem chi tiết ${product.name}`}
      className={`vintage-product-card${unavailable ? " vintage-product-card--unavailable" : ""}`}
      onClick={openProduct}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openProduct();
        }
      }}
      role="button"
      style={{ "--warehouse-accent": product.warehouse_color ?? product.displayHue } as React.CSSProperties}
      tabIndex={0}
    >
      <div className="vintage-product-card__media">
        <ProductArtwork product={{ ...product, warehouse_color: product.displayHue }} tone="media" />
        <span className="vintage-product-card__badge">
          {product.is_featured ? <Flag aria-hidden="true" size={10} /> : null}
          {product.is_featured ? " Bán chạy" : product.displayTag || "Digital access"}
        </span>
      </div>

      <div className="vintage-product-card__body">
        <div className="vintage-product-card__eyebrow">{product.displayCategory}</div>
        <h3 className="vintage-product-card__title">{product.name}</h3>

        <dl className="vintage-product-card__facts">
          <div className="vintage-product-card__fact">
            <dt>Tình trạng</dt>
            <dd>{getStatusLabel(product)}</dd>
          </div>
          <div className="vintage-product-card__fact">
            <dt>Giao hàng</dt>
            <dd>{getDeliveryLabel(product)}</dd>
          </div>
          <div className="vintage-product-card__fact">
            <dt>Bảo hành</dt>
            <dd title={warranty}>{warranty}</dd>
          </div>
          <div className="vintage-product-card__fact">
            <dt>Thời hạn</dt>
            <dd title={product.displayNote}>{product.displayNote}</dd>
          </div>
        </dl>

        <div className="vintage-product-card__footer">
          <div>
            <div className="vintage-product-card__price">{formatCurrency(product.sell_price)}</div>
            <div className="vintage-product-card__compare">
              {product.originalPrice > 0 ? <s>{formatCurrency(product.originalPrice)}</s> : <span>Giá niêm yết</span>}
              {discount > 0 ? <span className="vintage-product-card__discount">-{discount}%</span> : null}
            </div>
          </div>

          <Link
            className={`vintage-product-card__cta${unavailable ? " vintage-product-card__cta--disabled" : ""}`}
            href={`/checkout/${product.slug}`}
            onClick={(event) => event.stopPropagation()}
          >
            {product.stock_status === "DISABLED" ? "Tạm ngưng" : product.stock_status === "OUT_OF_STOCK" ? "Hết" : "Mua"}
            <ArrowRight aria-hidden="true" size={14} />
          </Link>
        </div>
      </div>
    </article>
  );
}
