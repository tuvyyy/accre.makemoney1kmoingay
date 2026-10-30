import "./provider-api-removed.mjs";
import { createDataClient } from "./postgres-data-client.mjs";
import { shopSellPrice } from "./pricing.mjs";

const databaseUrl = process.env.DATABASE_URL;
const apiKey = process.env.GPT_GIA_RE_API_KEY;
const baseUrl = (process.env.GPT_GIA_RE_API_BASE_URL || "https://telegram-shop-bot.giaixomdong.workers.dev/api/public/v1").replace(/\/+$/, "");

if (!databaseUrl || !apiKey) throw new Error("Missing DATABASE_URL or GPT_GIA_RE_API_KEY");
if (process.env.GPT_GIA_RE_API_ENABLED === "false") throw new Error("GPT_GIA_RE_API_ENABLED=false");

const db = createDataClient(databaseUrl);
const number = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
const productId = (product) => String(product.apiProductId ?? product.id ?? "");

function slugify(value, id) {
  const slug = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `${slug || "san-pham"}-gpt-gia-re-${id.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

async function main() {
  const response = await fetch(`${baseUrl}/products`, {
    headers: { "X-API-Key": apiKey, Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await response.json();
  if (!response.ok || !payload.success) throw new Error(payload.error || `GPT Giá Rẻ HTTP ${response.status}`);
  const products = (Array.isArray(payload.data) ? payload.data : []).filter((item) => productId(item));
  if (!products.length) throw new Error("GPT Giá Rẻ returned no products");

  const { data: provider, error: providerError } = await db.from("providers").upsert({
    name: "GPT Giá Rẻ", code: "GPT_GIA_RE", type: "API", base_url: baseUrl,
    api_key_env_name: "GPT_GIA_RE_API_KEY", description: "Public Buyer API của kho GPT Giá Rẻ.", is_active: true,
  }, { onConflict: "code" }).select("*").single();
  if (providerError) throw providerError;

  const providerRows = products.map((product) => ({
    provider_id: provider.id,
    external_product_id: productId(product),
    name: String(product.name ?? productId(product)),
    cost_price: number(product.price),
    raw_data: { ...product, stock: number(product.stock), category_name: product.category ?? null, fulfillment_type: "API" },
    is_active: product.inStock !== false,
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
    const name = String(product.name ?? id);
    return {
      provider_product_id: storedProduct.id,
      slug: slugify(name, id),
      name,
      sell_price: shopSellPrice(number(product.price)),
      description: product.description ?? null,
      warranty_policy: null,
      support_level: "STANDARD",
      is_active: product.inStock !== false,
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

  console.log(`Synced ${shopRows.length} products from GPT Giá Rẻ.`);
  const syncStats = await db.finalizeProviderCatalog({
    providerId: provider.id,
    currentExternalIds: providerRows.map((product) => product.external_product_id),
  });
  console.log(`Catalog finalized (${syncStats.stale} stale, ${syncStats.repriced} repriced).`);
  await db.end();
}

main().catch(async (error) => { console.error(error); await db.end(); process.exit(1); });
