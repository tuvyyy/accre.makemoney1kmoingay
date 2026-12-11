import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ requestOtp: vi.fn(), identity: vi.fn() }));
vi.mock("@/lib/otp/portal-service", () => ({
  requestPortalOtp: mocks.requestOtp,
}));
vi.mock("@/lib/otp/portal-http", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/otp/portal-http")>()),
  portalIdentity: mocks.identity,
}));
import { POST } from "@/app/api/otp/route";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("OTP_MAINTENANCE_MODE", "false");
  mocks.identity.mockResolvedValue(null);
});
afterEach(() => vi.unstubAllEnvs());

describe("OTP always requires customer authentication", () => {
  it.each(["", "false", "true"])(
    "never falls back to public OTP with portal configuration %s",
    async (flag) => {
      vi.stubEnv("OTP_CUSTOMER_PORTAL_ENABLED", flag);
      const response = await POST(
        new Request("https://example.invalid/api/otp", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: "known-account@preview.invalid" }),
        }),
      );
      expect(response.status).toBe(401);
      const body = await response.json();
      expect(body.error).toBe("LOGIN_REQUIRED");
      expect(body.code).toBeUndefined();
      expect(mocks.requestOtp).not.toHaveBeenCalled();
      expect(response.headers.get("cache-control")).toBe("no-store");
    },
  );
});
