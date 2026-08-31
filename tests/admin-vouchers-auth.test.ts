import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdminApi: vi.fn(),
  enforceRequestBodyLimit: vi.fn(() => null),
}));

vi.mock("@/lib/api-auth", () => ({ requireAdminApi: mocks.requireAdminApi }));
vi.mock("@/lib/auth/session", () => ({ getAdminSession: vi.fn() }));
vi.mock("@/lib/db/vouchers", () => ({
  getAdminVouchersPage: vi.fn(),
  insertAdminVoucher: vi.fn(),
}));
vi.mock("@/lib/database", () => ({ withTransaction: vi.fn() }));
vi.mock("@/lib/security/audit", () => ({ writeAuditLog: vi.fn() }));
vi.mock("@/lib/security/request", () => ({
  clientAddress: vi.fn(),
  enforceRequestBodyLimit: mocks.enforceRequestBodyLimit,
}));
vi.mock("@/lib/validations/admin-voucher", () => ({
  validateAdminVoucherInput: vi.fn(),
}));

import { GET, POST } from "@/app/api/admin/vouchers/route";

describe("admin voucher route access control", () => {
  beforeEach(() => {
    mocks.requireAdminApi.mockReset();
    mocks.enforceRequestBodyLimit.mockReturnValue(null);
  });

  it("returns 401 before listing vouchers for an unauthenticated request", async () => {
    mocks.requireAdminApi.mockResolvedValue(new Response(null, { status: 401 }));
    const response = await GET(new Request("http://localhost/api/admin/vouchers"));
    expect(response.status).toBe(401);
  });

  it("returns 403 before validating an unauthorized mutation", async () => {
    mocks.requireAdminApi.mockResolvedValue(new Response(null, { status: 403 }));
    const response = await POST(new Request("http://localhost/api/admin/vouchers", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    }));
    expect(response.status).toBe(403);
    expect(mocks.requireAdminApi).toHaveBeenCalledWith(expect.any(Request), { permission: "marketing.write", mutation: true });
  });
});
