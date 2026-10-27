import { afterEach, describe, expect, it, vi } from "vitest";
import {
  grantIsUsable,
  normalizePhone,
  otpPortalEnabled,
  portalDate,
} from "@/lib/otp/portal-policy";

afterEach(() => vi.unstubAllEnvs());
describe("OTP customer portal boundaries", () => {
  it("enables customer login by default, including when configuration is missing", () => {
    vi.stubEnv("OTP_CUSTOMER_PORTAL_ENABLED", "");
    expect(otpPortalEnabled()).toBe(true);
    vi.stubEnv("OTP_CUSTOMER_PORTAL_ENABLED", "true");
    expect(otpPortalEnabled()).toBe(true);
    vi.stubEnv("OTP_CUSTOMER_PORTAL_ENABLED", "false");
    expect(otpPortalEnabled()).toBe(false);
  });
  it("normalizes the two supported Vietnam phone prefixes", () => {
    expect(normalizePhone("+84 912-345-678")).toBe("0912345678");
    expect(normalizePhone("0912345678")).toBe("0912345678");
    expect(normalizePhone("not-a-phone")).toBeNull();
  });
  it("expires at the exact deadline, independently of login state", () => {
    const grant = {
      status: "ACTIVE",
      account_status: "ACTIVE",
      expires_at: "2026-10-23T08:00:00Z",
    };
    expect(grantIsUsable(grant, Date.parse(grant.expires_at) - 1)).toBe(true);
    expect(grantIsUsable(grant, Date.parse(grant.expires_at))).toBe(false);
    expect(grantIsUsable({ ...grant, status: "REVOKED" }, 0)).toBe(false);
    expect(grantIsUsable({ ...grant, account_status: "DISABLED" }, 0)).toBe(
      false,
    );
    expect(grantIsUsable({ ...grant, expires_at: "invalid" }, 0)).toBe(false);
  });
  it("renders full local dates in Vietnam regardless of the host timezone", () => {
    const text = portalDate("2026-10-23T08:01:02Z");
    expect(text).toContain("15:01:02");
    expect(text).toContain("23/10/2026");
    expect(portalDate(null)).toBe("—");
  });
});
