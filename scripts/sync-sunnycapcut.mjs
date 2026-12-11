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
const sunnycapcutApiKey = process.env.SUNNYCAPCUT_API_KEY;
const sunnycapcutBaseUrl = (process.env.SUNNYCAPCUT_API_BASE_URL || "https://canboso.com")
  .replace(/\/+$/, "");

if (!databaseUrl || !sunnycapcutApiKey) {
  throw new Error(
    "Missing DATABASE_URL or SUNNYCAPCUT_API_KEY",
  );
}

const providerUrl = new URL(sunnycapcutBaseUrl);
if (providerUrl.protocol !== "https:" || providerUrl.hostname !== "canboso.com" || providerUrl.username || providerUrl.password) {
  throw new Error("Sunnycapcut base URL must use HTTPS on canboso.com");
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

  return `sunnycapcut-${slug || "san-pham"}-${String(fallbackId).toLowerCase()}`;
}

function toNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function pickProductId(product) {
  return String(
    product.productId ??
      product.product_id ??
      product._id ??
      product.id ??
      product.code ??
      "",
  );
}

function pickProductName(product, fallbackId) {
  return String(
    product.name ??
      product.product_name_raw ??
      product.product_name ??
      product.title ??
      fallbackId,
  );
}

function pickPrice(product) {
  return toNumber(
    product.price?.amount ??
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
  return Math.max(0, Math.floor(toNumber(
    product.availability?.available ??
      product.stats?.available ??
      product.available ??
      product.stock,
  )));
}

function purchaseRequirements(product) {
  return product.purchaseRequirements && typeof product.purchaseRequirements === "object"
    ? product.purchaseRequirements
    : {};
}

function requiresCustomerEmail(product) {
  const requirements = purchaseRequirements(product);
  return requirements.customerEmail === true || product.requiresCustomerEmail === true;
}

function requiresManualFulfillment(product) {
  const requirements = purchaseRequirements(product);
  return requirements.slotMonths === true || product.requiresSlotMonths === true
    || requirements.customerAccounts === true || product.productType === "upgrade_account";
}

function normalizeRawData(product) {
  return {
    ...product,
    category_name:
      product.productType === "slot" || product.isSlotProduct === true
        ? "Slot"
        : product.productType ?? product.category_name,
    api_enabled: true,
    fulfillment_type: requiresManualFulfillment(product) ? "MANUAL" : "API",
    stock: pickAvailable(product),
    wallet_currency: product.price?.currency,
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
  const url = new URL("/api/v2/telegram-buyer/products", sunnycapcutBaseUrl);
  url.searchParams.set("key", sunnycapcutApiKey);
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    const retryAfter = response.headers.get("retry-after");
    const retryNote = response.status === 429 && retryAfter
      ? `; retry after ${retryAfter}s`
      : "";
    throw new Error(`Sunnycapcut API failed with HTTP ${response.status}${retryNote}`);
  }

  const payload = await response.json();

  if (!payload.success) {
    throw new Error(payload.message || "Sunnycapcut API returned success=false");
  }

  const products = extractProducts(payload).filter((product) => pickProductId(product));

  if (products.length === 0) {
    throw new Error("Sunnycapcut API returned no products");
  }

  let { data: provider, error: providerError } = await supabase
    .from("providers")
    .select("*")
    .eq("code", "SUNNYCAPCUT")
    .single();

  if (providerError) {
    throw providerError;
  }

  if (!provider) {
    ({ data: provider, error: providerError } = await supabase
      .from("providers")
      .upsert(
        {
          name: "Sunnycapcut",
          code: "SUNNYCAPCUT",
          type: "API",
          base_url: sunnycapcutBaseUrl,
          api_key_env_name: "SUNNYCAPCUT_API_KEY",
          description: "Sunnycapcut dùng Buyer API v2, kết nối bằng khóa riêng.",
          is_active: true,
        },
        { onConflict: "code" },
      )
      .select("*")
      .single());

    if (providerError) {
      throw providerError;
    }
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
        fulfillment_mode: requiresManualFulfillment(product) ? "MANUAL" : "API",
        checkout_input_mode: requiresCustomerEmail(product) ? "EMAIL" : "NONE",
        is_active: isActive(product),
      };
    })
    .filter(Boolean);

  await supabase.syncShopProductsByProviderProductId(shopProductRows);

  const syncStats = await supabase.finalizeProviderCatalog({
    providerId: provider.id,
    currentExternalIds: providerProductRows.map((product) => product.external_product_id),
  });

  console.log(
    `Synced ${providerProductRows.length} Sunnycapcut products (${syncStats.stale} stale, ${syncStats.repriced} repriced).`,
  );
}

main().then(() => supabase.end()).catch(async (error) => {
  console.error((error instanceof Error ? error.message : "Sunnycapcut sync failed").replaceAll(sunnycapcutApiKey, "***"));
  await supabase.end();
  process.exit(1);
});
