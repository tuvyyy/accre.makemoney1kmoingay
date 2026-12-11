import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  requestOtp: vi.fn(),
  csrf: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({
  getAdminSession: mocks.admin,
  getCustomerSession: vi.fn(),
  requireCsrf: mocks.csrf,
  requirePreauthCsrf: mocks.csrf,
  createCustomerSession: vi.fn(),
  setSessionCookies: vi.fn(),
}));
vi.mock("@/lib/otp/portal-service", () => ({
  requestPortalOtp: mocks.requestOtp,
}));

import {
  otpMaintenanceAccess,
  requireOtpAvailability,
} from "@/lib/otp/maintenance";
import { POST as otp } from "@/app/api/otp/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as register } from "@/app/api/auth/register/route";
import { GET as accounts } from "@/app/api/otp/accounts/route";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("OTP_MAINTENANCE_MODE", "true");
  vi.stubEnv("OTP_CUSTOMER_PORTAL_ENABLED", "true");
  mocks.admin.mockResolvedValue(null);
});
afterEach(() => vi.unstubAllEnvs());
const request = () =>
  new Request("https://example.invalid/api/otp?admin=1&maintenance=false", {
    method: "POST",
    headers: { "content-type": "application/json", "x-admin": "true" },
    body: JSON.stringify({ email: "shared@preview.invalid" }),
  });

describe("OTP maintenance access", () => {
  it("leaves the existing flow alone when maintenance is off, without reading admin state", async () => {
    vi.stubEnv("OTP_MAINTENANCE_MODE", "false");
    expect(await otpMaintenanceAccess()).toBe("open");
    expect(await requireOtpAvailability()).toBeNull();
    expect(mocks.admin).not.toHaveBeenCalled();
  });
  it.each([
    null,
    { sessionId: "real", mfaVerified: false, role: "OWNER" },
    { sessionId: "real", mfaVerified: true, role: "VIEWER" },
    { sessionId: "real", mfaVerified: true, role: "OPS" },
    { sessionId: "dev-bypass", mfaVerified: true, role: "OWNER" },
  ])(
    "does not exempt an anonymous, incomplete or non-owner session: %j",
    async (admin) => {
      mocks.admin.mockResolvedValue(admin);
      expect(await otpMaintenanceAccess()).toBe("blocked");
    },
  );
  it("allows a verified owner to preview, while ordinary customer authorization remains separate", async () => {
    mocks.admin.mockResolvedValue({
      sessionId: "real",
      mfaVerified: true,
      role: "OWNER",
    });
    expect(await otpMaintenanceAccess()).toBe("preview");
    expect(await requireOtpAvailability()).toBeNull();
  });
  it("keeps maintenance closed when reading the admin session fails", async () => {
    mocks.admin.mockRejectedValue(new Error("database offline"));
    const response = await requireOtpAvailability();
    expect(response?.status).toBe(503);
    expect(response?.headers.get("cache-control")).toBe("no-store");
    expect(response?.headers.get("retry-after")).toBe("60");
  });
  it.each(["true", "false"])(
    "blocks direct OTP calls before generating a code, with portal flag %s",
    async (flag) => {
      vi.stubEnv("OTP_CUSTOMER_PORTAL_ENABLED", flag);
      const response = await otp(request());
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({
        ok: false,
        error: "OTP_MAINTENANCE",
      });
      expect(mocks.requestOtp).not.toHaveBeenCalled();
      expect(mocks.csrf).not.toHaveBeenCalled();
    },
  );
  it.each([login, register])(
    "blocks customer authentication endpoints during maintenance",
    async (handler) => {
      const response = await handler(request());
      expect(response.status).toBe(503);
      expect(mocks.csrf).not.toHaveBeenCalled();
    },
  );
  it("blocks account-list APIs too", async () => {
    expect((await accounts()).status).toBe(503);
  });
});
