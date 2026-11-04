export function roboticvnCatalogRows(products) {
  const rows = [];
  const seen = new Set();
  const validId = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(value);
  for (const product of products) {
    if (!validId(product.id) || typeof product.title !== "string" || !Array.isArray(product.variants)) throw new Error("Invalid RoboticVN product");
    for (const variant of product.variants) {
      const price = variant.prices?.vnd;
      if (!validId(variant.id) || typeof variant.title !== "string" || typeof price !== "number" || !Number.isFinite(price) || price < 0 || !Number.isInteger(variant.available_quantity) || variant.available_quantity < 0 || typeof variant.in_stock !== "boolean") throw new Error("Invalid RoboticVN variant/price/stock");
      const externalId = `${product.id}:${variant.id}`;
      if (seen.has(externalId)) throw new Error("Duplicate RoboticVN variant");
      seen.add(externalId);
      rows.push({ external_product_id: externalId, name: `${product.title} · ${variant.title}`, cost_price: price,
        description: [product.description, variant.description, variant.delivery_instructions].filter(value => typeof value === "string" && value.trim()).join("\n\n") || null,
        raw_data: { product_id: product.id, variant_id: variant.id, stock: variant.in_stock ? variant.available_quantity : 0,
          in_stock: variant.in_stock, api_enabled: true, fulfillment_type: "API", wallet_currency: "VND",
          category_name: product.title, image_url: product.thumbnail ?? null, reseller_notes: variant.reseller_notes ?? null },
        is_active: true });
    }
  }
  if (!rows.length) throw new Error("RoboticVN returned no variants; existing catalog retained");
  return rows;
}

// Fetch the entire snapshot before writing anything. A partial/failed page must
// never hide products that happen to be absent from that incomplete snapshot.
export async function downloadRoboticvnCatalog(request) {
  const summaries = [];
  const seen = new Set();
  let expectedCount;
  for (let offset = 0; ; offset += 100) {
    const page = await request(`/api/v2/products?limit=100&offset=${offset}`);
    if (!Array.isArray(page.data) || !Number.isInteger(page.meta?.count) || page.meta.count < 0 || page.meta.offset !== offset || page.meta.limit !== 100) throw new Error("Invalid RoboticVN catalog pagination");
    expectedCount ??= page.meta.count;
    if (page.meta.count !== expectedCount || page.data.length > 100) throw new Error("RoboticVN catalog changed during sync; retry snapshot");
    for (const item of page.data) {
      if (!item?.id || seen.has(item.id)) throw new Error("Invalid/duplicate RoboticVN product ID");
      seen.add(item.id); summaries.push(item);
    }
    if (summaries.length === expectedCount) break;
    if (!page.data.length || summaries.length > expectedCount || offset >= 10000) throw new Error("Incomplete RoboticVN catalog");
  }
  const products = new Array(summaries.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(3, summaries.length) }, async () => {
    while (cursor < summaries.length) {
      const index = cursor++;
      const id = summaries[index].id;
      if (!/^[A-Za-z0-9_-]{1,120}$/.test(id)) throw new Error("Invalid RoboticVN product ID");
      const detail = await request(`/api/v2/products/${id}`);
      if (detail.data?.id !== id) throw new Error("RoboticVN product identity mismatch");
      products[index] = detail.data;
    }
  }));
  return roboticvnCatalogRows(products);
}

export function createRoboticvnCatalogRequest(apiKey, baseUrl = "https://api.roboticvn.com") {
  const base = new URL(baseUrl);
  if (base.origin !== "https://api.roboticvn.com" || base.username || base.password || base.pathname !== "/" || base.search || base.hash) throw new Error("Invalid RoboticVN HTTPS base URL");
  let nextStart = 0;
  const deadline = Date.now() + 135_000;
  return async path => {
    if (!path.startsWith("/api/v2/products") || path.includes("..")) throw new Error("Invalid RoboticVN catalog path");
    const start = Math.max(Date.now(), nextStart);
    nextStart = start + 550; // < 110 requests/minute; leave capacity for wallet/orders.
    if (start >= deadline) throw new Error("RoboticVN catalog deadline exceeded; existing catalog retained");
    if (start > Date.now()) await new Promise(resolve => setTimeout(resolve, start - Date.now()));
    const response = await fetch(new URL(path, base), { headers: { "x-api-key": apiKey, Accept: "application/json", "Accept-Language": "vi-VN" }, redirect: "error", signal: AbortSignal.timeout(Math.max(1, Math.min(30_000, deadline - Date.now()))) });
    if (!response.ok) throw new Error(`RoboticVN catalog HTTP ${response.status}`);
    const reader = response.body?.getReader();
    if (!reader) throw new Error("Empty RoboticVN response");
    const chunks = []; let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2 * 1024 * 1024) { await reader.cancel(); throw new Error("RoboticVN response too large"); }
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  };
}
