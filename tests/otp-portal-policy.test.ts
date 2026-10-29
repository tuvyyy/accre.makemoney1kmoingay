import { afterEach, describe, expect, it, vi } from "vitest";
import {
  grantIsUsable,
  normalizePhone,
  otpPortalEnabled,
  portalDate,
  portalExpiryError,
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
  it("explains an elapsed grant deadline using Vietnam time, including the reported case", () => {
    const now = Date.parse("2026-10-29T04:51:35Z");
    const message = portalExpiryError("2026-10-29T09:48:00+07:00", now);
    expect(message).toContain("09:48:00");
    expect(message).toContain("11:51:35");
    expect(message).toContain("29/10/2026");
    expect(message).toContain("UTC+7");
  });
  it("rejects invalid and exact-now deadlines and accepts future deadlines", () => {
    const now = Date.parse("2026-10-29T04:51:35Z");
    expect(portalExpiryError("invalid", now)).toBe("Ngày giờ hết hạn chưa hợp lệ.");
    expect(portalExpiryError("2026-10-29T11:51:35+07:00", now)).toBeTruthy();
    expect(portalExpiryError("2026-10-29T11:51:36+07:00", now)).toBeNull();
    expect(portalExpiryError("2026-11-29T09:48:00+07:00", now)).toBeNull();
  });
});
