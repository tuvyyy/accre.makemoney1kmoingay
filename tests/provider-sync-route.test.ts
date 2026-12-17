import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sql: vi.fn(), audit: vi.fn(), after: vi.fn(), run: vi.fn(),
  env: { cronSecret: "test-only-provider-sync-secret", canbosoApiKey: "a", sunnycapcutApiKey: "b", roboticvnApiKey: "c", nasteleApiKey: "" },
}));
vi.mock("next/server", async original => ({ ...await original<object>(), after: mocks.after }));
vi.mock("@/lib/product-providers/configured-nastele", () => ({ ensureConfiguredNastele: vi.fn() }));
vi.mock("@/lib/env", () => ({ env: mocks.env }));
vi.mock("@/lib/database", () => ({ database: () => mocks.sql }));
vi.mock("@/lib/auth/session", () => ({ getAdminSession: vi.fn(), requireCsrf: vi.fn() }));
vi.mock("@/lib/security/audit", () => ({ writeAuditLog: mocks.audit }));
vi.mock("@/lib/services/provider-sync-service", async original => ({
  ...await original<object>(), runProviderSyncScript: mocks.run,
}));
import { GET, POST } from "@/app/api/cron/sync-providers/route";

const url = "https://example.com/api/cron/sync-providers";
const bearer = { authorization: `Bearer ${mocks.env.cronSecret}` };
function signed(query = "", secret = mocks.env.cronSecret) {
  const time = String(Math.floor(Date.now() / 1000));
  const mac = createHmac("sha256", secret).update(`accre:provider-sync:v1:${time}`).digest("hex");
  return new Request(url + query, { method: "POST", headers: {
    "x-provider-sync-timestamp": time, "x-provider-sync-signature": mac,
  } });
}

describe("automatic product and stock sync", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.sql.mockResolvedValue([]);
    mocks.env.sunnycapcutApiKey = "b";
    mocks.env.nasteleApiKey = "";
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

  it("accepts a dedicated worker signature without granting bearer or forced access", async () => {
    const key = "dedicated-fixture-key-for-product-sync";
    vi.stubEnv("PROVIDER_SYNC_WORKER_SECRET", key);
    expect((await POST(signed("?provider_code=canboso", key))).status).toBe(200);
    expect(mocks.sql.mock.calls[0].slice(1)).toEqual([["CANBOSO"], false]);
    expect((await GET(new Request(url, { headers: { authorization: "Bearer " + key } }))).status).toBe(401);
    vi.stubEnv("PROVIDER_SYNC_WORKER_SECRET", "short");
    expect((await POST(signed("", "short"))).status).toBe(401);
  });

  it("rejects unauthorized calls, removed suppliers and unknown codes before SQL", async () => {
    expect((await GET(new Request(url))).status).toBe(401);
    expect((await POST(signed("?provider_code=VIOTP"))).status).toBe(410);
    expect((await POST(signed("?provider_code=other"))).status).toBe(400);
    expect(mocks.sql).not.toHaveBeenCalled();
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it("claims only the oldest due supplier per minute and skips locked rows", async () => {
    mocks.env.nasteleApiKey = "d";
    const codes = ["CANBOSO", "SUNNYCAPCUT", "ROBOTICVN", "NASTELE"];
    mocks.sql.mockResolvedValueOnce([{ code: "NASTELE", id: "nastele-id" }]);
    mocks.run.mockResolvedValue({ ok: true, productsSynced: 2 });
    const response = await POST(signed());
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({ queued: true, providerCodes: ["NASTELE"] });
    expect(mocks.sql.mock.calls[0].slice(1)).toEqual([codes, false]);
    const claim = mocks.sql.mock.calls[0][0].join("?").replace(/\s+/g, " ");
    expect(claim).toContain("order by last_synced_at asc nulls first, code limit 1 for update skip locked");
    expect(claim).toContain("interval '15 minutes'");
    expect(mocks.run).not.toHaveBeenCalled();
    await mocks.after.mock.calls[0][0]();
    expect(mocks.audit).toHaveBeenCalledTimes(1);
    expect(mocks.run).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ scriptName: "sync-nastele.mjs" }));
  });

  it("skips missing keys and schedules nothing for a fresh or locked catalog", async () => {
    mocks.env.sunnycapcutApiKey = "";
    const response = await GET(new Request(url, { headers: bearer }));
    expect(await response.json()).toMatchObject({ queued: false });
    expect(mocks.sql.mock.calls[0].slice(1)).toEqual([["CANBOSO", "ROBOTICVN"], false]);
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it("only allows an authenticated operator to force a specific source", async () => {
    const query = "?provider_code=canboso";
    await POST(signed(query));
    await GET(new Request(url + query, { headers: bearer }));
    expect(mocks.sql.mock.calls.map(call => call.slice(1))).toEqual([[["CANBOSO"], false], [["CANBOSO"], true]]);
  });
});
