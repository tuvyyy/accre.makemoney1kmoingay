import { afterEach, describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";

const mocks = vi.hoisted(() => ({ sql: vi.fn(), providers: vi.fn(), session: vi.fn(), auth: vi.fn(), audit: vi.fn() }));
vi.mock("@/lib/env", () => ({ env: {
  providerFulfillmentEnabled: true, providerFulfillmentAllowedCodes: [],
  canbosoApiBaseUrl: "https://canboso.com", canbosoApiKey: "",
  sumistoreApiId: "configured-but-disconnected", hatdeApiKey: "configured-but-disconnected",
  gptGiaReApiEnabled: true, gptGiaReApiKey: "configured-but-disconnected",
  hitMeowApiEnabled: true, hitMeowApiKey: "configured-but-disconnected",
  lehaiPremiumApiEnabled: true, lehaiPremiumApiKey: "configured-but-disconnected",
  viotpApiEnabled: true, viotpApiToken: "configured-but-disconnected",
  buyerApiEnabled: true, buyerApiKey: "configured-but-disconnected",
} }));
vi.mock("@/lib/database", () => ({ database: () => mocks.sql }));
vi.mock("@/lib/api-auth", () => ({ requireAdminApi: mocks.auth }));
vi.mock("@/lib/db/providers", () => ({ getProviders: mocks.providers }));
vi.mock("@/lib/auth/session", () => ({ getAdminSession: mocks.session }));
vi.mock("@/lib/security/audit", () => ({ writeAuditLog: mocks.audit }));
import { DISCONNECTED_PROVIDER_CODES, isProviderDisconnected } from "@/lib/product-providers/disconnected";
import { getProductProviderAdapter } from "@/lib/product-providers";
import { getProviderFulfillmentBlock } from "@/lib/services/provider-fulfillment-readiness";
import { getProviderBalance, getProviderBalances } from "@/lib/services/provider-balances";
import { GET, POST } from "@/app/api/admin/providers/route";

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });
describe("removed provider API connections", () => {
  it.each(DISCONNECTED_PROVIDER_CODES)("blocks %s and normalized aliases before fulfillment", code => {
    expect(isProviderDisconnected(` ${code.toLowerCase()} `)).toBe(true);
    expect(() => getProductProviderAdapter(code)).toThrow();
    expect(getProviderFulfillmentBlock({ provider_code: code, provider_is_active: true, provider_api_enabled: true })).toMatchObject({ code: "PROVIDER_DISABLED" });
  });
  it("keeps Bảo Thắng and manual delivery available", () => {
    expect(getProductProviderAdapter("CANBOSO").code).toBe("CANBOSO");
    expect(getProductProviderAdapter("MANUAL").code).toBe("MANUAL");
    expect(getProviderFulfillmentBlock({ provider_code: "CANBOSO", provider_is_active: true })).toBeNull();
  });
  it("never sends balance requests to a removed provider, even with old keys configured", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    for (const code of DISCONNECTED_PROVIDER_CODES) expect(await getProviderBalance(code, { forceRefresh: true })).toMatchObject({ code, status: "SKIPPED", endpoint: "" });
    expect((await getProviderBalances({ forceRefresh: true })).map(balance => balance.code)).toEqual(["CANBOSO"]);
    expect(fetch).not.toHaveBeenCalled(); expect(mocks.sql).not.toHaveBeenCalled();
  });
  it.each(DISCONNECTED_PROVIDER_CODES)("rejects direct balance and sync API requests for %s", async code => {
    mocks.auth.mockResolvedValue(null);
    const get = await GET(new Request(`https://accre-shop.vercel.app/api/admin/providers?provider_code=${code}&include_balance=true`));
    expect(get.status).toBe(410);
    const post = await POST(new Request("https://accre-shop.vercel.app/api/admin/providers", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider_code: code }) }));
    expect(post.status).toBe(410);
    expect(mocks.sql).not.toHaveBeenCalled(); expect(mocks.providers).not.toHaveBeenCalled();
  });
  it.each(["sumistore", "hatde", "gpt-gia-re", "hit-meow", "lehai-premium", "blackhatworld", "viotp"])("blocks the legacy %s sync entry point before it can run", name => {
    const result = spawnSync(process.execPath, [`scripts/sync-${name}.mjs`], { encoding: "utf8", timeout: 5000, windowsHide: true, env: { ...process.env, DATABASE_URL: "" } });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Kết nối API nguồn hàng này đã được gỡ");
  });
});
