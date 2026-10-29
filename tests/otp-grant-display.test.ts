import { describe, expect, it } from "vitest";
import { grantDisplay, type CustomerOtpGrant } from "@/lib/otp/grant-display";

const now = Date.parse("2026-10-29T08:00:00Z");
const day = 86_400_000;
const grant: CustomerOtpGrant = {
  id: "test", email: "shared@preview.invalid", label: null,
  status: "ACTIVE", account_status: "ACTIVE",
  expires_at: new Date(now + 30 * day).toISOString(),
};
const after = (offset: number) => ({ ...grant, expires_at: new Date(now + offset).toISOString() });

describe("customer grant countdown", () => {
  it("shows remaining days and the deadline in Vietnam time", () => {
    expect(grantDisplay(grant, now)).toMatchObject({ label: "Còn 30 ngày", tone: "active" });
    expect(grantDisplay(grant, now).deadline).toContain("15:00");
    expect(grantDisplay(grant, now).deadline).toContain("28/11/2026");
  });
  it("warns in the last three days and distinguishes less than a day", () => {
    expect(grantDisplay(after(3 * day), now)).toMatchObject({ label: "Còn 3 ngày", tone: "soon" });
    expect(grantDisplay(after(day), now).label).toBe("Còn 1 ngày");
    expect(grantDisplay(after(day - 1), now).label).toBe("Còn dưới 1 ngày");
    expect(grantDisplay(after(1), now).label).toBe("Còn dưới 1 ngày");
  });
  it("expires at the exact deadline and handles missing dates", () => {
    expect(grantDisplay(after(0), now).tone).toBe("expired");
    expect(grantDisplay(after(-1), now).label).toBe("Đã hết hạn");
    expect(grantDisplay({ ...grant, expires_at: "invalid" }, now)).toMatchObject({ label: "Chưa có hạn dùng", deadline: null });
  });
  it("never advertises usable days for a revoked grant or disabled account", () => {
    expect(grantDisplay({ ...grant, status: "REVOKED" }, now).label).toBe("Đã thu hồi");
    expect(grantDisplay({ ...grant, account_status: "DISABLED" }, now).label).toBe("Tạm ngừng");
  });
});
