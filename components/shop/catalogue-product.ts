import type { VintageProductPresentation } from "@/components/vintage/ProductCatalogueCard";
import { getShortDescription } from "@/lib/utils";
import type { Product } from "@/types";

function inferCategory(product: Product) {
  const text = `${product.name} ${product.category ?? ""}`.toLowerCase();
  const explicitCategory = product.category?.trim();
  const normalizedCategory = explicitCategory
    ?.normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const categoryIsWarehouse = Boolean(
    normalizedCategory &&
      (/^kho\b/.test(normalizedCategory) ||
        /(sumistore|hatde|canboso|blackhatworld|own_store)/.test(normalizedCategory)),
  );

  if (explicitCategory && !categoryIsWarehouse) return explicitCategory;
  if (text.includes("gpt") || text.includes("gemini") || text.includes("ai")) return "AI";
  if (text.includes("netflix") || text.includes("youtube")) return "Streaming";
  if (text.includes("capcut") || text.includes("canva") || text.includes("adobe")) return "Design";
  if (text.includes("mail") || text.includes("gmail") || text.includes("outlook")) return "Mail";
  if (text.includes("drive") || text.includes("cloud")) return "Cloud";
  return product.fulfillment_type === "API" ? "API" : "Digital";
}

function getProviderKey(product: Product) {
  return `${product.provider?.code ?? ""} ${product.provider?.name ?? ""} ${
    product.provider_product?.provider?.code ?? ""
  } ${product.provider_product?.provider?.name ?? ""}`.toLowerCase();
}

function getProductHue(product: Product) {
  const providerKey = getProviderKey(product);
  if (providerKey.includes("hatde")) return "#874b35";
  if (providerKey.includes("sumistore") || providerKey.includes("sumi")) return "#b99b6d";
  if (providerKey.includes("canboso")) return "#576450";
  if (providerKey.includes("blackhatworld") || providerKey.includes("bhw")) return "#4b4038";
  if (providerKey.includes("own") || providerKey.includes("của tôi")) return "#8c4037";
  return "#6d5c4b";
}

export function toDisplayProduct(product: Product): VintageProductPresentation {
  const displayCategory = inferCategory(product);
  const providerName = product.provider?.name ?? product.provider_product?.provider?.name;
  const originalPrice =
    product.compare_at_price && product.compare_at_price > product.sell_price
      ? product.compare_at_price
      : 0;

  return {
    ...product,
    brand:
      providerName ??
      product.external_product_id?.split("_").at(0)?.toUpperCase() ??
      displayCategory,
    displayCategory,
    displayHue: getProductHue(product),
    displayNote: getShortDescription(product),
    displayTag:
      product.stock_status === "OUT_OF_STOCK"
        ? "Hết hàng"
        : product.stock_status === "DISABLED"
          ? "Tạm ngưng"
          : product.stock_status === "CONTACT"
            ? "Giao sau"
            : product.fulfillment_type === "API"
              ? "Tự động"
              : null,
    originalPrice,
  };
}
