import { describe, expect, it } from "vitest";
import { parseClientActivityBody, shouldDeduplicateOrderEvent, shouldSuppressPageView } from "@/lib/tracking/events";
import { sanitizeMetadata, sanitizeReferrer } from "@/lib/tracking/privacy";
import { rateLimitDecision } from "@/lib/security/rate-limit";

describe("activity event boundary", () => {
  it("suppresses a duplicate page view inside the short dedup window", () => {
    const now = new Date("2026-08-08T10:00:00.000Z");
    expect(shouldSuppressPageView(new Date(now.getTime() - 2_000), now)).toBe(true);
    expect(shouldSuppressPageView(new Date(now.getTime() - 11_000), now)).toBe(false);
  });

  it("deduplicates critical business events by their real order", () => {
    expect(shouldDeduplicateOrderEvent("ORDER_CREATED", "order-1")).toBe(true);
    expect(shouldDeduplicateOrderEvent("PAYMENT_SUCCESS", "order-1")).toBe(true);
    expect(shouldDeduplicateOrderEvent("PAYMENT_VIEW", "order-1")).toBe(false);
    expect(shouldDeduplicateOrderEvent("ORDER_CREATED", null)).toBe(false);
  });

  it("rejects invalid and admin activity events", () => {
    expect(parseClientActivityBody({ eventType: "PASSWORD_VIEW", path: "/products" })).toBeNull();
    expect(parseClientActivityBody({ eventType: "PAGE_VIEW", path: "/admin/orders" })).toBeNull();
  });

  it("accepts a safe allowlisted storefront event", () => {
    expect(parseClientActivityBody({
      eventType: "PRODUCT_VIEW",
      path: "/products?token=must-not-persist",
      productSlug: "chatgpt-plus",
      metadata: { source: "catalogue", ignored: "value" },
    })).toEqual({
      eventType: "PRODUCT_VIEW",
      path: "/products",
      productSlug: "chatgpt-plus",
      metadata: { source: "catalogue" },
    });
  });

  it("removes sensitive fields from nested metadata", () => {
    const sanitized = sanitizeMetadata({
      status: "PAID",
      password: "secret",
      apiKey: "secret",
      nested: { sessionToken: "secret", safe: "ok" },
      delivery_data: { content: "credential" },
    });
    expect(sanitized).toEqual({ status: "PAID", nested: { safe: "ok" } });
  });

  it("drops referrer queries that may contain tokens or PII", () => {
    expect(sanitizeReferrer("https://example.com/checkout?token=secret&email=a@example.com"))
      .toBe("https://example.com/checkout");
  });

  it("enforces the activity rate-limit decision", () => {
    expect(rateLimitDecision(120, false, 120)).toEqual({ allowed: true, remaining: 0 });
    expect(rateLimitDecision(121, false, 120).allowed).toBe(false);
    expect(rateLimitDecision(1, true, 120).allowed).toBe(false);
  });
});
