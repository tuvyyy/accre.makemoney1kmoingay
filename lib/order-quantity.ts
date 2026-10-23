export const MAX_ORDER_QUANTITY = 10;

export function validOrderQuantity(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_ORDER_QUANTITY;
}

export function maxProductQuantity(product: {
  max_purchase_quantity?: number;
  stock_known?: boolean;
  stock_quantity?: number | null;
}) {
  const maximum = Math.min(MAX_ORDER_QUANTITY, product.max_purchase_quantity ?? MAX_ORDER_QUANTITY);
  return product.stock_known && product.stock_quantity != null
    ? Math.max(0, Math.min(maximum, Math.floor(product.stock_quantity)))
    : maximum;
}
