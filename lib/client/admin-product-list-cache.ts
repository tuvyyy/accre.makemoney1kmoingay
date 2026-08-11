import type { AdminProductListResult } from "@/types/products";

const TTL_MS = 45_000;
const MAX_ENTRIES = 24;

type Entry = { expiresAt: number; value: AdminProductListResult };

const entries = new Map<string, Entry>();
const requests = new Map<string, Promise<AdminProductListResult>>();

function trimCache() {
  while (entries.size > MAX_ENTRIES) {
    const oldestKey = entries.keys().next().value as string | undefined;
    if (!oldestKey) return;
    entries.delete(oldestKey);
  }
}

export function readAdminProductListCache(key: string) {
  const entry = entries.get(key);
  if (!entry) return null;
  entries.delete(key);
  entries.set(key, entry);
  return { fresh: entry.expiresAt > Date.now(), value: entry.value };
}

export function writeAdminProductListCache(key: string, value: AdminProductListResult) {
  entries.delete(key);
  entries.set(key, { expiresAt: Date.now() + TTL_MS, value });
  trimCache();
}

export function updateAdminProductListCaches(updater: (value: AdminProductListResult) => AdminProductListResult) {
  for (const [key, entry] of entries) {
    entries.set(key, { ...entry, value: updater(entry.value) });
  }
}

export function invalidateAdminProductListCache() {
  entries.clear();
}

export async function fetchAdminProductList(key: string, url: string, signal?: AbortSignal) {
  const active = requests.get(key);
  if (active) return active;
  const request = fetch(url, { cache: "no-store", signal })
    .then(async (response) => {
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.data?.items) throw new Error(payload.message ?? "Không thể tải danh sách sản phẩm");
      const value = payload.data as AdminProductListResult;
      writeAdminProductListCache(key, value);
      return value;
    })
    .finally(() => requests.delete(key));
  requests.set(key, request);
  return request;
}
