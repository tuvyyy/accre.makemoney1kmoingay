import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const sql = vi.fn(async () => [] as unknown[]);
vi.mock("@/lib/database", () => ({ database: () => sql }));

describe("automatic supplier balance refresh", () => {
  it("skips the wallet calls when another instance checked within the last minute", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { refreshProviderBalancesWhenDue } = await import("@/lib/services/provider-balances");
    await expect(refreshProviderBalancesWhenDue()).resolves.toBeNull();
    expect(sql).toHaveBeenCalledTimes(1);
    expect(String((sql.mock.calls[0] as unknown[])[0])).toContain("interval '60 seconds'");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("runs from the 20-second stock job so a topped-up wallet clears CONTACT on its own", () => {
    const route = readFileSync("app/api/cron/sync-stock/route.ts", "utf8");
    expect(route).toContain("refreshProviderBalancesWhenDue().catch(() => null)");
  });
});
