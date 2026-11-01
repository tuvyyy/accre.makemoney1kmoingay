import { afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), manage: vi.fn(), assign: vi.fn(), audit: vi.fn() }));
vi.mock("@/lib/api-auth", () => ({ requireAdminApi: mocks.auth }));
vi.mock("@/lib/auth/session", () => ({ getAdminSession: async () => ({ adminId: "local-admin" }) }));
vi.mock("@/lib/security/audit", () => ({ writeAuditLog: mocks.audit }));
vi.mock("@/lib/otp/portal-service", () => ({ PortalInputError: class extends Error {}, managePortalGrant: mocks.manage, updatePortalGrant: mocks.assign }));
import { POST } from "@/app/api/admin/otp/grants/route";
const payload = { action: "RENEW", grantId: "00000000-0000-4000-8000-000000000001", customerId: "00000000-0000-4000-8000-000000000002", expectedExpiresAt: "2026-11-01T16:59:59Z" };
const request = (body: unknown = payload) => new Request("https://accre-shop.vercel.app/api/admin/otp/grants", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });
describe("customer grant mutation route", () => {
  it.each(["RENEW", "UPDATE", "REVOKE"])("authorizes %s with customer mutation permission", async action => {
    mocks.auth.mockResolvedValue(null); mocks.manage.mockResolvedValue({ id: payload.grantId });
    const body = { ...payload, action, expiresAt: "2026-12-01T16:59:59Z" };
    const response = await POST(request(body));
    expect(response.status).toBe(200); expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.auth).toHaveBeenCalledWith(expect.any(Request), { permission: "customers.write", mutation: true });
    expect(mocks.manage).toHaveBeenCalledWith(body, "local-admin");
    expect(mocks.audit).not.toHaveBeenCalled(); // The service writes the audit inside its transaction.
  });
  it("does not mutate when authorization/CSRF fails", async () => {
    mocks.auth.mockResolvedValue(new Response(null, { status: 403 }));
    expect((await POST(request())).status).toBe(403); expect(mocks.manage).not.toHaveBeenCalled();
  });
  it("rejects an unscoped or stale-unsafe request", async () => {
    mocks.auth.mockResolvedValue(null);
    expect((await POST(request({ action: "REVOKE", grantId: payload.grantId }))).status).toBe(400);
    expect(mocks.manage).not.toHaveBeenCalled();
  });
});
