import { describe, expect, it } from "vitest";
import { parseOtpLogFilters } from "@/lib/otp/request-log-service";
describe("OTP log filters", () => {
  it("includes the entire last day in Vietnam and excludes the next midnight", () => {
    expect(parseOtpLogFilters(new URLSearchParams({ fromDate: "2026-11-04", toDate: "2026-11-04" }))).toMatchObject({ from: "2026-11-03T17:00:00.000Z", to: "2026-11-04T17:00:00.000Z" });
  });
  const invalidFilters: Record<string, string>[] = [{ fromDate: "2026-02-30" }, { toDate: "invalid" }, { fromDate: "2026-11-05", toDate: "2026-11-04" }, { result: "unknown" }];
  it.each(invalidFilters)("rejects invalid filters %j", params => {
    expect(() => parseOtpLogFilters(new URLSearchParams(params))).toThrow();
  });
  it("bounds malformed and excessive pagination", () => {
    expect(parseOtpLogFilters(new URLSearchParams({ page: "not-a-number", pageSize: "100000" }))).toMatchObject({ page: 1, pageSize: 100 });
    expect(parseOtpLogFilters(new URLSearchParams({ page: "-3", pageSize: "-1" }))).toMatchObject({ page: 1, pageSize: 1 });
  });
});
