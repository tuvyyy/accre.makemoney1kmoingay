import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function read(relativePath: string) {
  return fs.readFileSync(path.join(process.cwd(), relativePath), "utf8");
}

describe("tracking business integrations", () => {
  it("keeps guest orders nullable while linking server-resolved visitor context", () => {
    const db = read("lib/db.ts");
    const route = read("app/api/orders/route.ts");
    expect(db).toContain("${customerId ?? null}");
    expect(db).toContain("visitor_id, visitor_session_id");
    expect(db).toContain('eventType: "ORDER_CREATED"');
    expect(route).toContain("resolveTrackingContext(request");
    expect(route).toContain("tracking?.context");
  });

  it("snapshots the authenticated customer without replacing visitor identity", () => {
    const login = read("app/api/auth/login/route.ts");
    expect(login).toContain("customerId: customer.id");
    expect(login).toContain("CUSTOMER_LOGIN_SUCCESS");
    expect(login).toContain("applyTrackingCookies(response, tracking)");
  });

  it("records payment success only inside verified payOS processing", () => {
    const service = read("lib/payments/payos-service.ts");
    const webhook = read("app/api/webhooks/payment/payos/route.ts");
    expect(service).toContain('eventType: "PAYMENT_SUCCESS"');
    expect(service.indexOf('eventType: "PAYMENT_SUCCESS"')).toBeGreaterThan(service.indexOf("if (!paymentEvent)"));
    expect(service.indexOf("if (duplicate)")).toBeLessThan(service.indexOf('eventType: "PAYMENT_SUCCESS"'));
    expect(webhook).not.toContain('eventType: "PAYMENT_SUCCESS"');
  });

  it("does not count admin routes as customer traffic", () => {
    const tracker = read("components/tracking/StorefrontActivityTracker.tsx");
    const parser = read("lib/tracking/events.ts");
    expect(tracker).toContain('pathname.startsWith("/admin/")');
    expect(parser).toContain('path.startsWith("/admin/")');
  });

  it("keeps the audit table append-only and private", () => {
    const original = read("supabase/migrations/015_security_hardening_v2.sql");
    const tracking = read("supabase/migrations/028_audit_activity_tracking.sql");
    expect(original).toContain("create trigger audit_logs_append_only");
    expect(tracking).toContain("alter table private.audit_logs");
    expect(tracking).not.toContain("drop table private.audit_logs");
    expect(tracking).toContain("revoke all on table private.%I from public, anon, authenticated");
  });
});
