import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ sql: vi.fn(), csrf: vi.fn(), maintenance: vi.fn(), limit: vi.fn() }));
vi.mock("@/lib/database", () => ({ database: () => mocks.sql }));
vi.mock("@/lib/auth/session", () => ({ requirePreauthCsrf: mocks.csrf, getCustomerSession: vi.fn() }));
vi.mock("@/lib/otp/maintenance", () => ({ requireOtpAvailability: mocks.maintenance }));
vi.mock("@/lib/security/rate-limit", () => ({ consumeRateLimit: mocks.limit }));
vi.mock("@/lib/otp/portal-policy", async importOriginal => ({ ...(await importOriginal<object>()), otpPortalEnabled: () => true }));
import { POST } from "@/app/api/auth/register/availability/route";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.csrf.mockResolvedValue(null);
  mocks.maintenance.mockResolvedValue(null);
  mocks.limit.mockResolvedValue({ allowed: true });
  mocks.sql.mockResolvedValue([{ phone_exists: false, email_exists: true }]);
});

const request = (body: unknown) => new Request("http://localhost:3000/api/auth/register/availability", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});

describe("registration field availability", () => {
  it("does not query accounts when CSRF or maintenance blocks the request", async () => {
    mocks.csrf.mockResolvedValue(new Response(null, { status: 403 }));
    expect((await POST(request({ email: "test@example.com" }))).status).toBe(403);
    expect(mocks.sql).not.toHaveBeenCalled();
    mocks.maintenance.mockResolvedValue(new Response(null, { status: 503 }));
    expect((await POST(request({ email: "test@example.com" }))).status).toBe(503);
    expect(mocks.sql).not.toHaveBeenCalled();
  });
  it("checks either field independently and only returns availability flags", async () => {
    const email = await POST(request({ email: " TEST@EXAMPLE.COM " }));
    expect(await email.json()).toEqual({ ok: true, available: { phone: null, email: false } });
    const phone = await POST(request({ phone: "+84 900 000 001" }));
    expect(await phone.json()).toEqual({ ok: true, available: { phone: true, email: null } });
    expect(phone.headers.get("cache-control")).toBe("no-store");
  });
  it.each([{}, { phone: "bad" }, { email: "bad" }, { email: "valid@example.com", phone: 0 }])("rejects malformed checks: %j", async body => {
    expect((await POST(request(body))).status).toBe(400);
    expect(mocks.sql).not.toHaveBeenCalled();
  });
  it("rate limits public lookups before querying accounts", async () => {
    mocks.limit.mockResolvedValue({ allowed: false, retryAfter: 20 });
    const response = await POST(request({ email: "test@example.com" }));
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("20");
    expect(mocks.sql).not.toHaveBeenCalled();
  });
  it("falls back to contact column if migration 072 phone column is not yet present", async () => {
    mocks.sql
      .mockRejectedValueOnce(Object.assign(new Error('column "phone" does not exist'), { code: "42703" }))
      .mockResolvedValueOnce([{ phone_exists: false, email_exists: false }]);
    const response = await POST(request({ phone: "0368878419", email: "pivy3617@gmail.com" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, available: { phone: true, email: true } });
    expect(mocks.sql).toHaveBeenCalledTimes(2);
  });
});
