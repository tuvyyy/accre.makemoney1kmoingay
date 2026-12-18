import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const preview = vi.hoisted(() => vi.fn());
vi.mock("@/lib/storefront-preview", () => ({ hasStorefrontPreviewSession: preview }));
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import {
  isStorefrontBlocked,
  isStorefrontPreviewPath,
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
    "/forgot-password",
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
  it.each(["/unrelated", "/admin%2f..%2fproducts"])("never opens %s with a preview session", async (path) => {
    preview.mockResolvedValue(true);
    expect((await proxy(new NextRequest("https://example.invalid" + path))).status).toBe(503);
    expect(preview).not.toHaveBeenCalled();
  });
  it.each([
    ["/checkout/plus", "GET"], ["/order/ABC/payment", "GET"],
    ["/api/orders", "POST"], ["/api/orders/ABC/cancel", "POST"],
    ["/api/account/support-cases", "POST"], ["/account/support", "GET"],
    ["/api/vouchers/validate", "POST"], ["/api/settings", "GET"],
  ])("forwards authorized preview %s %s to its existing handler", async (path, method) => {
    preview.mockResolvedValue(true);
    const response = await proxy(new NextRequest("https://example.invalid" + path, {
      method, headers: { cookie: "customer_session=verified-customer-token" },
    }));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(preview).toHaveBeenCalledWith("verified-customer-token");
  });
  it("covers the complete storefront without granting admin or unrelated access", () => {
    for (const path of ["/", "/order", "/ho-tro", "/huong-dan", "/product/plus", "/api/products", "/api/products/stream", "/api/products/plus", "/account", "/account/support/ABC"])
      expect(isStorefrontPreviewPath(path)).toBe(true);
    for (const path of ["/admin", "/api/admin/users", "/administrator", "/anything", "/ho-tro-other", "/checkout%2f..%2fadmin", "/api/orders-other", "/account-other"])
      expect(isStorefrontPreviewPath(path)).toBe(false);
    expect(isStorefrontBlocked("/envelope-textures/paper-main.webp")).toBe(false);
  });
  it("serves the site icons and manifest during maintenance", () => {
    for (const path of ["/icon.png", "/apple-touch-icon.png", "/apple-touch-icon-precomposed.png", "/manifest.json"])
      expect(isStorefrontBlocked(path)).toBe(false);
    expect(isStorefrontBlocked("/icon.png.html")).toBe(true);
  });
});
