import type { Product } from "@/types";

export type StockLabel = { text: string; low: boolean };

const LOW_STOCK = 5;

/** "Đã bán 128" / "Đã bán 1,2k"; null when nothing sold yet (avoid "Đã bán 0"). */
export function soldLabel(sold: number | null | undefined): string | null {
  if (!sold || sold < 1) return null;
  if (sold >= 1000) {
    const value = (sold / 1000).toFixed(sold >= 10_000 ? 0 : 1).replace(".", ",").replace(/,0$/, "");
    return `Đã bán ${value}k`;
  }
  return `Đã bán ${sold}`;
}

/** Remaining stock, highlighted when low. Null when unknown or sold out. */
export function stockLabel(
  product: Pick<Product, "stock_known" | "stock_quantity" | "stock_status">,
): StockLabel | null {
  if (product.stock_status === "OUT_OF_STOCK" || product.stock_status === "DISABLED") return null;
  if (!product.stock_known || product.stock_quantity == null) return null;
  const quantity = Math.floor(product.stock_quantity);
  if (quantity <= 0) return null;
  if (quantity <= LOW_STOCK) return { text: `Chỉ còn ${quantity}`, low: true };
  return { text: quantity > 99 ? "Còn 99+" : `Còn ${quantity}`, low: false };
}
