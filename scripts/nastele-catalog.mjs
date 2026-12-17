export function nasteleCatalogRows(payload) {
  if (payload?.success !== true || !Array.isArray(payload.data) || !payload.data.length) {
    throw new Error("Invalid or empty Nastele catalog");
  }
  const seen = new Set();
  return payload.data.map(product => {
    const { id, name, description, price, stock, minimumOrderQuantity: minimum } = product ?? {};
    if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)
      || typeof name !== "string" || !name.trim()
      || !Number.isSafeInteger(price) || price <= 0
      || !Number.isSafeInteger(stock) || stock < 0
      || !Number.isSafeInteger(minimum) || minimum < 1) {
      throw new Error("Invalid or duplicate Nastele product");
    }
    seen.add(id);
    // The storefront offers single units. Keep bulk-only listings unavailable.
    return {
      external_product_id: String(id), name: name.trim(), cost_price: price,
      description: typeof description === "string" ? description.trim() || null : null,
      raw_data: { product_id: id, stock, minimumOrderQuantity: minimum,
        in_stock: stock >= minimum, api_enabled: minimum === 1, fulfillment_type: "API", wallet_currency: "VND" },
      is_active: minimum === 1,
    };
  });
}

export async function downloadNasteleCatalog(apiKey) {
  const response = await fetch("https://nastele.online/api/partner/products", {
    headers: { "X-API-Key": apiKey, Accept: "application/json" },
    redirect: "error", signal: AbortSignal.timeout(12_000), cache: "no-store",
  });
  if (response.status !== 200 || !response.body) throw new Error(`Nastele HTTP ${response.status}`);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > 2 * 1024 * 1024) throw new Error("Nastele catalog too large");
    chunks.push(chunk);
  }
  return nasteleCatalogRows(JSON.parse(Buffer.concat(chunks).toString("utf8")));
}
