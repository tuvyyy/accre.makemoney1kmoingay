import { createDataClient } from "./postgres-data-client.mjs";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { shopSellPrice } from "./pricing.mjs";
import { createRoboticvnCatalogRequest, downloadRoboticvnCatalog } from "./roboticvn-catalog.mjs";

const envPath = path.join(process.cwd(), ".env.local");
if (existsSync(envPath)) for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const match = line.match(/^\s*([^#=]+)=(.*)$/);
  if (match && !process.env[match[1].trim()]) process.env[match[1].trim()] = match[2].trim();
}
const databaseUrl = process.env.DATABASE_URL;
const apiKey = process.env.ROBOTICVN_API_KEY;
const baseUrl = process.env.ROBOTICVN_API_BASE_URL || "https://api.roboticvn.com";
if (!databaseUrl || !apiKey) throw new Error("Missing DATABASE_URL or ROBOTICVN_API_KEY");
const request = createRoboticvnCatalogRequest(apiKey, baseUrl);
const db = createDataClient(databaseUrl);
const checked = result => { if (result.error) throw result.error; return result.data; };

async function main() {
  const rows = await downloadRoboticvnCatalog(request);
  // Preserve existing provider visibility/kill switch; registration is insert-only.
  let provider = checked(await db.from("providers").select("*").eq("code", "ROBOTICVN").single());
  if (!provider) provider = checked(await db.from("providers").upsert({ name: "RoboticVN", code: "ROBOTICVN", type: "API", base_url: baseUrl, api_key_env_name: "ROBOTICVN_API_KEY", description: "RoboticVN API v2", is_active: true }, { onConflict: "code" }).select("*").single());
  checked(await db.from("provider_products").upsert(rows.map(({ description: _description, ...row }) => { void _description; return { ...row, provider_id: provider.id }; }), { onConflict: "provider_id,external_product_id" }));
  const products = checked(await db.from("provider_products").select("*").eq("provider_id", provider.id));
  const byExternalId = new Map(products.map(item => [item.external_product_id, item]));
  const shopRows = rows.map(row => ({ provider_product_id: byExternalId.get(row.external_product_id).id,
    name: row.name, slug: `roboticvn-${row.raw_data.variant_id.toLowerCase()}`, sell_price: shopSellPrice(row.cost_price),
    description: row.description, warranty_policy: "Bảo hành theo chính sách hiện hành của shop.", support_level: "STANDARD", fulfillment_mode: "API", checkout_input_mode: "NONE", is_active: false }));
  // The shared data client also preserves all locally curated visibility flags
  // on updates, and forces newly imported products to await admin approval.
  checked(await db.from("shop_products").upsert(shopRows, { onConflict: "slug" }));
  const stats = await db.finalizeProviderCatalog({ providerId: provider.id, currentExternalIds: rows.map(row => row.external_product_id) });
  console.log(`Synced ${rows.length} RoboticVN variants (${stats.stale} stale, ${stats.repriced} repriced).`);
}
main().then(() => db.end()).catch(async (error) => {
  // Do not serialize errors from HTTP/SQL libraries: they may contain credentials.
  const safeDetail = error instanceof Error && /^(?:Invalid RoboticVN|RoboticVN (?:catalog|product|response|returned)|Incomplete RoboticVN|Duplicate RoboticVN|Empty RoboticVN)/.test(error.message)
    ? error.message.replaceAll(apiKey, "***").slice(0, 160)
    : typeof error?.code === "string" && /^[A-Z0-9]{5}$/.test(error.code) ? `Database error ${error.code}` : "Catalog snapshot or database operation could not complete";
  console.error(`RoboticVN sync failed: ${safeDetail}. No new products were published.`);
  await db.end(); process.exitCode = 1;
});
