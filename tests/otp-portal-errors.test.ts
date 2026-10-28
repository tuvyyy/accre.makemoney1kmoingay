import { afterEach, describe, expect, it, vi } from "vitest";
import { portalError } from "@/lib/otp/portal-http";
import { PortalInputError } from "@/lib/otp/portal-service";

afterEach(() => vi.restoreAllMocks());

describe("OTP error reporting", () => {
  it("reports a missing column as a schema problem instead of a connection problem", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = Object.assign(new Error("column b.label does not exist"), { code: "42703" });
    const response = portalError(error, { admin: true, operation: "admin_customer_otp_details" });
    const body = await response.json();
    expect(response.status).toBe(503);
    expect(body.error).toBe("OTP_SCHEMA_MISMATCH");
    expect(body.message).toContain("Cấu trúc dữ liệu OTP");
    expect(body.message).not.toContain("kết nối lại");
    expect(body.message).not.toContain("b.label");
    expect(log).toHaveBeenCalledWith("OTP portal request failed", {
      code: "42703", operation: "admin_customer_otp_details", column: "b.label",
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
  it("keeps database details out of customer responses and logs only safe metadata", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = Object.assign(new Error("private secret=do-not-log, token=do-not-log"), { code: "42P01" });
    const body = await portalError(error).json();
    expect(body.error).toBe("OTP_SCHEMA_MISMATCH");
    expect(body.message).toContain("liên hệ shop");
    expect(JSON.stringify(body)).not.toContain("do-not-log");
    expect(log).toHaveBeenCalledWith("OTP portal request failed", { code: "42P01" });
  });
  it("distinguishes database privileges from schema and input problems", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const denied = await portalError(Object.assign(new Error("denied"), { code: "42501" }), { admin: true }).json();
    expect(denied.error).toBe("OTP_DATABASE_PERMISSION_DENIED");
    expect(denied.message).toContain("quyền");
    const invalid = portalError(new PortalInputError("Khách chưa được duyệt hoặc đang bị khóa."));
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).message).toBe("Khách chưa được duyệt hoặc đang bị khóa.");
  });
});
