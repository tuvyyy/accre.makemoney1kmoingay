import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), update: vi.fn(), get: vi.fn(), remove: vi.fn() }));
vi.mock("@/lib/api-auth", () => ({ requireAdminApi: mocks.auth }));
vi.mock("@/lib/otp/account-service", () => ({ updateAccount: mocks.update, getAccountById: mocks.get, deleteAccount: mocks.remove }));
import { PATCH } from "@/app/api/admin/otp/accounts/[id]/route";
import { MonitorInputError, validateMonitorPassword } from "@/lib/chatgpt-monitor/import";

describe("editing a ChatGPT password", () => {
  const id = "a1b2c3d4-1234-4567-89ab-abcdef123456";
  const props = { params: Promise.resolve({ id }) };
  const request = (body: unknown) => new Request(`https://example.invalid/api/admin/otp/accounts/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  beforeEach(() => { vi.clearAllMocks(); mocks.auth.mockResolvedValue(null); mocks.update.mockResolvedValue(true); });

  it("preserves special characters and whitespace and treats empty or absent passwords as unchanged", () => {
    expect(validateMonitorPassword(" pass|with\"symbols " )).toBe(" pass|with\"symbols ");
    expect(validateMonitorPassword("")).toBeNull();
    expect(validateMonitorPassword(undefined)).toBeNull();
    for (const value of [null, 123, {}, "long".repeat(300), "line\nbreak"]) expect(() => validateMonitorPassword(value)).toThrow(MonitorInputError);
  });
  it("requires catalog write permission and CSRF before saving", async () => {
    mocks.auth.mockResolvedValue(new Response(null, { status: 403 }));
    expect((await PATCH(request({ chatgptPassword: "sample" }), props)).status).toBe(403);
    expect(mocks.auth).toHaveBeenCalledWith(expect.any(Request), { permission: "catalog.write", mutation: true });
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("saves metadata and the password in one call, acknowledges the queued check and never echoes the password", async () => {
    const response = await PATCH(request({ label: "Kho 1", chatgptPassword: " private|password " }), props);
    expect(mocks.update).toHaveBeenCalledWith(id, { label: "Kho 1", chatgptPassword: " private|password " });
    expect(await response.json()).toEqual({ ok: true, checkQueued: true });
  });
  it("does not queue a new check when only editing metadata or leaving the password empty", async () => {
    for (const body of [{ label: "Kho 2" }, { label: "Kho 2", chatgptPassword: "" }]) {
      expect(await (await PATCH(request(body), props)).json()).toEqual({ ok: true, checkQueued: false });
    }
  });
  it("returns safe validation and missing-account errors", async () => {
    mocks.update.mockRejectedValueOnce(new MonitorInputError("Mật khẩu không hợp lệ."));
    expect((await PATCH(request({ chatgptPassword: 123 }), props)).status).toBe(400);
    mocks.update.mockResolvedValueOnce(false);
    expect((await PATCH(request({ chatgptPassword: "sample" }), props)).status).toBe(404);
    expect((await PATCH(request(null), props)).status).toBe(400);
  });
  it("does not reveal secrets in database failure messages", async () => {
    mocks.update.mockRejectedValue(new Error("driver query password=private-sensitive"));
    const response = await PATCH(request({ chatgptPassword: "private-sensitive" }), props);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private-sensitive");
  });
});
