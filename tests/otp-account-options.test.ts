import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), list: vi.fn() }));
vi.mock("@/lib/api-auth", () => ({ requireAdminApi: mocks.auth }));
vi.mock("@/lib/otp/portal-service", () => ({
  listPortalAccountOptions: mocks.list,
  PortalInputError: class extends Error {},
}));
import { GET } from "@/app/api/admin/otp/accounts/options/route";

describe("OTP inventory options", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue(null);
    mocks.list.mockResolvedValue({ items: [], hasMore: false });
  });

  it("requires the same write permission as assigning an account", async () => {
    mocks.auth.mockResolvedValue(new Response(null, { status: 403 }));
    const response = await GET(new Request("https://example.test/api/admin/otp/accounts/options"));
    expect(response.status).toBe(403);
    expect(mocks.auth).toHaveBeenCalledWith(expect.any(Request), { permission: "customers.write" });
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it("passes partial email searches and keeps admin inventory responses out of caches", async () => {
    mocks.list.mockResolvedValue({ items: [{ id: "test", email: "a+share@example.test", label: null }], hasMore: false });
    const response = await GET(new Request("https://example.test/api/admin/otp/accounts/options?search=a%2B"));
    expect(mocks.list).toHaveBeenCalledWith("a+");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await response.json()).items[0].email).toBe("a+share@example.test");
  });

  it("lists initial options without requiring a search term", async () => {
    await GET(new Request("https://example.test/api/admin/otp/accounts/options"));
    expect(mocks.list).toHaveBeenCalledWith("");
  });

  it("returns a safe failure instead of leaking a driver error", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.list.mockRejectedValue(new Error("secret=private-test-value"));
      const response = await GET(new Request("https://example.test/api/admin/otp/accounts/options"));
      expect(response.status).toBe(503);
      expect(await response.text()).not.toContain("private-test-value");
    } finally { log.mockRestore(); }
  });
});
