import { createDataClient } from "./postgres-data-client.mjs";
import { shopSellPrice } from "./pricing.mjs";
import { downloadNasteleCatalog } from "./nastele-catalog.mjs";

const { DATABASE_URL, NASTELE_API_KEY } = process.env;
if (!DATABASE_URL || !NASTELE_API_KEY?.trim()) throw new Error("Missing DATABASE_URL or NASTELE_API_KEY");
const db = createDataClient(DATABASE_URL);
function checked({ data, error }) {
  if (error) throw error;
  return data;
}

try {
  const provider = checked(await db.from("providers").select("*").eq("code", "NASTELE").single());
  if (!provider?.is_active || provider.archived_at) throw new Error("Inactive Nastele provider");
  const rows = await downloadNasteleCatalog(NASTELE_API_KEY.trim());
  const products = checked(await db.from("provider_products").upsert(
    rows.map(({ external_product_id, name, cost_price, raw_data, is_active }) => ({
      provider_id: provider.id, external_product_id, name, cost_price, raw_data, is_active,
    })), { onConflict: "provider_id,external_product_id" },
  ));
  const ids = new Map(products.map(p => [p.external_product_id, p.id]));
  await db.syncShopProductsByProviderProductId(rows.map(row => ({
    provider_product_id: ids.get(row.external_product_id), name: row.name,
    slug: `nastele-${row.external_product_id}`, sell_price: shopSellPrice(row.cost_price),
    description: row.description, warranty_policy: "Bảo hành theo chính sách hiện hành của shop.",
    support_level: "STANDARD", fulfillment_mode: "API", checkout_input_mode: "NONE", is_active: false,
  })));
  await db.finalizeProviderCatalog({ providerId: provider.id, currentExternalIds: [...ids.keys()] });
  console.log(`Synced ${rows.length} Nastele products.`);
} catch (error) {
  const reason = error?.code === "53300" ? "Database error 53300"
    : error instanceof Error && /^Nastele HTTP \d{3}$/.test(error.message)
    ? error.message : "Invalid catalog, inactive provider or database error";
  console.error(`Nastele sync failed: ${reason}.`);
  process.exitCode = 1;
} finally {
  await db.end();
}
