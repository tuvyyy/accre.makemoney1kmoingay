import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/otp/authorization", () => ({ requestPublicOtp: mocks.request }));
import { POST } from "@/app/api/otp/route";

describe("public OTP availability", () => {
  beforeEach(() => { vi.clearAllMocks(); });
  const request = () => new Request("https://example.com/api/otp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "test@example.invalid" }) });
  it("returns the real remaining TOTP window", async () => {
    mocks.request.mockResolvedValue({ ok: true, code: "123456", secondsRemaining: 4 });
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ code: "123456", secondsRemaining: 4 });
  });
  it("returns a retryable message during a database outage without leaking account data", async () => {
    mocks.request.mockRejectedValue(Object.assign(new Error("private database details"), { code: "57014" }));
    const logger = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await POST(request());
      expect(response.status).toBe(503);
      expect(response.headers.get("retry-after")).toBe("5");
      const body = await response.text();
      expect(body).toContain("SERVICE_UNAVAILABLE");
      expect(body).not.toContain("private database details");
      expect(body).not.toContain("123456");
    } finally { logger.mockRestore(); }
  });
});
