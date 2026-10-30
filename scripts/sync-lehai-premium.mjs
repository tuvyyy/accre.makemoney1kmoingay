import "./provider-api-removed.mjs";
import { createDataClient } from "./postgres-data-client.mjs";
import { shopSellPrice, usdCostToVnd } from "./pricing.mjs";

const databaseUrl = process.env.DATABASE_URL;
const apiKey = process.env.LEHAI_PREMIUM_API_KEY;
const baseUrl = (process.env.LEHAI_PREMIUM_API_BASE_URL || "https://api.lehaipremium.me")
  .replace(/\/+$/, "");
const usdtToVnd = Number(process.env.LEHAI_PREMIUM_USDT_TO_VND || "26000");

if (!databaseUrl || !apiKey) {
  throw new Error("Missing DATABASE_URL or LEHAI_PREMIUM_API_KEY");
}
if (process.env.LEHAI_PREMIUM_API_ENABLED === "false") {
  throw new Error("LEHAI_PREMIUM_API_ENABLED=false");
}
const providerUrl = new URL(baseUrl);
if (providerUrl.protocol !== "https:" || providerUrl.hostname !== "api.lehaipremium.me") {
  throw new Error("LEHAI_PREMIUM_API_BASE_URL must use https://api.lehaipremium.me");
}

const db = createDataClient(databaseUrl);

function numeric(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function productId(product) {
  return String(product?._id ?? "").trim();
}

function productName(product, fallback) {
  return String(product?.product_name_raw ?? product?.product_name ?? fallback).trim();
}

function costPrice(product) {
  const vndPrice = numeric(product?.pricing);
  if (vndPrice > 0) return Math.round(vndPrice);

  const currency = String(product?.walletCurrency ?? "").toUpperCase();
  const walletPrice = numeric(product?.walletPricing);
  if (currency === "VND" && walletPrice > 0) return Math.round(walletPrice);

  const usdPrice = numeric(product?.usdPricing) || (currency === "USDT" ? walletPrice : 0);
  return usdCostToVnd(usdPrice, usdtToVnd);
}

function availableStock(product) {
  return Math.max(0, Math.floor(numeric(product?.stats?.available)));
}

function requiresManualFulfillment(product) {
  return product?.isSlotProduct === true || product?.requiresSlotMonths === true;
}

function slugify(value, id) {
  const slug = String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const safeId = String(id).toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return `${slug || "san-pham"}-lehai-premium-${safeId}`;
}

async function readJson(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(
      response.ok
        ? "LeHaiPremium returned a non-JSON response"
        : text || `LeHaiPremium HTTP ${response.status}`,
    );
  }
}

async function main() {
  const endpoint = new URL("/api/telegram-buyer/products", baseUrl);
  const response = await fetch(endpoint, {
    headers: {
      Accept: "application/json",
      "X-API-Key": apiKey,
    },
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await readJson(response);
  if (!response.ok || payload?.success !== true) {
    throw new Error(
      payload?.detail || payload?.errorCode || `LeHaiPremium HTTP ${response.status}`,
    );
  }

  const products = (Array.isArray(payload.products) ? payload.products : [])
    .filter((product) => productId(product) && productName(product, ""));
  if (products.length === 0) {
    throw new Error("LeHaiPremium returned no products");
  }

  const { data: provider, error: providerError } = await db
    .from("providers")
    .upsert({
      name: "LeHaiPremium",
      code: "LEHAI_PREMIUM",
      type: "API",
      base_url: baseUrl,
      api_key_env_name: "LEHAI_PREMIUM_API_KEY",
      description: "Official LeHai Premium Buyer API.",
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
      category_name: "LeHaiPremium",
      fulfillment_type: requiresManualFulfillment(product) ? "MANUAL" : "API",
      stock: availableStock(product),
      wallet_currency: product.walletCurrency ?? payload.walletCurrency ?? "VND",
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

  const providerProductIds = stored.map((product) => product.id);
  const { data: existingShopProducts, error: existingShopError } = await db
    .from("shop_products")
    .select("id,provider_product_id,slug,is_active,sell_price")
    .in("provider_product_id", providerProductIds);
  if (existingShopError) throw existingShopError;
  const shopByProviderProductId = new Map();
  for (const shopProduct of existingShopProducts) {
    const current = shopByProviderProductId.get(shopProduct.provider_product_id);
    if (!current || (!current.is_active && shopProduct.is_active)) {
      shopByProviderProductId.set(shopProduct.provider_product_id, shopProduct);
    }
  }

  const shopRows = products.map((product) => {
    const id = productId(product);
    const providerProduct = byExternalId.get(id);
    if (!providerProduct) return null;
    const name = productName(product, id);
    const description = String(
      product?.description_raw ?? product?.description ?? "",
    ).trim();

    return {
      provider_product_id: providerProduct.id,
      slug: shopByProviderProductId.get(providerProduct.id)?.slug ?? slugify(name, id),
      name,
      sell_price: shopSellPrice(costPrice(product)),
      description: description || null,
      warranty_policy: null,
      support_level: "STANDARD",
      is_active: false,
    };
  }).filter(Boolean);
  const { error: shopError } = await db
    .from("shop_products")
    .upsert(shopRows, { onConflict: "slug" });
  if (shopError) throw shopError;

  const { data: storedShopProducts, error: storedShopError } = await db
    .from("shop_products")
    .select("provider_product_id,is_active,sell_price")
    .in("provider_product_id", providerProductIds);
  if (storedShopError) throw storedShopError;

  const syncStats = await db.finalizeProviderCatalog({
    providerId: provider.id,
    currentExternalIds: providerRows.map((product) => product.external_product_id),
  });
  console.log(
    `Synced ${shopRows.length} products from LeHaiPremium (${storedShopProducts.filter((product) => product.is_active).length} visible, ${syncStats.stale} stale, ${syncStats.repriced} repriced).`,
  );
}

main().then(() => db.end()).catch(async (error) => {
  console.error(error instanceof Error ? error.message : "LeHaiPremium sync failed");
  await db.end();
  process.exit(1);
});
