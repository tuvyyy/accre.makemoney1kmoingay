import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ query: vi.fn(), transaction: vi.fn() }));
vi.mock("@/lib/database", () => ({
  database: () => mocks.query,
  withTransaction: mocks.transaction,
}));
import { updatePortalGrant } from "@/lib/otp/portal-service";

describe("grant expiry validation", () => {
  const input = {
    customerId: "00000000-0000-4000-8000-000000000001",
    email: "shared@example.test",
    expiresAt: "2026-10-29T09:48:00+07:00",
  };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-29T04:51:35Z"));
    mocks.transaction.mockImplementation(work => work(mocks.query));
  });
  afterEach(() => vi.useRealTimers());

  it("rejects the reported elapsed deadline before touching the database", async () => {
    await expect(updatePortalGrant(input)).rejects.toThrow(/09:48:00.*11:51:35.*UTC\+7/);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it("distinguishes an invalid customer from an invalid expiry", async () => {
    await expect(updatePortalGrant({ ...input, customerId: "invalid" })).rejects.toThrow("Khách chưa hợp lệ");
    await expect(updatePortalGrant({ ...input, expiresAt: "invalid" })).rejects.toThrow("Ngày giờ hết hạn chưa hợp lệ");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("accepts a future Vietnam deadline and stores the equivalent UTC instant", async () => {
    mocks.query
      .mockResolvedValueOnce([{ id: "account-fixture", status: "ACTIVE", max_users: 2 }])
      .mockResolvedValueOnce([{ id: input.customerId }])
      .mockResolvedValueOnce([{ count: 0 }])
      .mockResolvedValueOnce([{ id: "grant-fixture" }]);
    await expect(updatePortalGrant({ ...input, expiresAt: "2026-11-29T09:48:00+07:00" }))
      .resolves.toEqual({ id: "grant-fixture" });
    expect(mocks.query.mock.calls[3].slice(1)).toEqual([
      input.customerId, "account-fixture", "2026-11-29T02:48:00.000Z",
    ]);
  });
});
