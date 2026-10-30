import "./provider-api-removed.mjs";
import { createDataClient } from "./postgres-data-client.mjs";
import { shopSellPrice } from "./pricing.mjs";

const databaseUrl = process.env.DATABASE_URL;
const apiKey = process.env.HIT_MEOW_API_KEY;
const baseUrl = (process.env.HIT_MEOW_API_BASE_URL || "https://canboso.com")
  .replace(/\/+$/, "");

if (!databaseUrl || !apiKey) {
  throw new Error("Missing DATABASE_URL or HIT_MEOW_API_KEY");
}
if (process.env.HIT_MEOW_API_ENABLED === "false") {
  throw new Error("HIT_MEOW_API_ENABLED=false");
}

const db = createDataClient(databaseUrl);

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function productId(product) {
  return String(product?._id ?? product?.product_id ?? "").trim();
}

function productName(product, fallback) {
  return String(
    product?.product_name_raw ?? product?.product_name ?? fallback,
  ).trim();
}

function costPrice(product) {
  return Math.max(
    0,
    Math.round(number(product?.walletPricing ?? product?.pricing)),
  );
}

function availableStock(product) {
  return Math.max(0, Math.floor(number(product?.stats?.available)));
}

function requiresManualFulfillment(product) {
  return product?.isSlotProduct === true ||
    product?.slotProductType === "slot" ||
    product?.requiresCustomerEmail === true ||
    product?.requiresSlotMonths === true;
}

function slugify(value, id) {
  const slug = String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return `${slug || "san-pham"}-hit-meow-${id.toLowerCase()}`;
}

async function readJson(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(
      response.ok
        ? "Hit Meow returned a non-JSON response"
        : text || `Hit Meow HTTP ${response.status}`,
    );
  }
}

async function main() {
  const endpoint = new URL("/api/v2/telegram-buyer/products", baseUrl);
  endpoint.searchParams.set("key", apiKey);
  const response = await fetch(endpoint, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await readJson(response);

  if (!response.ok || payload?.success !== true) {
    const retryAfter = response.headers.get("retry-after");
    const retryNote = response.status === 429 && retryAfter
      ? `; retry after ${retryAfter}s`
      : "";
    throw new Error(
      `${payload?.message || payload?.code || `Hit Meow HTTP ${response.status}`}${retryNote}`,
    );
  }

  const products = (Array.isArray(payload.products) ? payload.products : [])
    .filter((product) => productId(product));
  if (products.length === 0) {
    throw new Error("Hit Meow returned no products");
  }

  const { data: provider, error: providerError } = await db
    .from("providers")
    .upsert({
      name: "Hit Meow",
      code: "HIT_MEOW",
      type: "API",
      base_url: baseUrl,
      api_key_env_name: "HIT_MEOW_API_KEY",
      description: "Buyer API v2 của kho Hit Meow.",
      is_active: true,
    }, { onConflict: "code" })
    .select("*")
    .single();
  if (providerError) throw providerError;

  const providerRows = products.map((product) => ({
    provider_id: provider.id,
    external_product_id: productId(product),
    name: productName(product, productId(product)),
    cost_price: costPrice(product),
    raw_data: {
      ...product,
      api_enabled: true,
      category_name: product.slotProductType === "slot" ? "Slot" : null,
      fulfillment_type: requiresManualFulfillment(product) ? "MANUAL" : "API",
      stock: availableStock(product),
      wallet_currency: payload.walletCurrency ?? product.walletCurrency ?? "VND",
    },
    is_active: true,
  }));
  const { error: providerProductsError } = await db
    .from("provider_products")
    .upsert(providerRows, { onConflict: "provider_id,external_product_id" });
  if (providerProductsError) throw providerProductsError;

  const { data: stored, error: storedError } = await db
    .from("provider_products")
    .select("*")
    .eq("provider_id", provider.id);
  if (storedError) throw storedError;

  const byExternalId = new Map(
    stored.map((product) => [product.external_product_id, product]),
  );
  const shopRows = products.map((product) => {
    const id = productId(product);
    const providerProduct = byExternalId.get(id);
    if (!providerProduct) return null;
    const name = productName(product, id);

    return {
      provider_product_id: providerProduct.id,
      slug: slugify(name, id),
      name,
      sell_price: shopSellPrice(costPrice(product)),
      description:
        typeof product.description_raw === "string"
          ? product.description_raw
          : typeof product.description === "string"
            ? product.description
            : null,
      warranty_policy: null,
      support_level: "STANDARD",
      is_active: availableStock(product) > 0,
    };
  }).filter(Boolean);
  const { error: shopError } = await db
    .from("shop_products")
    .upsert(shopRows, { onConflict: "slug" });
  if (shopError) throw shopError;

  const syncStats = await db.finalizeProviderCatalog({
    providerId: provider.id,
    currentExternalIds: providerRows.map((product) => product.external_product_id),
  });

  console.log(
    `Synced ${shopRows.length} products from Hit Meow (${syncStats.stale} stale, ${syncStats.repriced} repriced).`,
  );
}

main().then(() => db.end()).catch(async (error) => {
  console.error(error instanceof Error ? error.message : "Hit Meow sync failed");
  await db.end();
  process.exit(1);
});
