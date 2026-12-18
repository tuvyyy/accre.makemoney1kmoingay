import "server-only";
import { env } from "@/lib/env";
import { roboticvnUrl } from "./roboticvn-client";
import { readLimitedProviderText, secureProviderFetch } from "./security";

export const stockSources = ["CANBOSO", "SUNNYCAPCUT", "NASTELE", "ROBOTICVN"] as const;
export type StockSource = typeof stockSources[number];
export type StockRow = { external_id: string; stock: number };
export type RobotProduct = { id: string; selling: boolean };
type Json = Record<string, unknown>;

function record(value: unknown): Json {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid product record");
  return value as Json;
}

function quantity(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error("Invalid stock");
  return value;
}

function identifier(value: unknown) {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return String(value);
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,120}$/.test(value)) throw new Error("Invalid product ID");
  return value;
}

// Reject an incomplete or ambiguous response. An absent product is never a zero.
// Single malformed listings are skipped and keep their last known stock.
export function parseStock(code: StockSource, body: unknown, productId?: string): StockRow[] {
  const payload = record(body);
  const robot = code === "ROBOTICVN";
  const nastele = code === "NASTELE";
  if (robot) {
    if (!productId || record(payload.data).id !== productId || payload.error) throw new Error("Wrong product");
  } else if (payload.success !== true) throw new Error("Catalog unavailable");

  const items = robot ? record(payload.data).variants : nastele ? payload.data
    : [payload.products, payload.data, payload.items, payload.result].find(Array.isArray);
  if (!Array.isArray(items) || !items.length) throw new Error("No stock data");
  const seen = new Set<string>();
  const rows: StockRow[] = [];
  for (const item of items) {
    // One malformed listing (a new product without a count yet) must not block
    // every other quantity. Skipped rows are left untouched, never zeroed.
    let row: StockRow;
    try {
      row = parseStockItem(code, item, productId);
    } catch {
      continue;
    }
    if (seen.has(row.external_id)) throw new Error("Duplicate product");
    seen.add(row.external_id);
    rows.push(row);
  }
  if (!rows.length) throw new Error("No valid stock data");
  return rows;
}

function parseStockItem(code: StockSource, item: unknown, productId?: string): StockRow {
  const robot = code === "ROBOTICVN";
  const nastele = code === "NASTELE";
  const p = record(item);
  const id = identifier(robot || nastele ? p.id : p.productId ?? p.product_id ?? p._id ?? p.id ?? p.code);
  if (robot) {
    const stock = quantity(p.available_quantity);
    if (typeof p.in_stock !== "boolean") throw new Error("Missing availability");
    return { external_id: productId + ":" + id, stock: p.in_stock ? stock : 0 };
  }
  if (nastele) {
    // Bulk-only listings are handled by the full catalog, never enable them here.
    const minimum = quantity(p.minimumOrderQuantity);
    if (!minimum) throw new Error("Invalid minimum");
    const stock = quantity(p.stock);
    return { external_id: id, stock: minimum === 1 ? stock : 0 };
  }
  const count = (p.availability as Json | undefined)?.available ?? (p.stats as Json | undefined)?.available
    ?? p.available ?? p.stock;
  const stock = quantity(count);
  return { external_id: id, stock: p.is_active === false || p.api_enabled === false ? 0 : stock };
}

// RoboticVN lists only IDs and names. Reserve at least two of six detail
// requests for rotation, so hidden listings cannot starve as the shop grows.
export function robotBatch(products: RobotProduct[], tick: number) {
  const live = products.filter(p => p.selling);
  const hidden = products.filter(p => !p.selling);
  const take = (pool: RobotProduct[], size: number) => {
    const n = Math.min(size, pool.length);
    return Array.from({ length: n }, (_, i) => pool[(tick * n + i) % pool.length].id);
  };
  const priority = take(live, Math.max(4, 6 - hidden.length));
  return [...priority, ...take(hidden, 6 - priority.length)];
}

export class StockCooldown extends Error {
  constructor(public seconds: number) { super("Supplier cooldown"); }
}

async function getStock(code: StockSource, url: URL, signal: AbortSignal, key?: string) {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (key) headers["x-api-key"] = key;
  const response = await secureProviderFetch(code, url, { headers, signal, cache: "no-store" });
  if (response.status === 429 || response.status === 401 || response.status === 403) {
    const retry = response.headers.get("retry-after") ?? "";
    const seconds = /^\d+$/.test(retry) ? Number(retry) : (Date.parse(retry) - Date.now()) / 1000;
    throw new StockCooldown(response.status === 429 && Number.isFinite(seconds)
      ? Math.max(60, Math.ceil(seconds)) : 120);
  }
  if (!response.ok) throw new Error("Stock request failed");
  return JSON.parse(await readLimitedProviderText(response, 2 * 1024 * 1024)) as unknown;
}

// Every listing ID the supplier returned, including rows skipped for a bad count.
// A change in this set means packages were added or removed upstream.
export function listingIds(code: Exclude<StockSource, "ROBOTICVN">, body: unknown) {
  const payload = record(body);
  const items = code === "NASTELE" ? payload.data
    : [payload.products, payload.data, payload.items, payload.result].find(Array.isArray);
  if (!Array.isArray(items)) return [];
  return items.flatMap(item => {
    try {
      const p = record(item);
      return [identifier(code === "NASTELE" ? p.id : p.productId ?? p.product_id ?? p._id ?? p.id ?? p.code)];
    } catch {
      return [];
    }
  });
}

export type StockSnapshot = { rows: StockRow[]; listing: string[] | null };

export async function downloadStock(code: StockSource, robotIds: string[]): Promise<StockSnapshot> {
  const signal = AbortSignal.timeout(12_000);
  if (code === "ROBOTICVN") {
    const rows: StockRow[] = [];
    for (const id of robotIds) {
      if (rows.length) await new Promise(resolve => setTimeout(resolve, 550));
      const url = roboticvnUrl("/api/v2/products/" + identifier(id), env.roboticvnApiBaseUrl);
      rows.push(...parseStock(code, await getStock(code, url, signal, env.roboticvnApiKey), id));
    }
    // Detail requests cover a rotating subset, so they cannot reveal new listings.
    return { rows, listing: null };
  }
  const url = code === "NASTELE" ? new URL("https://nastele.online/api/partner/products")
    : new URL("/api/v2/telegram-buyer/products", code === "CANBOSO" ? env.canbosoApiBaseUrl : env.sunnycapcutApiBaseUrl);
  if (code !== "NASTELE") url.searchParams.set("key", code === "CANBOSO" ? env.canbosoApiKey : env.sunnycapcutApiKey);
  const body = await getStock(code, url, signal, code === "NASTELE" ? env.nasteleApiKey : undefined);
  return { rows: parseStock(code, body), listing: listingIds(code, body) };
}
