import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const preview = vi.hoisted(() => vi.fn());
vi.mock("@/lib/storefront-preview", () => ({ hasStorefrontPreviewSession: preview }));
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import {
  isStorefrontBlocked,
  isStorefrontPreviewRead,
  storefrontMaintenanceEnabled,
} from "@/lib/storefront-access";

afterEach(() => vi.unstubAllEnvs());
beforeEach(() => { vi.stubEnv("STOREFRONT_MAINTENANCE_MODE", "true"); preview.mockReset().mockResolvedValue(false); });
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
  ])("blocks direct entry to %s", async (path) => {
    const response = await proxy(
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
    const response = await proxy(
      new NextRequest("https://example.invalid" + path, { method: "POST" }),
    );
    expect(response.status).toBe(503);
    expect((await response.json()).error).toBe("STOREFRONT_MAINTENANCE");
  });
  it("allows the original storefront behavior after reopening", async () => {
    vi.stubEnv("STOREFRONT_MAINTENANCE_MODE", "false");
    expect(
      (await proxy(new NextRequest("https://example.invalid/products"))).status,
    ).toBe(200);
  });
  it("checks the actual session token and marks preview pages private", async () => {
    preview.mockResolvedValue(true);
    const response = await proxy(new NextRequest("https://example.invalid/?preview=1", {
      headers: { cookie: "customer_session=real-session-token; admin_session=fake" },
    }));
    expect(preview).toHaveBeenCalledWith("real-session-token");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("private, no-store");
    expect(response.headers.get("vercel-cdn-cache-control")).toBe("no-store");
    expect(response.headers.get("vary")).toContain("Cookie");
  });
  it("does not trust preview query strings, admin headers or fake cookies", async () => {
    const response = await proxy(new NextRequest("https://example.invalid/?preview=1&maintenance=false", {
      headers: { "x-admin": "true", "x-preview-customer": "allowed", cookie: "customer_session=fake" },
    }));
    expect(response.status).toBe(503);
  });
  it.each(["/checkout/test", "/api/orders", "/api/settings", "/account/support", "/admin%2f..%2fproducts"])("never opens %s with a preview session", async (path) => {
    preview.mockResolvedValue(true);
    expect((await proxy(new NextRequest("https://example.invalid" + path))).status).toBe(503);
    expect(preview).not.toHaveBeenCalled();
  });
  it("limits preview to catalogue reads, including product details and live refresh", () => {
    for (const path of ["/", "/product/plus", "/api/products", "/api/products/stream", "/api/products/plus", "/account"])
      expect(isStorefrontPreviewRead(path, "GET")).toBe(true);
    for (const method of ["POST", "PUT", "PATCH", "DELETE"])
      expect(isStorefrontPreviewRead("/api/products", method)).toBe(false);
    expect(isStorefrontBlocked("/envelope-textures/paper-main.webp")).toBe(false);
  });
});
