import { afterEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ sunnycapcutApiKey: "sunny-test-key", sunnycapcutApiBaseUrl: "https://canboso.com", canbosoApiKey: "other-source-test-key", canbosoApiBaseUrl: "https://canboso.com" }));
const sql = vi.hoisted(() => Object.assign(vi.fn(async () => []), { json: (value: unknown) => value }));
vi.mock("@/lib/env", () => ({ env }));
vi.mock("@/lib/database", () => ({ database: () => sql }));
import { getProviderBalance } from "@/lib/services/provider-balances";

afterEach(() => { vi.unstubAllGlobals(); env.sunnycapcutApiBaseUrl = "https://canboso.com"; });
describe("Sunnycapcut balance", () => {
  it("uses its own key and returns a masked endpoint", async () => {
    const fetch = vi.fn(async (url: string | URL) => {
      void url;
      return new Response(JSON.stringify({ success: true, balance: 12345, currency: "VND" }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetch);
    const balance = await getProviderBalance("SUNNYCAPCUT", { forceRefresh: true });
    expect(balance.code).toBe("SUNNYCAPCUT"); expect(balance.name).toBe("Sunnycapcut");
    expect(balance.status).toBe("OK");
    const requestUrl = new URL(fetch.mock.calls[0][0]);
    expect(requestUrl.pathname).toBe("/api/v2/telegram-buyer/balance");
    expect(requestUrl.searchParams.get("key")).toBe("sunny-test-key");
    expect(balance.endpoint).not.toContain("sunny-test-key");
    expect(balance.endpoint).not.toContain("other-source-test-key");
  });
  it("blocks credentials from being sent to an unrelated host", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    env.sunnycapcutApiBaseUrl = "https://unrelated.invalid";
    expect(await getProviderBalance("SUNNYCAPCUT", { forceRefresh: true })).toMatchObject({ status: "ERROR", endpoint: "" });
    expect(fetch).not.toHaveBeenCalled();
  });
});
