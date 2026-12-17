import type { AdminProductListQuery, AdminProductListResult, Product } from "@/types/products";

function needsAttention(product: Product) {
  const isOwn = product.provider?.code?.toUpperCase() === "OWN_STORE";
  return product.is_active && (
    product.stock_status === "OUT_OF_STOCK"
    || product.stock_status === "DISABLED"
    || (!isOwn && product.cost_price_known === true && product.sell_price <= product.cost_price)
    || !product.provider
    || !product.provider_product
    || product.provider.is_active === false
    || product.provider_product.is_active === false
  );
}

export function filterAdminProducts(items: Product[], query: AdminProductListQuery, presorted = true): AdminProductListResult {
  const providerCode = query.providerCode?.toUpperCase() ?? null;
  const needle = query.query.trim().toLocaleLowerCase("vi");
  const base = items.filter((product) => {
    const code = product.provider?.code?.toUpperCase() ?? "";
    if (["HSOULZ", "QUAN_CANBOSO", "VH_CANBOSO", "API_B", "MANUAL"].includes(code)) return false;
    if (providerCode === "API_ONLY" && code === "OWN_STORE") return false;
    if (providerCode && providerCode !== "API_ONLY" && code !== providerCode) return false;
    if (!needle) return true;
    return [product.name, product.slug, product.external_product_id, product.provider_product?.name]
      .some((value) => value?.toLocaleLowerCase("vi").includes(needle));
  });
  const counts = {
    all: base.length,
    active: base.filter((product) => product.is_active).length,
    hidden: base.filter((product) => !product.is_active).length,
    outOfStock: base.filter((product) => product.stock_status === "OUT_OF_STOCK").length,
    attention: base.filter(needsAttention).length,
  };
  const recentThreshold = Date.now() - (7 * 24 * 60 * 60 * 1000);
  const filtered = base.filter((product) => {
    if (query.status === "ALL") return true;
    if (query.status === "ACTIVE") return product.is_active;
    if (query.status === "HIDDEN") return !product.is_active;
    if (query.status === "OUT_OF_STOCK") return product.stock_status === "OUT_OF_STOCK";
    if (query.status === "AVAILABLE") return product.stock_status === "AVAILABLE";
    if (query.status === "ATTENTION") return needsAttention(product);
    return Math.max(Date.parse(product.updated_at), Date.parse(product.provider_product?.updated_at ?? product.updated_at)) >= recentThreshold;
  });
  const sorted = presorted ? filtered : filtered.sort((left, right) => {
    if (query.view === "SOURCE") {
      return (left.provider_product?.name ?? left.name).localeCompare(right.provider_product?.name ?? right.name, "vi");
    }
    return Number(right.is_active) - Number(left.is_active)
      || Number(right.is_featured) - Number(left.is_featured)
      || left.name.localeCompare(right.name, "vi");
  });
  const page = Math.max(1, query.page);
  const pageSize = Math.max(1, query.pageSize);
  const start = (page - 1) * pageSize;
  return { items: sorted.slice(start, start + pageSize), page, pageSize, total: sorted.length, counts };
}
