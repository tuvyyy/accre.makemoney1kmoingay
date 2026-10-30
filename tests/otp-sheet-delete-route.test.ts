import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), remove: vi.fn(), reveal: vi.fn(), data: vi.fn() }));
vi.mock("@/lib/api-auth", () => ({ requireAdminApi: mocks.auth }));
vi.mock("@/lib/otp/sheet-service", () => ({
  SheetInputError: class extends Error {},
  getOtpSheet: mocks.data, deleteSheetGrant: mocks.remove,
  saveSheetAccount: vi.fn(), saveSheetGrant: vi.fn(), revealSheetSecret: mocks.reveal,
}));
import { GET, POST } from "@/app/api/admin/otp/sheet/route";

const body = { action: "DELETE_GRANT", id: "00000000-0000-4000-8000-000000000001", accountId: "00000000-0000-4000-8000-000000000002" };
const request = (payload: unknown = body, origin = "https://accre-shop.vercel.app") => new Request("https://accre-shop.vercel.app/api/admin/otp/sheet", {
  method: "POST", headers: { origin, host: "accre-shop.vercel.app", "content-type": "application/json" }, body: JSON.stringify(payload),
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });
describe("authenticated production OTP management sheet", () => {
  it("requires customer mutation permission and returns the refreshed sheet", async () => {
    mocks.auth.mockResolvedValue(null); mocks.remove.mockResolvedValue(body.id); mocks.data.mockResolvedValue({ grants: [] });
    const response = await POST(request());
    expect(mocks.auth).toHaveBeenCalledWith(expect.any(Request), { permission: "customers.write", mutation: true, reauth: false });
    expect(mocks.remove).toHaveBeenCalledWith(body);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ ok: true, id: body.id, data: { grants: [] } });
  });
  it("does not remove anything when permission is denied", async () => {
    mocks.auth.mockResolvedValue(new Response(null, { status: 403 }));
    expect((await POST(request())).status).toBe(403);
    expect(mocks.remove).not.toHaveBeenCalled();
  });
  it("allows the production mutation through normal admin authorization", async () => {
    vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("VERCEL", "1");
    mocks.auth.mockResolvedValue(null); mocks.remove.mockResolvedValue(body.id); mocks.data.mockResolvedValue({ grants: [] });
    expect((await POST(request())).status).toBe(200);
    expect(mocks.auth).toHaveBeenCalled(); expect(mocks.remove).toHaveBeenCalledWith(body);
  });
  it("rejects cross-origin writes before any mutation", async () => {
    expect((await POST(request(body, "https://unrelated.invalid"))).status).toBe(403);
    expect(mocks.remove).not.toHaveBeenCalled();
  });
  it("does not return sheet data to an anonymous visitor", async () => {
    mocks.auth.mockResolvedValue(new Response(null, { status: 401 }));
    expect((await GET(new Request("https://accre-shop.vercel.app/api/admin/otp/sheet"))).status).toBe(401);
    expect(mocks.data).not.toHaveBeenCalled();
  });
  it("requires recent authentication and settings permission to copy or view a secret", async () => {
    mocks.auth.mockResolvedValue(new Response(null, { status: 403 }));
    const response = await POST(request({ action: "REVEAL", id: body.accountId, field: "password" }));
    expect(response.status).toBe(403);
    expect(mocks.auth).toHaveBeenCalledWith(expect.any(Request), { permission: "settings.write", mutation: true, reauth: true });
    expect(mocks.reveal).not.toHaveBeenCalled();
  });
  it("returns authorized reads without caching", async () => {
    mocks.auth.mockResolvedValue(null); mocks.data.mockResolvedValue({ accounts: [], customers: [], grants: [] });
    const response = await GET(new Request("https://accre-shop.vercel.app/api/admin/otp/sheet"));
    expect(response.status).toBe(200); expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.auth).toHaveBeenCalledWith(expect.any(Request), { permission: "customers.read" });
  });
});
