import { afterEach, describe, expect, it, vi } from "vitest";
import { sheetDate, sheetInstant, sheetUsage } from "@/lib/otp/sheet-policy";
import { localOtpSheetEnabled } from "@/lib/otp/local-sheet-access";
import { grantIsUsable } from "@/lib/otp/portal-policy";
import { grantDisplay } from "@/lib/otp/grant-display";

afterEach(() => vi.unstubAllEnvs());
describe("OTP management sheet", () => {
  it("stores date-only inputs at Vietnam midnight and inclusive end of day", () => {
    expect(sheetInstant("2026-10-30")).toBe("2026-10-29T17:00:00.000Z");
    expect(sheetInstant("2026-10-30", true)).toBe("2026-10-30T16:59:59.999Z");
    expect(sheetDate("2026-10-29T18:00:00Z")).toBe("2026-10-30");
    expect(sheetInstant("2026-02-31")).toBeNull();
    expect(sheetInstant("invalid")).toBeNull();
  });
  it("counts elapsed and remaining days, including upcoming and expired grants", () => {
    const start = "2026-10-28T00:00:00+07:00", end = "2026-11-28T00:00:00+07:00";
    expect(sheetUsage(start, end, Date.parse("2026-10-30T00:00:00+07:00"))).toEqual({ used: 2, remaining: 29, upcoming: false });
    expect(sheetUsage(start, end, Date.parse(end))).toEqual({ used: 31, remaining: 0, upcoming: false });
    expect(sheetUsage(start, end, Date.parse(start) - 1)).toEqual({ used: 0, remaining: 31, upcoming: true });
    expect(sheetUsage(end, start, Date.now())).toBeNull();
  });
  it("only marks the isolated local database as a preview", () => {
    vi.stubEnv("NODE_ENV", "development"); vi.stubEnv("VERCEL", ""); vi.stubEnv("OTP_LOCAL_PREVIEW", "true");
    vi.stubEnv("DATABASE_URL", "postgres://test:test@127.0.0.1/accre_otp_preview");
    expect(localOtpSheetEnabled()).toBe(true);
    vi.stubEnv("NODE_ENV", "production"); expect(localOtpSheetEnabled()).toBe(false);
    vi.stubEnv("NODE_ENV", "development"); vi.stubEnv("DATABASE_URL", "postgres://test:test@remote.example/accre_otp_preview");
    expect(localOtpSheetEnabled()).toBe(false);
  });
  it("honors the sheet's start date both in availability and customer display", () => {
    const grant = { id: "test", email: "test@preview.invalid", label: null, status: "ACTIVE", account_status: "ACTIVE", assigned_at: "2026-11-01T00:00:00+07:00", expires_at: "2026-12-01T00:00:00+07:00" };
    expect(grantIsUsable(grant, Date.parse(grant.assigned_at) - 1)).toBe(false);
    expect(grantDisplay(grant, Date.parse(grant.assigned_at) - 1).label).toBe("Chưa tới ngày sử dụng");
    expect(grantIsUsable(grant, Date.parse(grant.assigned_at))).toBe(true);
  });
});
