import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), list: vi.fn(), bulk: vi.fn(), queue: vi.fn(), enabled: vi.fn() }));
vi.mock("@/lib/api-auth", () => ({ requireAdminApi: mocks.auth }));
vi.mock("@/lib/chatgpt-monitor/service", () => ({ listMonitorSummaries: mocks.list, importMonitorCredentials: mocks.bulk, queueMonitorChecks: mocks.queue, setMonitorEnabled: mocks.enabled }));
import { GET, POST } from "@/app/api/admin/otp/chatgpt-monitor/route";
import { MonitorInputError } from "@/lib/chatgpt-monitor/import";

describe("monitor admin API", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.auth.mockResolvedValue(null); });
  const request = (body: unknown) => new Request("https://example.invalid/api/admin/otp/chatgpt-monitor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  it("requires a mutation permission and CSRF, and stops before reading secrets when denied", async () => {
    mocks.auth.mockResolvedValue(new Response(null, { status: 403 }));
    expect((await POST(request({ action: "import", credentials: "private" }))).status).toBe(403);
    expect(mocks.auth).toHaveBeenCalledWith(expect.any(Request), { permission: "catalog.write", mutation: true });
    expect(mocks.bulk).not.toHaveBeenCalled();
  });
  it("validates requested IDs and returns no-store summaries", async () => {
    expect((await GET(new Request("https://example.invalid?ids=invalid"))).status).toBe(400);
    expect(mocks.list).not.toHaveBeenCalled();
    mocks.list.mockResolvedValue({ items: [] });
    const response = await GET(new Request("https://example.invalid"));
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
  it("returns bounded input errors without exposing driver errors or credential parameters", async () => {
    mocks.bulk.mockRejectedValueOnce(new MonitorInputError("Dòng 2: email bị trùng trong danh sách."));
    expect((await POST(request({ action: "import", credentials: "private" }))).status).toBe(400);
    mocks.bulk.mockRejectedValueOnce(new Error("password=private-sensitive"));
    const response = await POST(request({ action: "import", credentials: "private" }));
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private-sensitive");
  });
});
