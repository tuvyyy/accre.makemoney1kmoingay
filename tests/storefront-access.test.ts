import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import {
  isStorefrontBlocked,
  storefrontMaintenanceEnabled,
} from "@/lib/storefront-access";

afterEach(() => vi.unstubAllEnvs());
describe("private storefront rollout", () => {
  it("rejects encoded traversal and assets that could hide a page", () => {
    expect(isStorefrontBlocked("/admin%2f..%2fproducts")).toBe(true);
    expect(isStorefrontBlocked("/fonts/hidden.html")).toBe(true);
    expect(isStorefrontBlocked("/catalog/openai.svg")).toBe(false);
  });
  it("closes the storefront by default and requires explicit reopening", () => {
    vi.stubEnv("STOREFRONT_MAINTENANCE_MODE", "");
    expect(storefrontMaintenanceEnabled()).toBe(true);
    vi.stubEnv("STOREFRONT_MAINTENANCE_MODE", "false");
    expect(storefrontMaintenanceEnabled()).toBe(false);
  });
  it.each([
    "/",
    "/products",
    "/product/example",
    "/checkout/example",
    "/order/123",
    "/account",
    "/forgot-password",
    "/anything",
    "/login/fake",
    "/administrator",
    "/admin-fake",
    "/products/example.png",
  ])("blocks direct entry to %s", (path) => {
    const response = proxy(
      new NextRequest("https://example.invalid" + path + "?admin=1"),
    );
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-type")).toContain("text/html");
  });
  it.each([
    "/login",
    "/register/",
    "/otp",
    "/otp/login",
    "/admin-login",
    "/admin",
    "/admin/users",
    "/api/auth/login",
    "/api/otp",
    "/api/admin/users",
    "/api/cron/expire-order-holds",
    "/api/webhooks/payment/payos",
    "/fonts/example.woff2",
  ])("keeps %s available for its existing authorization", (path) => {
    expect(isStorefrontBlocked(path)).toBe(false);
  });
  it.each([
    "/api/products",
    "/api/products/stream",
    "/api/orders",
    "/api/orders/123",
    "/api/account/support-cases",
    "/api/vouchers/validate",
    "/api/settings",
  ])("blocks commerce data and mutations at %s", async (path) => {
    const response = proxy(
      new NextRequest("https://example.invalid" + path, { method: "POST" }),
    );
    expect(response.status).toBe(503);
    expect((await response.json()).error).toBe("STOREFRONT_MAINTENANCE");
  });
  it("allows the original storefront behavior after reopening", () => {
    vi.stubEnv("STOREFRONT_MAINTENANCE_MODE", "false");
    expect(
      proxy(new NextRequest("https://example.invalid/products")).status,
    ).toBe(200);
  });
});
