import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ query: vi.fn(), verify: vi.fn() }));
vi.mock("@/lib/database", () => ({ database: () => mocks.query, withTransaction: vi.fn() }));
vi.mock("@/lib/security/password", () => ({ verifyPassword: mocks.verify, hashPassword: vi.fn(), validatePassword: vi.fn() }));
import { authenticatePortalCustomer } from "@/lib/otp/portal-service";

describe("private login rejection diagnostics", () => {
  const account = { id: "fixture", phone: "0900000001", password_hash: "fixture-hash", approval_status: "APPROVED", is_active: true };
  beforeEach(() => { vi.clearAllMocks(); });

  it("rejects an invalid identifier without querying accounts", async () => {
    const rejected = vi.fn();
    expect(await authenticatePortalCustomer("invalid", "fixture-password", rejected)).toBeNull();
    expect(rejected).toHaveBeenCalledWith("INVALID_IDENTIFIER");
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it("distinguishes a missing account from an unconfigured password internally", async () => {
    const rejected = vi.fn();
    mocks.query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ ...account, password_hash: null }]);
    expect(await authenticatePortalCustomer(account.phone, "fixture-password", rejected)).toBeNull();
    expect(rejected).toHaveBeenLastCalledWith("ACCOUNT_NOT_FOUND");
    expect(await authenticatePortalCustomer(account.phone, "fixture-password", rejected)).toBeNull();
    expect(rejected).toHaveBeenLastCalledWith("PASSWORD_NOT_CONFIGURED");
    expect(mocks.verify).not.toHaveBeenCalled();
  });
  it("records only the reason on password mismatch and still returns null", async () => {
    const rejected = vi.fn();
    mocks.query.mockResolvedValue([account]); mocks.verify.mockResolvedValue(false);
    expect(await authenticatePortalCustomer(account.phone, "fixture-password", rejected)).toBeNull();
    expect(rejected).toHaveBeenCalledExactlyOnceWith("PASSWORD_MISMATCH");
    expect(mocks.verify).toHaveBeenCalledWith("fixture-hash", "fixture-password");
  });
  it("preserves successful authentication and supports existing callers", async () => {
    const rejected = vi.fn();
    mocks.query.mockResolvedValue([account]); mocks.verify.mockResolvedValue(true);
    expect((await authenticatePortalCustomer(account.phone, "fixture-password", rejected))?.id).toBe(account.id);
    expect(rejected).not.toHaveBeenCalled();
    expect((await authenticatePortalCustomer(account.phone, "fixture-password"))?.id).toBe(account.id);
  });
  it("authenticates an existing email-only customer with the same password checks", async () => {
    mocks.query.mockResolvedValue([{ ...account, phone: null, email: "test@gmail.com" }]);
    mocks.verify.mockResolvedValue(true);
    expect((await authenticatePortalCustomer(" TEST@gmail.com ", "fixture-password"))?.id).toBe(account.id);
    expect(mocks.verify).toHaveBeenCalledWith("fixture-hash", "fixture-password");
    expect(mocks.query.mock.calls[0]).toContain("test@gmail.com");
  });
});
