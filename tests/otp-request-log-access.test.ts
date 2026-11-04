import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ admin: vi.fn(), read: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getAdminSession: mocks.admin, requireCsrf: vi.fn() }));
vi.mock("@/lib/auth/dev-admin-bypass", () => ({ isDevAdminAuthBypassEnabled: () => false }));
vi.mock("@/lib/otp/request-log-service", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/otp/request-log-service")>(), getOtpRequestLogs: mocks.read }));
import { GET } from "@/app/api/admin/otp/logs/route";
beforeEach(() => { vi.clearAllMocks(); });
describe("customer OTP log permissions", () => {
  it.each([null, { role: "OWNER", mfaVerified: false }])("rejects missing or incomplete admin authentication", async admin => {
    mocks.admin.mockResolvedValue(admin);
    const response = await GET(new Request("https://example.invalid/api/admin/otp/logs", { headers: { cookie: "customer_session=preview-customer" } }));
    expect(response.status).toBe(401);expect(mocks.read).not.toHaveBeenCalled();
  });
  it("does not expose customer identities to roles without customer read permission", async () => {
    mocks.admin.mockResolvedValue({ role: "MARKETING", mfaVerified: true });
    expect((await GET(new Request("https://example.invalid/api/admin/otp/logs"))).status).toBe(403);
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("returns non-cacheable data to authorized admins and validates dates first", async () => {
    mocks.admin.mockResolvedValue({ role: "OWNER", mfaVerified: true });
    expect((await GET(new Request("https://example.invalid/api/admin/otp/logs?fromDate=2026-02-30"))).status).toBe(400);
    expect(mocks.read).not.toHaveBeenCalled();
    mocks.read.mockResolvedValue({ items: [], total: 0 });
    const response = await GET(new Request("https://example.invalid/api/admin/otp/logs"));
    expect(response.status).toBe(200);expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
