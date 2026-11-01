import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { portalDateTimeInput, portalRenewalExpiry } from "@/lib/otp/portal-policy";

const mocks = vi.hoisted(() => ({ query: vi.fn(), transaction: vi.fn(), audit: vi.fn() }));
vi.mock("@/lib/database", () => ({ database: () => mocks.query, withTransaction: mocks.transaction }));
vi.mock("@/lib/security/audit", () => ({ writeAuditLog: mocks.audit }));
import { managePortalGrant, updatePortalGrant } from "@/lib/otp/portal-service";

const customerId = "00000000-0000-4000-8000-000000000001";
const grantId = "00000000-0000-4000-8000-000000000002";
const accountId = "00000000-0000-4000-8000-000000000003";
const expiresAt = "2026-11-01T23:59:59+07:00";
const assignedAt = "2026-10-01T00:00:00+07:00";
const input = { action: "RENEW" as const, customerId, grantId, expectedExpiresAt: expiresAt };

beforeEach(() => {
  vi.resetAllMocks(); vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-01T04:30:00Z"));
  mocks.transaction.mockImplementation(work => work(mocks.query));
});
afterEach(() => vi.useRealTimers());

function existing(overrides: Record<string, unknown> = {}, accountStatus = "ACTIVE", capacity = 0) {
  mocks.query.mockResolvedValueOnce([{ account_id: accountId }])
    .mockResolvedValueOnce([{ status: accountStatus, max_users: 2 }])
    .mockResolvedValueOnce([{ is_active: true, approval_status: "APPROVED" }])
    .mockResolvedValueOnce([{ status: "ACTIVE", assigned_at: assignedAt, expires_at: expiresAt, ...overrides }])
    .mockResolvedValueOnce([{ count: capacity }]).mockResolvedValueOnce([]);
}

describe("Vietnam calendar month renewal", () => {
  it("adds onto the existing deadline when paid early, preserving Vietnam time", () => {
    expect(portalRenewalExpiry(expiresAt)).toBe("2026-12-01T16:59:59.000Z");
    expect(portalDateTimeInput(expiresAt)).toBe("2026-11-01T23:59:59");
  });
  it("starts from now after expiry, instead of charging for elapsed days", () => {
    expect(portalRenewalExpiry("2026-10-01T16:59:59Z")).toBe("2026-12-01T04:30:00.000Z");
  });
  it.each([
    ["2027-01-31T23:59:59+07:00", "2027-02-28T16:59:59.000Z"],
    ["2028-01-31T23:59:59+07:00", "2028-02-29T16:59:59.000Z"],
    ["2026-12-31T23:59:59+07:00", "2027-01-31T16:59:59.000Z"],
    ["2027-03-31T00:00:01+07:00", "2027-04-29T17:00:01.000Z"],
  ])("clamps month ends without overflowing: %s", (before, after) => {
    expect(portalRenewalExpiry(before)).toBe(after);
  });
});

describe("existing customer grant changes", () => {
  it("renews the same grant, preserving its start and auditing both deadlines", async () => {
    existing();
    expect(await managePortalGrant(input, customerId)).toEqual({ id: grantId, expiresAt: "2026-12-01T16:59:59.000Z" });
    expect(mocks.query.mock.calls[5].slice(1)).toEqual(["2026-12-01T16:59:59.000Z", grantId, customerId]);
    expect(mocks.query.mock.calls[5][0].join("")).not.toContain("assigned_at=");
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ sql: mocks.query, eventType: "ADMIN_OTP_GRANT_RENEW", metadata: expect.objectContaining({ before: expect.objectContaining({ expiresAt }), after: expect.objectContaining({ expiresAt: "2026-12-01T16:59:59.000Z" }) }) }));
  });
  it("resets the start only when renewing an expired grant", async () => {
    const expired = "2026-10-31T16:59:59Z"; existing({ expires_at: expired });
    await managePortalGrant({ ...input, expectedExpiresAt: expired });
    expect(mocks.query.mock.calls[5].slice(1, 3)).toEqual(["2026-12-01T04:30:00.000Z", "2026-11-01T04:30:00.000Z"]);
  });
  it("edits the deadline without adding another account or changing its start", async () => {
    existing();
    await managePortalGrant({ ...input, action: "UPDATE", expiresAt: "2026-11-15T23:59:59+07:00" });
    expect(mocks.query.mock.calls[5].slice(1)).toEqual(["2026-11-15T16:59:59.000Z", grantId, customerId]);
    expect(mocks.query.mock.calls[5][0].join("")).not.toContain("assigned_at=");
  });
  it("prevents a duplicate renewal from a stale page", async () => {
    existing({ expires_at: "2026-12-01T16:59:59Z" });
    await expect(managePortalGrant(input)).rejects.toThrow("Gói đã thay đổi");
    expect(mocks.query).toHaveBeenCalledTimes(4); expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("rejects a grant belonging to another customer before updating anything", async () => {
    mocks.query.mockResolvedValueOnce([]);
    await expect(managePortalGrant(input)).rejects.toThrow("Không tìm thấy gói của khách");
    expect(mocks.query.mock.calls[0].slice(1)).toEqual([grantId, customerId]);
    expect(mocks.query).toHaveBeenCalledTimes(1);
  });
  it("does not revive a removed grant", async () => {
    existing({ status: "REVOKED" });
    await expect(managePortalGrant(input)).rejects.toThrow("bị xóa");
    expect(mocks.query).toHaveBeenCalledTimes(4);
  });
  it("rejects renewal on a paused account or a full account", async () => {
    existing({}, "DISABLED");
    await expect(managePortalGrant(input)).rejects.toThrow("tạm dừng");
    mocks.query.mockReset(); existing({}, "ACTIVE", 2);
    await expect(managePortalGrant(input)).rejects.toThrow("đủ số khách");
    expect(mocks.query).toHaveBeenCalledTimes(5);
  });
  it("allows removing access on a paused account and retains all history", async () => {
    existing({}, "DISABLED");
    await managePortalGrant({ ...input, action: "REVOKE" });
    expect(mocks.query.mock.calls[4][0].join("")).toContain("set status='REVOKED'");
    expect(mocks.query.mock.calls[4].slice(1)).toEqual([grantId, customerId]);
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ eventType: "ADMIN_OTP_GRANT_REVOKE" }));
  });
  it("rejects expired edit deadlines before any database mutation", async () => {
    await expect(managePortalGrant({ ...input, action: "UPDATE", expiresAt: "2026-10-01T00:00:00Z" })).rejects.toThrow("phải sau giờ hiện tại");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("does not silently overwrite an existing active grant through the add form", async () => {
    mocks.query.mockResolvedValueOnce([{ id: accountId, status: "ACTIVE", max_users: 2 }])
      .mockResolvedValueOnce([{ id: customerId }]).mockResolvedValueOnce([{ count: 0 }]).mockResolvedValueOnce([]);
    await expect(updatePortalGrant({ customerId, email: "shared@preview.invalid", expiresAt })).rejects.toThrow("Chọn Gia hạn 1 tháng hoặc Sửa hạn");
  });
});
