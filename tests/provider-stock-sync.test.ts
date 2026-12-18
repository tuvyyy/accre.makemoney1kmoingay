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
const source = (code: string, tick = 8) => ({ id: "source", code, synced, tick, products: [] });
beforeEach(() => {
  vi.resetAllMocks();
  mock.claim.mockResolvedValueOnce([source("NASTELE")]).mockResolvedValue([{ id: "4724", active: true }]);
  mock.download.mockResolvedValue({ rows: [{ external_id: "4724", stock: 64 }], listing: ["4724"] });
  mock.tx.mockResolvedValueOnce([{ key: "stock_applied_NASTELE" }]);
});

it("retains the microsecond lock version and publishes a real change once", async () => {
  mock.tx.mockResolvedValueOnce([{ current: true, changed: 1 }]);
  expect(await syncProviderStock()).toEqual([{ code: "NASTELE", checked: 1, changed: 1, ok: true, catalog: false }]);
  expect(mock.tx.mock.calls[0][0].join("")).toContain("stock_applied_");
  const [sql, id, version] = mock.tx.mock.calls[1];
  expect(id).toBe("source");
  expect(version).toBe(synced);
  expect(sql.join("?")).toContain("is not distinct from ?::text::timestamptz");
  expect(mock.tx).toHaveBeenCalledTimes(4);
  expect(mock.tx.mock.calls[2][0].join("")).toContain("catalog_revision");
  expect(mock.tx.mock.calls[3][0].join("")).toContain("refresh_telegram_stock_transitions");
});

it.each([true, false])("does not publish a stale or identical snapshot (current=%s)", async current => {
  mock.tx.mockResolvedValueOnce([{ current, changed: 0 }]);
  const [result] = await syncProviderStock();
  expect(result).toMatchObject(current ? { changed: 0 } : { skipped: "STALE_SNAPSHOT" });
  expect(mock.tx).toHaveBeenCalledTimes(2);
});

it("drops a snapshot older than one already applied for the supplier", async () => {
  mock.tx.mockReset().mockResolvedValueOnce([]);
  const [result] = await syncProviderStock();
  expect(result).toMatchObject({ skipped: "STALE_SNAPSHOT" });
  expect(mock.tx).toHaveBeenCalledOnce();
});

it.each([
  [["4724", "9001"], [{ id: "4724", active: true }], true],
  [["4724"], [{ id: "4724", active: true }, { id: "gone", active: true }], true],
  [["4724"], [{ id: "4724", active: true }, { id: "delisted", active: false }], false],
  [["4724"], [{ id: "4724", active: true }], false],
])("flags added or removed packages for a catalog sync (%j vs stored)", async (listing, stored, expected) => {
  mock.claim.mockReset().mockResolvedValueOnce([source("CANBOSO")]).mockResolvedValueOnce(stored);
  mock.download.mockResolvedValue({ rows: [{ external_id: "4724", stock: 64 }], listing });
  mock.tx.mockResolvedValueOnce([{ current: true, changed: 0 }]);
  const [result] = await syncProviderStock();
  expect(result).toMatchObject({ code: "CANBOSO", catalog: expected });
});

it("polls RoboticVN only on every fourth tick", async () => {
  mock.claim.mockReset().mockResolvedValueOnce([source("ROBOTICVN", 9)]);
  expect(await syncProviderStock()).toEqual([]);
  expect(mock.download).not.toHaveBeenCalled();
});

it("does not poll suppliers on a duplicate signed delivery", async () => {
  mock.claim.mockReset().mockResolvedValueOnce([]);
  expect(await syncProviderStock()).toEqual([]);
  expect(mock.download).not.toHaveBeenCalled();
});
