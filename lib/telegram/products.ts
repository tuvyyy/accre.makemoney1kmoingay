import "server-only";
import { getActiveProductsForTelegram, getProductBySlugForTelegram, getProductByIdForTelegram } from "@/lib/db";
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
    getActiveProducts: typeof getActiveProductsForTelegram;
    getProductBySlug: typeof getProductBySlugForTelegram;
    getProductById?: typeof getProductByIdForTelegram;
  } = { getActiveProducts: getActiveProductsForTelegram, getProductBySlug: getProductBySlugForTelegram, getProductById: getProductByIdForTelegram },
) {
  if (!identifier.startsWith("id_")) {
    const product = await dependencies.getProductBySlug(identifier);
    return product?.is_active && product.show_on_telegram === true ? product : null;
  }

  const productId = identifier.slice(3);
  if (!productId || Buffer.byteLength(productId, "utf8") > 53) return null;
  if (dependencies.getProductById) return dependencies.getProductById(productId);
  const products = await dependencies.getActiveProducts();
  const match = products.find((product) => product.id === productId);
  if (!match?.is_active || match.show_on_telegram !== true) return null;
  const product = await dependencies.getProductBySlug(match.slug);
  return product?.is_active && product.show_on_telegram === true ? product : null;
}

export function isTelegramProductPurchasable(product: Product) {
  return product.is_active
    && product.show_on_telegram === true
    && !["OUT_OF_STOCK", "DISABLED"].includes(product.stock_status.toUpperCase());
}
