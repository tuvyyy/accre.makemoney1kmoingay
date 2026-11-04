import type { Product } from "@/types/products";

export function productProviderCode(product: Product) {
  return product.provider?.code ?? product.provider_product?.provider?.code ?? "UNKNOWN";
}

export function productProviderName(product: Product) {
  return product.provider?.name ?? product.provider_product?.provider?.name ?? "Không rõ nguồn";
}

export function hasKnownProductCost(product: Product | null | undefined) {
  return Boolean(product && product.cost_price_known !== false && product.cost_price != null);
}

export function productStockText(product: Product) {
  if (typeof product.stock_quantity === "number" && Number.isFinite(product.stock_quantity)) {
    return new Intl.NumberFormat("vi-VN").format(product.stock_quantity);
  }
  if (product.stock_known === false || product.stock_status === "UNKNOWN") return "—";
  if (product.stock_status === "AVAILABLE") return "Còn hàng";
  if (product.stock_status === "OUT_OF_STOCK") return "Hết hàng";
  if (product.stock_status === "DISABLED") return "Đã khóa";
  return product.stock_status;
}

export function productAttentionReason(product: Product) {
  if (!product.is_active) return null;
  const isOwn = productProviderCode(product).toUpperCase() === "OWN_STORE";
  if (product.stock_status === "OUT_OF_STOCK") {
    return isOwn ? "Kho tài khoản đã hết hàng nhưng sản phẩm đang bật bán" : "Nguồn hết hàng nhưng shop đang bán";
  }
  if (product.stock_status === "DISABLED") return "Sản phẩm nguồn đã bị khóa";
  if (!isOwn && product.cost_price_known === true && product.sell_price <= product.cost_price) return "Giá bán không cao hơn giá vốn";
  if (!product.provider) return "Không tìm thấy nguồn hàng";
  if (!product.provider_product) return "Mapping sản phẩm nguồn bị thiếu";
  if (product.provider.is_active === false) return "Nguồn hàng đang tắt";
  if (product.provider_product.is_active === false) return "Sản phẩm nguồn không còn hoạt động";
  return null;
}

export function readProductRawValue(raw: unknown, paths: string[][]) {
  for (const path of paths) {
    let current: unknown = raw;
    for (const key of path) {
      if (!current || typeof current !== "object" || Array.isArray(current)) {
        current = undefined;
        break;
      }
      current = (current as Record<string, unknown>)[key];
    }
    if (typeof current === "string" && current.trim()) return current.trim();
    if (typeof current === "number" || typeof current === "boolean") return String(current);
  }
  return null;
}
