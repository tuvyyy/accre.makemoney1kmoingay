import { beforeEach, expect, it, vi } from "vitest";
import { syncProviderStock } from "@/lib/services/provider-stock-sync";

const mock = vi.hoisted(() => ({
  claim: vi.fn(), download: vi.fn(), tx: Object.assign(vi.fn(), { json: (v: unknown) => v }),
}));
vi.mock("@/lib/database", () => ({
  database: () => Object.assign(mock.claim, { begin: (fn: (tx: unknown) => unknown) => fn(mock.tx) }),
}));
vi.mock("@/lib/services/provider-sync-service", () => ({ isProviderSyncConfigured: () => true }));
vi.mock("@/lib/product-providers/stock-snapshot", async original => ({
  ...await original<object>(), downloadStock: mock.download,
}));

const synced = "2026-12-17 12:22:01.468761+00";
beforeEach(() => {
  vi.resetAllMocks();
  mock.claim.mockResolvedValue([{ id: "source", code: "NASTELE", synced, tick: 8, products: [] }]);
  mock.download.mockResolvedValue([{ external_id: "4724", stock: 64 }]);
});

it("retains the microsecond lock version and publishes a real change once", async () => {
  mock.tx.mockResolvedValueOnce([{ current: true, changed: 1 }]);
  expect(await syncProviderStock()).toEqual([{ code: "NASTELE", checked: 1, changed: 1, ok: true }]);
  const [sql, id, version] = mock.tx.mock.calls[0];
  expect(id).toBe("source");
  expect(version).toBe(synced);
  expect(sql.join("?")).toContain("is not distinct from ?::text::timestamptz");
  expect(mock.tx).toHaveBeenCalledTimes(3);
  expect(mock.tx.mock.calls[1][0].join("")).toContain("catalog_revision");
  expect(mock.tx.mock.calls[2][0].join("")).toContain("refresh_telegram_stock_transitions");
});

it.each([true, false])("does not publish a stale or identical snapshot (current=%s)", async current => {
  mock.tx.mockResolvedValueOnce([{ current, changed: 0 }]);
  const [result] = await syncProviderStock();
  expect(result).toMatchObject(current ? { changed: 0 } : { skipped: "STALE_SNAPSHOT" });
  expect(mock.tx).toHaveBeenCalledOnce();
});

it("does not poll suppliers on a duplicate signed delivery", async () => {
  mock.claim.mockResolvedValueOnce([]);
  expect(await syncProviderStock()).toEqual([]);
  expect(mock.download).not.toHaveBeenCalled();
});
