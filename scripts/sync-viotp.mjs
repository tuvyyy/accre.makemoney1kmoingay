import "./provider-api-removed.mjs";
import { createDataClient } from "./postgres-data-client.mjs";
import { shopSellPrice } from "./pricing.mjs";

const databaseUrl = process.env.DATABASE_URL;
const apiToken = process.env.VIOTP_API_TOKEN;
const baseUrl = (process.env.VIOTP_API_BASE_URL || "https://api.viotp.com")
  .replace(/\/+$/, "");

if (!databaseUrl || !apiToken) {
  throw new Error("Missing DATABASE_URL or VIOTP_API_TOKEN");
}
if (process.env.VIOTP_API_ENABLED === "false") {
  throw new Error("VIOTP_API_ENABLED=false");
}
if (new URL(baseUrl).hostname !== "api.viotp.com") {
  throw new Error("VIOTP_API_BASE_URL must use api.viotp.com");
}

const db = createDataClient(databaseUrl);

function numeric(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function serviceId(service) {
  return String(service?.id ?? "").trim();
}

function serviceName(service) {
  return String(service?.name ?? "").trim();
}

function servicePrice(service) {
  return Math.max(0, Math.round(numeric(service?.price)));
}

function slugify(value, id) {
  const slug = String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "thue-sim-otp"}-viotp-vn-${id}`;
}

async function readJson(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(
      response.ok
        ? "VIOTP returned a non-JSON response"
        : text || `VIOTP HTTP ${response.status}`,
    );
  }
}

async function main() {
  const endpoint = new URL("/service/getv2", baseUrl);
  endpoint.searchParams.set("token", apiToken);
  endpoint.searchParams.set("country", "vn");
  const response = await fetch(endpoint, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await readJson(response);
  if (!response.ok || payload?.success !== true || Number(payload?.status_code) !== 200) {
    throw new Error(payload?.message || `VIOTP HTTP ${response.status}`);
  }

  const services = (Array.isArray(payload.data) ? payload.data : [])
    .filter((service) => serviceId(service) && serviceName(service))
    .filter((service) => !/zalo/i.test(serviceName(service)));
  if (services.length === 0) {
    throw new Error("VIOTP returned no supported Vietnam services");
  }

  const { data: provider, error: providerError } = await db
    .from("providers")
    .upsert({
      name: "VIOTP - SIM Việt Nam",
      code: "VIOTP",
      type: "API",
      base_url: baseUrl,
      api_key_env_name: "VIOTP_API_TOKEN",
      description: "Dịch vụ thuê SIM OTP Việt Nam. Không đồng bộ hoặc thuê số Lào.",
      is_active: true,
    }, { onConflict: "code" })
    .select("*")
    .single();
  if (providerError) throw providerError;

  const providerRows = services.map((service) => ({
    provider_id: provider.id,
    external_product_id: serviceId(service),
    name: `Thuê SIM ${serviceName(service)} - Việt Nam`,
    cost_price: servicePrice(service),
    raw_data: {
      ...service,
      api_enabled: true,
      category_name: "SIM OTP",
      country: "vn",
      country_iso: "VN",
      country_code: "84",
      fulfillment_type: "API",
      allowed_networks: [
        "MOBIFONE",
        "VINAPHONE",
        "VIETTEL",
        "VIETNAMOBILE",
        "ITELECOM",
        "WINTEL",
      ],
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

  const shopRows = services.map((service) => {
    const id = serviceId(service);
    const providerProduct = byExternalId.get(id);
    if (!providerProduct) return null;
    const name = `Thuê SIM ${serviceName(service)} - Việt Nam`;
    return {
      provider_product_id: providerProduct.id,
      slug: slugify(serviceName(service), id),
      name,
      sell_price: shopSellPrice(servicePrice(service)),
      description: `Nhận số điện thoại Việt Nam để lấy OTP ${serviceName(service)}. Hệ thống tự cập nhật mã khi VIOTP nhận được tin nhắn.`,
      warranty_policy: "Không bảo hành sau khi OTP đã được nhận",
      support_level: "SIM OTP",
      is_active: false,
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
    `Synced ${shopRows.length} Vietnam SIM services from VIOTP (${syncStats.stale} stale, ${syncStats.repriced} repriced).`,
  );
}

main().then(() => db.end()).catch(async (error) => {
  console.error(error instanceof Error ? error.message : "VIOTP sync failed");
  await db.end();
  process.exit(1);
});
