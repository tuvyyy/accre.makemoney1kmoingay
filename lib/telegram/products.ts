import "server-only";
import { getActiveProducts, getProductBySlug } from "@/lib/db";
import type { Product } from "@/types/products";

export function telegramProductIdentifier(product: Pick<Product, "id" | "slug">) {
  const slugCallback = `product:${product.slug}`;
  if (Buffer.byteLength(slugCallback, "utf8") <= 64) return product.slug;

  const idIdentifier = `id_${product.id}`;
  if (Buffer.byteLength(`product:${idIdentifier}`, "utf8") > 64) {
    throw new Error("Product identifier cannot fit in Telegram callback_data");
  }
  return idIdentifier;
}

export async function resolveTelegramProduct(
  identifier: string,
  dependencies: {
    getActiveProducts: typeof getActiveProducts;
    getProductBySlug: typeof getProductBySlug;
  } = { getActiveProducts, getProductBySlug },
) {
  if (!identifier.startsWith("id_")) return dependencies.getProductBySlug(identifier);

  const productId = identifier.slice(3);
  if (!productId || Buffer.byteLength(productId, "utf8") > 53) return null;
  const products = await dependencies.getActiveProducts();
  const match = products.find((product) => product.id === productId);
  return match ? dependencies.getProductBySlug(match.slug) : null;
}

export function isTelegramProductPurchasable(product: Product) {
  return product.is_active
    && !["OUT_OF_STOCK", "DISABLED"].includes(product.stock_status.toUpperCase());
}
