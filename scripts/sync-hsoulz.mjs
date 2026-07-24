import { createDataClient } from "./postgres-data-client.mjs";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { shopSellPrice } from "./pricing.mjs";

const envPath = path.join(process.cwd(), ".env.local");

if (existsSync(envPath)) {
  const lines = readFileSync(envPath, "utf8").split(/\r?\n/);

  for (const line of lines) {
    const match = line.match(/^\s*([^#=]+)=(.*)$/);

    if (match && !process.env[match[1].trim()]) {
      process.env[match[1].trim()] = match[2].trim();
    }
  }
}

const databaseUrl = process.env.DATABASE_URL;
const hsoulzApiBaseUrl = process.env.HSOULZ_API_BASE_URL;
const hsoulzApiKey = process.env.HSOULZ_API_KEY;
const hsoulzApiEnabled = process.env.HSOULZ_API_ENABLED !== "false";

if (!databaseUrl || !hsoulzApiBaseUrl || !hsoulzApiKey) {
  throw new Error(
    "Missing DATABASE_URL, HSOULZ_API_BASE_URL, or HSOULZ_API_KEY",
  );
}

if (!hsoulzApiEnabled) {
  throw new Error("HSOULZ_API_ENABLED=false, bỏ qua sync Hsoulz");
}

if (/^https?:\/\/t\.me\//i.test(hsoulzApiBaseUrl.trim())) {
  throw new Error(
    "HSOULZ_API_BASE_URL cannot be a Telegram bot link. Ask Hsoulz for an API base URL like https://domain.com",
  );
}

const supabase = createDataClient(databaseUrl);

function slugify(value, fallbackId) {
  const slug = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return `${slug || "san-pham"}-${String(fallbackId).toLowerCase()}`;
}

function toNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function pickProductId(product) {
  return String(product.product_id ?? product._id ?? product.id ?? product.code ?? "");
}

function pickProductName(product, fallbackId) {
  return String(
    product.product_name_raw ??
      product.product_name ??
      product.name ??
      product.title ??
      fallbackId,
  );
}

function pickPrice(product) {
  return toNumber(
    product.walletPricing ??
      product.pricing ??
      product.price ??
      product.sell_price,
  );
}

function pickDescription(product) {
  return product.description_raw ?? product.description ?? null;
}

function pickAvailable(product) {
  return toNumber(product.stats?.available ?? product.available ?? product.stock);
}

function normalizeRawData(product) {
  return {
    ...product,
    category_name:
      product.isSlotProduct === true
        ? "Slot"
        : product.requiresCustomerEmail || product.requiresSlotMonths
          ? "Subscription"
          : product.category_name,
    stock: pickAvailable(product),
  };
}

function isActive(product) {
  if (product.is_active === false || product.api_enabled === false) {
    return false;
  }

  return true;
}

function extractProducts(payload) {
  if (Array.isArray(payload)) {
    return payload;
  }

  for (const key of ["products", "data", "items", "result"]) {
    if (Array.isArray(payload?.[key])) {
      return payload[key];
    }
  }

  return [];
}

async function main() {
  const url = new URL("/api/telegram-buyer/products", hsoulzApiBaseUrl);
  url.searchParams.set("key", hsoulzApiKey);
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Hsoulz API failed with HTTP ${response.status}`);
  }

  const payload = await response.json();

  if (!payload.success) {
    throw new Error(payload.message || "Hsoulz API returned success=false");
  }

  const products = extractProducts(payload).filter((product) => pickProductId(product));

  if (products.length === 0) {
    throw new Error("Hsoulz API returned no products");
  }

  const { data: provider, error: providerError } = await supabase
    .from("providers")
    .upsert(
      {
        name: "Hsoulz AIShopbot",
        code: "HSOULZ",
        type: "API",
        base_url: hsoulzApiBaseUrl,
        api_key_env_name: "HSOULZ_API_KEY",
        description: "Nguồn hàng Hsoulz AIShopbot Buyer API.",
        is_active: true,
      },
      { onConflict: "code" },
    )
    .select("*")
    .single();

  if (providerError) {
    throw providerError;
  }

  const providerProductRows = products.map((product) => {
    const productId = pickProductId(product);
    const rawData = normalizeRawData(product);

    return {
      provider_id: provider.id,
      external_product_id: productId,
      name: pickProductName(product, productId),
      cost_price: pickPrice(product),
      raw_data: rawData,
      is_active: isActive(product),
    };
  });

  const { error: providerProductError } = await supabase
    .from("provider_products")
    .upsert(providerProductRows, {
      onConflict: "provider_id,external_product_id",
    });

  if (providerProductError) {
    throw providerProductError;
  }

  const { data: providerProducts, error: selectError } = await supabase
    .from("provider_products")
    .select("*")
    .eq("provider_id", provider.id);

  if (selectError) {
    throw selectError;
  }

  const providerProductByExternalId = new Map(
    providerProducts.map((item) => [item.external_product_id, item]),
  );
  const shopProductRows = products
    .map((product) => {
      const productId = pickProductId(product);
      const providerProduct = providerProductByExternalId.get(productId);

      if (!providerProduct) {
        return null;
      }

      const name = pickProductName(product, productId);

      return {
        provider_product_id: providerProduct.id,
        name,
        slug: slugify(name, productId),
        sell_price: shopSellPrice(pickPrice(product)),
        description: pickDescription(product),
        warranty_policy: "Bảo hành theo chính sách hiện hành của shop.",
        support_level: "STANDARD",
        is_active: isActive(product),
      };
    })
    .filter(Boolean);

  const { error: shopProductError } = await supabase
    .from("shop_products")
    .upsert(shopProductRows, { onConflict: "slug" });

  if (shopProductError) {
    throw shopProductError;
  }

  const providerProductIds = providerProducts.map((item) => item.id);
  const currentSlugs = new Set(shopProductRows.map((item) => item.slug));
  const { data: existingShopProducts, error: existingShopProductsError } =
    await supabase
      .from("shop_products")
      .select("id, slug, provider_product_id")
      .in("provider_product_id", providerProductIds);

  if (existingShopProductsError) {
    throw existingShopProductsError;
  }

  const staleShopProductIds = (existingShopProducts ?? [])
    .filter((item) => !currentSlugs.has(item.slug))
    .map((item) => item.id);

  if (staleShopProductIds.length > 0) {
    const { error: staleUpdateError } = await supabase
      .from("shop_products")
      .update({ is_active: false })
      .in("id", staleShopProductIds);

    if (staleUpdateError) {
      throw staleUpdateError;
    }
  }

  const syncStats = await supabase.finalizeProviderCatalog({
    providerId: provider.id,
    currentExternalIds: providerProductRows.map((product) => product.external_product_id),
  });

  console.log(
    `Synced ${providerProductRows.length} Hsoulz products (${syncStats.stale} stale, ${syncStats.repriced} repriced).`,
  );
}

main().then(() => supabase.end()).catch(async (error) => {
  console.error(error);
  await supabase.end();
  process.exit(1);
});
