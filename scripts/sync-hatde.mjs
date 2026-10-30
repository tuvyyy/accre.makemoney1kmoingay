import "./provider-api-removed.mjs";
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
const hatdeApiKey = process.env.HATDE_API_KEY;
const hatdeBaseUrl =
  process.env.HATDE_API_BASE_URL || "https://hatdeshop.store/openapi/v1";

if (!databaseUrl || !hatdeApiKey) {
  throw new Error(
    "Missing DATABASE_URL or HATDE_API_KEY",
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

function pickProductCode(product) {
  return String(
    product.product_code ??
      product.code ??
      product.api_product_id ??
      product.product_id ??
      product.id ??
      "",
  );
}

function pickProductName(product, fallbackId) {
  return String(product.name ?? product.title ?? product.product_name ?? fallbackId);
}

function pickPrice(product) {
  return toNumber(
    product.price ??
      product.sell_price ??
      product.cost_price ??
      product.base_price,
  );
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

  for (const key of ["data", "products", "items", "result"]) {
    if (Array.isArray(payload?.[key])) {
      return payload[key];
    }
  }

  return [];
}

async function main() {
  const url = new URL(`${hatdeBaseUrl.replace(/\/$/, "")}/products`);
  url.searchParams.set("include_out_of_stock", "1");
  const response = await fetch(url, {
    headers: {
      "X-API-Key": hatdeApiKey,
    },
  });

  if (!response.ok) {
    throw new Error(`HatDeShop API failed with HTTP ${response.status}`);
  }

  const payload = await response.json();
  const products = extractProducts(payload).filter((product) =>
    pickProductCode(product),
  );

  if (products.length === 0) {
    throw new Error("HatDeShop API returned no products");
  }

  const { data: provider, error: providerError } = await supabase
    .from("providers")
    .upsert(
      {
        name: "HatDeShop",
        code: "HATDE",
        type: "API",
        base_url: hatdeBaseUrl,
        api_key_env_name: "HATDE_API_KEY",
        description: "Nguồn hàng Kho riêng HatDeShop Open API.",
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
    const productCode = pickProductCode(product);

    return {
      provider_id: provider.id,
      external_product_id: productCode,
      name: pickProductName(product, productCode),
      cost_price: pickPrice(product),
      raw_data: product,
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
      const productCode = pickProductCode(product);
      const providerProduct = providerProductByExternalId.get(productCode);

      if (!providerProduct) {
        return null;
      }

      return {
        provider_product_id: providerProduct.id,
        name: pickProductName(product, productCode),
        slug: slugify(pickProductName(product, productCode), productCode),
        sell_price: shopSellPrice(pickPrice(product)),
        description: product.description ? String(product.description) : null,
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

  const syncStats = await supabase.finalizeProviderCatalog({
    providerId: provider.id,
    currentExternalIds: providerProductRows.map((product) => product.external_product_id),
  });

  console.log(
    `Synced ${providerProductRows.length} HatDe products (${syncStats.stale} stale, ${syncStats.repriced} repriced).`,
  );
}

main().then(() => supabase.end()).catch(async (error) => {
  console.error(error);
  await supabase.end();
  process.exit(1);
});
