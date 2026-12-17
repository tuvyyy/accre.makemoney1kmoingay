"use client";

import {
  EnvelopeProductCard,
  type EnvelopeProduct,
} from "@/components/products/EnvelopeProductCard";
import { resolveProductArtwork } from "@/components/shop/ProductArtwork";
import { ProductPurchaseButton } from "@/components/shop/ProductPurchaseButton";
import { displayWarrantyPolicy, shortTerm } from "@/lib/warranty";
import { soldLabel, stockLabel } from "@/lib/product-stats";
import type { Product } from "@/types";

export type VintageProductPresentation = Product & {
  brand: string;
  displayCategory: string;
  displayHue: string;
  displayNote: string;
  displayTag: string | null;
  originalPrice: number;
};

function getDeliveryLabel(product: Product) {
  if (product.stock_status === "CONTACT") return "Admin giao";
  return product.fulfillment_type === "API" ? "Giao tự động" : "Shop giao";
}

function getDurationLabel(product: VintageProductPresentation) {
  if (product.warranty_terms?.usage) return shortTerm(product.warranty_terms.usage);
  const source = product.name
    .replace(/\b(bảo hành|warranty)\b.*$/iu, "")
    .trim();
  const match = source.match(
    /(\d+(?:[.,]\d+)?)\s*(giờ|hour|hours|h|ngày|day|days|d|tháng|thang|month|months|năm|nam|year|years)(?=\s|$|[),./+\-])/iu,
  );

  if (!match) return undefined;

  const amount = match[1].replace(",", ".");
  const unit = match[2].toLocaleLowerCase("vi-VN");
  if (["giờ", "hour", "hours", "h"].includes(unit)) return `${amount} giờ`;
  if (["ngày", "day", "days", "d"].includes(unit)) return `${amount} ngày`;
  if (["tháng", "thang", "month", "months"].includes(unit)) {
    return `${amount} tháng`;
  }
  return `${amount} năm`;
}

export function getEnvelopeStatus(product: Product): EnvelopeProduct["status"] {
  if (
    product.stock_status === "OUT_OF_STOCK" ||
    product.stock_status === "DISABLED"
  ) {
    return "unavailable";
  }
  if (product.stock_status === "CONTACT") return "contact";
  return "available";
}

function getCategoryTag(category: string) {
  const normalized = category.toLocaleLowerCase("vi-VN");
  if (normalized.includes("mail")) return "DIGITAL MAIL";
  if (normalized.includes("ai")) return "AI SERVICE";
  if (normalized.includes("design")) return "DESIGN TOOL";
  return "DIGITAL ACCESS";
}

export function ProductCatalogueCard({
  attention = false,
  onView,
  product,
}: {
  attention?: boolean;
  onView: (product: VintageProductPresentation) => void;
  product: VintageProductPresentation;
}) {
  const artwork = resolveProductArtwork(product);
  const warranty = displayWarrantyPolicy(product.warranty_policy);

  return (
    <EnvelopeProductCard
      compactOnMobile
      attention={attention}
      onOpen={() => onView(product)}
      renderBuy={({ children, className }) => (
        <ProductPurchaseButton
          checkoutInputMode={product.checkout_input_mode}
          className={className}
          productSlug={product.slug}
          source="catalogue_card"
        >
          {children}
        </ProductPurchaseButton>
      )}
      product={{
        id: product.id,
        name: product.name,
        category: product.displayCategory,
        duration: getDurationLabel(product),
        price: product.sell_price,
        image: artwork.src,
        imageKind: artwork.kind,
        status: getEnvelopeStatus(product),
        warranty: warranty || undefined,
        delivery: getDeliveryLabel(product),
        featured: Boolean(product.is_featured),
        tag: getCategoryTag(product.displayCategory),
        sold: soldLabel(product.sold_count),
        stock: stockLabel(product),
      }}
    />
  );
}
