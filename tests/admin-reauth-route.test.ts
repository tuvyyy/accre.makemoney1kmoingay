import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), csrf: vi.fn(), password: vi.fn(), totp: vi.fn(), rotate: vi.fn(), cookies: vi.fn(), sql: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getAdminSession: mocks.session, requireCsrf: mocks.csrf, rotateAdminSession: mocks.rotate, setSessionCookies: mocks.cookies }));
vi.mock("@/lib/auth/admin", () => ({ authenticateAdminPassword: mocks.password, verifyAdminTotp: mocks.totp }));
vi.mock("@/lib/database", () => ({ database: () => mocks.sql }));
import { POST } from "@/app/api/admin/auth/reauth/route";

const request = (body = { password: "LocalTestOnly!", token: "123456" }) => new Request("https://accre-shop.vercel.app/api/admin/auth/reauth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
beforeEach(() => {
  mocks.session.mockResolvedValue({ sessionId: "session-1", email: "owner@preview.invalid", mfaVerified: true });
  mocks.csrf.mockResolvedValue(null);
  mocks.sql.mockResolvedValue([]);
});
afterEach(() => vi.resetAllMocks());

describe("admin reauthentication", () => {
  it("distinguishes an expired session from an incorrect password", async () => {
    mocks.session.mockResolvedValue(null);
    const response = await POST(request());
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: "ADMIN_SESSION_EXPIRED", message: expect.stringContaining("hết hạn") });
    expect(mocks.password).not.toHaveBeenCalled(); expect(mocks.rotate).not.toHaveBeenCalled();
  });
  it("preserves the CSRF guard", async () => {
    mocks.csrf.mockResolvedValue(new Response(null, { status: 403 }));
    expect((await POST(request())).status).toBe(403);
    expect(mocks.password).not.toHaveBeenCalled();
  });
  it("requires a password and six-digit MFA token", async () => {
    expect((await POST(request({ password: "LocalTestOnly!", token: "abc" }))).status).toBe(400);
    expect(mocks.password).not.toHaveBeenCalled(); expect(mocks.rotate).not.toHaveBeenCalled();
  });
  it("reports a Vietnamese credential error without expiring the session", async () => {
    mocks.password.mockResolvedValue(null);
    const response = await POST(request());
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: "REAUTH_FAILED", message: expect.stringContaining("chưa đúng") });
    expect(mocks.sql).not.toHaveBeenCalled(); expect(mocks.rotate).not.toHaveBeenCalled();
  });
  it("does not refresh authentication when MFA is wrong", async () => {
    mocks.password.mockResolvedValue({ id: "admin-1" }); mocks.totp.mockReturnValue(false);
    expect((await POST(request())).status).toBe(401);
    expect(mocks.sql).not.toHaveBeenCalled(); expect(mocks.rotate).not.toHaveBeenCalled();
  });
  it("rotates session and CSRF cookies only after both factors succeed", async () => {
    mocks.password.mockResolvedValue({ id: "admin-1" }); mocks.totp.mockReturnValue(true);
    mocks.rotate.mockResolvedValue({ rawToken: "new-session-token", csrfToken: "new-csrf-token" });
    const response = await POST(request());
    expect(response.status).toBe(200); expect(await response.json()).toEqual({ ok: true });
    expect(mocks.rotate).toHaveBeenCalledWith("session-1", true);
    expect(mocks.cookies).toHaveBeenCalledWith(response, "admin", "new-session-token", "new-csrf-token");
  });
});
