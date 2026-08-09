import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  conversionRate,
  parseActivityFilters,
  resolveTrackingRange,
  safeAdminMetadata,
} from "@/lib/tracking/admin-analytics";

function read(relativePath: string) {
  return fs.readFileSync(path.join(process.cwd(), relativePath), "utf8");
}

describe("admin tracking analytics", () => {
  it("resolves supported date ranges without accepting arbitrary values", () => {
    const now = new Date("2026-08-08T12:00:00.000Z");
    const range = resolveTrackingRange({ period: "30d" }, now);
    expect(range.period).toBe("30d");
    expect(range.to.getTime() - range.from.getTime()).toBe(30 * 86_400_000);
    expect(resolveTrackingRange({ period: "forever" }, now).period).toBe("7d");
  });

  it("never emits NaN for empty conversion data", () => {
    expect(conversionRate(0, 0)).toBe(0);
    expect(Number.isNaN(conversionRate(0, 0))).toBe(false);
  });

  it("normalizes invalid activity filters instead of crashing", () => {
    const range = resolveTrackingRange({ period: "7d" }, new Date("2026-08-08T12:00:00.000Z"));
    const filters = parseActivityFilters({ event: "PASSWORD_VIEW", product: "bad-id", page: "-10" }, range);
    expect(filters.eventType).toBeNull();
    expect(filters.productId).toBeNull();
    expect(filters.page).toBe(1);
  });

  it("redacts suspicious metadata keys before admin rendering", () => {
    expect(safeAdminMetadata({
      status: "PAID",
      password: "never-render",
      authorization: "Bearer secret",
      nested: { cookie: "secret", safe: "ok" },
    })).toEqual({ status: "PAID", nested: { safe: "ok" } });
  });

  it("keeps all list filtering and pagination in PostgreSQL", () => {
    const service = read("lib/tracking/admin-analytics.ts");
    expect(service).toContain("count(distinct visitor_id)");
    expect(service).toContain("session.is_bot = false");
    expect(service).toContain("limit ${PAGE_SIZE} offset ${offset}");
    expect(service).not.toContain(".filter((event)");
  });

  it("counts orders and successful payments once per order", () => {
    const analytics = read("lib/tracking/analytics.ts");
    const adminAnalytics = read("lib/tracking/admin-analytics.ts");
    expect(analytics).toMatch(/count\(distinct order_id\).*ORDER_CREATED/i);
    expect(analytics).toMatch(/count\(distinct order_id\).*PAYMENT_SUCCESS/i);
    expect(adminAnalytics).toMatch(/count\(distinct event\.order_id\).*ORDER_CREATED/i);
    expect(adminAnalytics).toMatch(/count\(distinct event\.order_id\).*PAYMENT_SUCCESS/i);
    expect(adminAnalytics).not.toContain("private.audit_logs event");
  });

  it("serializes first-party browser events so the visitor cookie is established once", () => {
    const client = read("lib/tracking/client.ts");
    expect(client).toContain("requestQueue = requestQueue");
    expect(client).toContain("enqueueActivityRequest(() => fetch");
    expect(client).toContain('credentials: "same-origin"');
  });

  it("does not select or render raw IP addresses", () => {
    const service = read("lib/tracking/admin-analytics.ts");
    const sessions = read("components/admin/activity/SessionsPanel.tsx");
    expect(service).toContain("session.ip_hash is not null as network_identity_recorded");
    expect(service).not.toMatch(/session\.ip_hash\s*(?:,|\bas\b)/i);
    expect(sessions).not.toContain("ip_hash");
    expect(sessions).not.toContain("Định danh mạng");
  });

  it("keeps the bot control out of the audit presentation", () => {
    const page = read("app/admin/activity/page.tsx");
    const panel = read("components/admin/activity/AuditPanel.tsx");
    expect(page).toContain('showBots={tab !== "audit"}');
    expect(panel).not.toContain('name="bots"');
  });

  it("keeps audit pages read-only and audit storage append-only", () => {
    const page = read("app/admin/activity/page.tsx");
    const panel = read("components/admin/activity/AuditPanel.tsx");
    const migration = read("supabase/migrations/015_security_hardening_v2.sql");
    expect(page).not.toMatch(/delete|update\s+private\.audit_logs/i);
    expect(panel).not.toMatch(/xóa nhật ký|clear logs/i);
    expect(migration).toContain("audit_logs_append_only");
  });

  it("protects the activity route through the existing admin layout", () => {
    const layout = read("app/admin/layout.tsx");
    expect(layout).toContain("getAdminSession");
    expect(layout).toContain('redirect("/admin-login")');
    expect(read("app/admin/activity/page.tsx")).not.toContain("createPublicClient");
  });

  it("links order drill-down by public order code", () => {
    const panels = read("components/admin/activity/SessionsPanel.tsx") + read("components/admin/activity/AuditPanel.tsx");
    expect(panels).toContain("/admin/orders/${event.order_code}");
    expect(panels).toContain("/admin/orders/${detail.order_code}");
  });
});
