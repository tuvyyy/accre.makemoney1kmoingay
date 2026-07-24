import { createDataClient } from "./postgres-data-client.mjs";
import { shopSellPrice } from "./pricing.mjs";

const databaseUrl = process.env.DATABASE_URL;
const apiKey = process.env.QUAN_CANBOSO_API_KEY;
const baseUrl = process.env.QUAN_CANBOSO_API_BASE_URL || "https://canboso.com";

if (!databaseUrl || !apiKey) throw new Error("Missing DATABASE_URL or QUAN_CANBOSO_API_KEY");
if (process.env.QUAN_CANBOSO_API_ENABLED === "false") throw new Error("QUAN_CANBOSO_API_ENABLED=false");

const db = createDataClient(databaseUrl);
const number = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
const productId = (product) => String(product.product_id ?? product._id ?? product.id ?? "");
const productName = (product, id) => String(product.product_name_raw ?? product.product_name ?? product.name ?? id);
const costPrice = (product) => number(product.walletPricing ?? product.pricing ?? product.price);
const available = (product) => number(product.stats?.available ?? product.available ?? product.stock);

function slugify(value, id) {
  const slug = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `${slug || "san-pham"}-quan-${id.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

function warranty(product) {
  const type = String(product.warrantyType ?? "").toLowerCase();
  const days = number(product.warrantyDays);
  if (/login/.test(type)) return "Bảo hành login";
  if (/full/.test(type)) return "Bảo hành full";
  if (days === 12) return "Bảo hành 12 ngày";
  if (days === 15) return "Bảo hành 15 ngày";
  return null;
}

async function main() {
  const endpoint = new URL("/api/telegram-buyer/products", baseUrl);
  endpoint.searchParams.set("key", apiKey);
  const response = await fetch(endpoint, { signal: AbortSignal.timeout(15_000) });
  const payload = await response.json();
  if (!response.ok || !payload.success) throw new Error(payload.message || `Kho Quân HTTP ${response.status}`);
  const products = (Array.isArray(payload.products) ? payload.products : []).filter((item) => productId(item));
  if (!products.length) throw new Error("Kho Quân returned no products");

  const { data: provider, error: providerError } = await db.from("providers").upsert({
    name: "Kho Quân", code: "QUAN_CANBOSO", type: "API", base_url: baseUrl,
    api_key_env_name: "QUAN_CANBOSO_API_KEY", description: "Buyer API riêng của kho Quân.", is_active: true,
  }, { onConflict: "code" }).select("*").single();
  if (providerError) throw providerError;

  const providerRows = products.map((product) => ({
    provider_id: provider.id,
    external_product_id: productId(product),
    name: productName(product, productId(product)),
    cost_price: costPrice(product),
    raw_data: { ...product, stock: available(product), fulfillment_type: "API" },
    is_active: product.hiddenInBotMenu !== true,
  }));
  const { error: providerProductsError } = await db.from("provider_products").upsert(providerRows, { onConflict: "provider_id,external_product_id" });
  if (providerProductsError) throw providerProductsError;

  const { data: stored, error: storedError } = await db.from("provider_products").select("*").eq("provider_id", provider.id);
  if (storedError) throw storedError;
  const byExternalId = new Map(stored.map((item) => [item.external_product_id, item]));
  const shopRows = products.map((product) => {
    const id = productId(product);
    const storedProduct = byExternalId.get(id);
    if (!storedProduct) return null;
    const name = productName(product, id);
    return {
      provider_product_id: storedProduct.id,
      slug: slugify(name, id),
      name,
      sell_price: shopSellPrice(costPrice(product)),
      description: product.description_raw ?? product.description ?? null,
      warranty_policy: warranty(product),
      support_level: "STANDARD",
      is_active: product.hiddenInBotMenu !== true,
    };
  }).filter(Boolean);
  const { error: shopError } = await db.from("shop_products").upsert(shopRows, { onConflict: "slug" });
  if (shopError) throw shopError;

  const currentSlugs = new Set(shopRows.map((item) => item.slug));
  const providerProductIds = stored.map((item) => item.id);
  const { data: existing, error: existingError } = await db.from("shop_products").select("id, slug, provider_product_id").in("provider_product_id", providerProductIds);
  if (existingError) throw existingError;
  const staleIds = existing.filter((item) => !currentSlugs.has(item.slug)).map((item) => item.id);
  if (staleIds.length) {
    const { error } = await db.from("shop_products").update({ is_active: false }).in("id", staleIds);
    if (error) throw error;
  }

  console.log(`Synced ${shopRows.length} products from Kho Quân.`);
  const syncStats = await db.finalizeProviderCatalog({
    providerId: provider.id,
    currentExternalIds: providerRows.map((product) => product.external_product_id),
  });
  console.log(`Catalog finalized (${syncStats.stale} stale, ${syncStats.repriced} repriced).`);
  await db.end();
}

main().catch(async (error) => { console.error(error); await db.end(); process.exit(1); });
