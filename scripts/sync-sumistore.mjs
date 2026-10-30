import "./provider-api-removed.mjs";
import { createDataClient } from "./postgres-data-client.mjs";
import { existsSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { selectCanonicalShopProduct, shopSellPrice } from "./pricing.mjs";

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
const sumistoreApiId =
  process.env.SUMISTORE_API_ID || process.env.SUMISTORE_API_KEY;
const sumistoreBaseUrl =
  process.env.SUMISTORE_API_BASE_URL || "https://sumistore.me";

if (!databaseUrl || !sumistoreApiId) {
  throw new Error(
    "Missing DATABASE_URL or SUMISTORE_API_ID",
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

  return `${slug || "san-pham"}-${fallbackId.toLowerCase()}`;
}

function toNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function pickProductId(product) {
  return String(
    product.id ??
      product.product_id ??
      product.external_product_id ??
      product.code ??
      "",
  );
}

function pickProductName(product, fallbackId) {
  return String(product.name ?? product.title ?? product.product_name ?? fallbackId);
}

function pickCostPrice(product) {
  return toNumber(
    product.base_price ??
      product.cost_price ??
      product.import_price ??
      product.regular_unit_price ??
      product.price,
  );
}

function pickSellPrice(product) {
  const price = toNumber(
    product.price ??
      product.sale_price ??
      product.sell_price ??
      product.base_price ??
      product.regular_unit_price,
  );

  return price > 0 ? price : pickCostPrice(product);
}

function isProductActive(product) {
  if (product.api_enabled === false || product.is_active === false) {
    return false;
  }

  if (product.status && String(product.status).toUpperCase() === "DISABLED") {
    return false;
  }

  return true;
}

function getProductsFromPayload(payload) {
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
  const url = new URL("/api/tele-products", sumistoreBaseUrl);
  const response = await fetch(url, {
    headers: {
      "X-Tele-API-ID": sumistoreApiId,
    },
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw new Error(`Sumistore API failed with HTTP ${response.status}`);
  }

  const payload = await response.json();
  const products = getProductsFromPayload(payload).filter((product) =>
    pickProductId(product),
  );

  if (products.length === 0) {
    throw new Error("Sumistore API returned no products");
  }

  const { data: provider, error: providerError } = await supabase
    .from("providers")
    .upsert(
      {
        name: "Sumistore",
        code: "SUMISTORE",
        type: "API",
        base_url: sumistoreBaseUrl,
        api_key_env_name: "SUMISTORE_API_ID",
        description: "Nguồn hàng thật từ API Đấu Kho hàng của shop.",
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
    const externalProductId = pickProductId(product);

    return {
      provider_id: provider.id,
      external_product_id: externalProductId,
      name: pickProductName(product, externalProductId),
      cost_price: pickCostPrice(product),
      raw_data: product,
      is_active: isProductActive(product),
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

  const currentExternalIds = providerProductRows.map((product) => product.external_product_id);
  const { data: staleProviderProducts, error: staleProviderError } = await supabase
    .from("provider_products")
    .update({ is_active: false })
    .eq("provider_id", provider.id)
    .notIn("external_product_id", currentExternalIds);

  if (staleProviderError) {
    throw staleProviderError;
  }

  if (staleProviderProducts.length > 0) {
    const { error: staleShopError } = await supabase
      .from("shop_products")
      .update({ is_active: false })
      .in("provider_product_id", staleProviderProducts.map((product) => product.id));

    if (staleShopError) {
      throw staleShopError;
    }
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
  const currentProviderProductIds = products
    .map((product) => providerProductByExternalId.get(pickProductId(product))?.id)
    .filter(Boolean);
  const { data: existingShopProducts, error: existingShopError } = await supabase
    .from("shop_products")
    .select("*")
    .in("provider_product_id", currentProviderProductIds);

  if (existingShopError) {
    throw existingShopError;
  }

  const shopProductsByProviderProduct = new Map();
  for (const shopProduct of existingShopProducts) {
    const rows = shopProductsByProviderProduct.get(shopProduct.provider_product_id) ?? [];
    rows.push(shopProduct);
    shopProductsByProviderProduct.set(shopProduct.provider_product_id, rows);
  }

  const shopProductRows = products
    .map((product) => {
      const externalProductId = pickProductId(product);
      const providerProduct = providerProductByExternalId.get(externalProductId);

      if (!providerProduct) {
        return null;
      }

      const existing = selectCanonicalShopProduct(shopProductsByProviderProduct.get(providerProduct.id));
      return {
        id: existing?.id ?? randomUUID(),
        provider_product_id: providerProduct.id,
        name: existing?.name ?? pickProductName(product, externalProductId),
        slug: existing?.slug ?? slugify(pickProductName(product, externalProductId), externalProductId),
        // Provider sync owns cost and stock. Admin storefront pricing remains stable.
        sell_price: existing?.sell_price ?? shopSellPrice(pickSellPrice(product)),
        description: existing?.description ?? (product.description ? String(product.description) : null),
        warranty_policy: existing?.warranty_policy ?? "Bảo hành theo chính sách hiện hành của shop.",
        support_level: existing?.support_level ?? "STANDARD",
        // Never undo an admin hide. Newly discovered products require review first.
        is_active: existing ? Boolean(existing.is_active) && isProductActive(product) : false,
      };
    })
    .filter(Boolean);

  const { error: shopProductError } = await supabase
    .from("shop_products")
    .upsert(shopProductRows, { onConflict: "id" });

  if (shopProductError) {
    throw shopProductError;
  }

  const syncStats = await supabase.finalizeProviderCatalog({
    providerId: provider.id,
    currentExternalIds,
  });

  const { error: revisionError } = await supabase
    .from("settings")
    .upsert(
      {
        key: "catalog_revision",
        value: {
          id: randomUUID(),
          provider: "SUMISTORE",
          synced_at: new Date().toISOString(),
        },
        description: "Public catalog change revision",
      },
      { onConflict: "key" },
    );

  if (revisionError) {
    throw revisionError;
  }

  console.log(
    `Synced ${providerProductRows.length} Sumistore products (${syncStats.stale} stale, ${syncStats.repriced} repriced).`,
  );
}

async function run() {
  try {
    await main();
  } finally {
    await supabase.end();
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
