import { beforeEach, describe, expect, it, vi } from "vitest";
const query = vi.hoisted(() => vi.fn());
vi.mock("@/lib/database", () => ({ withDatabaseReadRetry: (read: (sql: unknown) => unknown) => read(query) }));
import { hasStorefrontPreviewSession, isStorefrontPreviewCustomer } from "@/lib/storefront-preview";
import { normalizePortalLoginIdentifier } from "@/lib/otp/portal-policy";
beforeEach(() => query.mockReset());
describe("storefront preview authorization", () => {
  it("does not query for a missing token or invalid customer ID", async () => {
    expect(await hasStorefrontPreviewSession(undefined)).toBe(false);
    expect(await hasStorefrontPreviewSession("x".repeat(257))).toBe(false);
    expect(await isStorefrontPreviewCustomer("test@gmail.com")).toBe(false);
    expect(query).not.toHaveBeenCalled();
  });
  it("requires explicit server-side authorization and fails closed on DB errors", async () => {
    query.mockResolvedValueOnce([{ allowed: true }]).mockResolvedValueOnce([{ allowed: false }]).mockRejectedValueOnce(new Error("offline"));
    expect(await hasStorefrontPreviewSession("fixture-token")).toBe(true);
    expect(await hasStorefrontPreviewSession("fixture-token")).toBe(false);
    expect(await hasStorefrontPreviewSession("fixture-token")).toBe(false);
    const [parts, ...values] = query.mock.calls[0];
    expect(parts.join(" ")).toMatch(/revoked_at is null/);
    expect(parts.join(" ")).toMatch(/absolute_expires_at>now/);
    expect(values).not.toContain("fixture-token");
  });
  it("normalizes email and phone logins without changing phone registration", () => {
    expect(normalizePortalLoginIdentifier("  TEST@gmail.com ")).toBe("test@gmail.com");
    expect(normalizePortalLoginIdentifier("+84 368 878 419")).toBe("0368878419");
    expect(normalizePortalLoginIdentifier("invalid")).toBeNull();
    expect(normalizePortalLoginIdentifier("x".repeat(256))).toBeNull();
  });
});
