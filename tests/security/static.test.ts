import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("security boundaries", () => {
  it("does not ship Supabase service-role or Data API clients", () => {
    const packageJson = read("package.json");
    const runtime = [read("lib/db.ts"), read("lib/payments/payos-service.ts"), read("lib/services/fulfillment-job-service.ts")].join("\n");
    expect(packageJson).not.toContain("@supabase/supabase-js");
    expect(runtime).not.toMatch(/supabaseAdminClient|SUPABASE_SERVICE_ROLE_KEY/);
  });

  it("verifies payOS before entering payment processing", () => {
    const route = read("app/api/webhooks/payment/payos/route.ts");
    expect(route.indexOf("verifyPayOSWebhook")).toBeLessThan(route.indexOf("confirmPaymentAndCreateFulfillmentJob"));
    expect(route).toContain("enforceRequestBodyLimit");
    expect(route.indexOf("schedulePostPaymentWork(result)")).toBeGreaterThan(
      route.indexOf("confirmPaymentAndCreateFulfillmentJob"),
    );
    expect(route).toContain('processFulfillmentJob(result.fulfillmentJob.id, "PAYOS_WEBHOOK_KICK")');
    expect(route).toContain("processTelegramNotificationBatch(10)");
  });

  it("does not let the legacy payment helper fabricate verified payOS data", () => {
    const service = read("lib/payments/payment-service.ts");
    expect(service).toContain("verifyPayOSWebhook(input.rawPayload)");
    expect(service.indexOf("verifyPayOSWebhook(input.rawPayload)")).toBeLessThan(
      service.indexOf("processVerifiedPayOSWebhook(verifiedData"),
    );
    expect(service).not.toContain('code: "00"');
  });

  it("reconciles local payment tests through an authenticated payOS lookup", () => {
    const service = read("lib/payments/payos-service.ts");
    const route = read("app/api/orders/[code]/payos/reconcile/route.ts");
    expect(service).toContain("paymentRequests.get(order.payos_order_code)");
    expect(service.indexOf("paymentRequests.get(order.payos_order_code)")).toBeLessThan(service.indexOf("return processVerifiedPayOSWebhook(verifiedData"));
    expect(route).toContain("getPublicOrderByCode");
    expect(route).toContain("requirePreauthCsrf");
    expect(route).toContain("consumeRateLimit");
  });

  it("lets admins check payOS without manually declaring an order paid", () => {
    const route = read("app/api/admin/orders/[code]/reconcile-payment/route.ts");
    expect(route).toContain("requireAdminApi(request, { mutation: true })");
    expect(route).toContain("requireEmergencyServerSecret(request)");
    expect(route).toContain("reconcilePayOSPaymentForOrder(code)");
    expect(route).not.toMatch(/update\s+private\.orders/i);
  });

  it("protects manually entered admin orders and records an audit trail", () => {
    const route = read("app/api/admin/orders/route.ts");
    expect(route).toContain("requireAdminApi(request, { mutation: true })");
    expect(route).toContain("enforceRequestBodyLimit");
    expect(route).toContain("ADMIN_MANUAL_ORDER_CREATED");
    expect(route).toContain("insert into private.audit_logs");
    expect(route).toContain("const costPrice = requestedCost");
    expect(route).toContain("requestedCost > sellPrice");
  });

  it("commits payment and outbox in one transaction", () => {
    const service = read("lib/payments/payos-service.ts");
    expect(service).toContain("withTransaction");
    expect(service).toContain("insert into private.payment_events");
    expect(service).toContain('const paidStatus = requiresAdmin ? "CHO_XU_LY_THU_CONG" : "DA_THANH_TOAN"');
    expect(service).toContain("insert into private.order_events");
    expect(service).toContain("insert into private.fulfillment_jobs");
    expect(service.indexOf("if (requiresAdmin)")).toBeLessThan(service.indexOf("insert into private.fulfillment_jobs"));
  });

  it("claims workers with skip locked and quarantines ambiguous results", () => {
    const worker = read("lib/services/fulfillment-job-service.ts");
    const readiness = read("lib/services/provider-fulfillment-readiness.ts");
    expect(worker).toContain("for update skip locked");
    expect(worker).toContain("getProviderFulfillmentBlock(order, { ignoreWalletLow: true })");
    expect(worker.indexOf("getProviderFulfillmentBlock(order, { ignoreWalletLow: true })")).toBeLessThan(worker.indexOf("getProductProviderAdapter(order.provider_code)"));
    expect(readiness).toContain("providerFulfillmentAllowedCodes");
    expect(worker).toContain("status = 'UNKNOWN'");
    expect(worker).toContain("automatic retry is disabled");
    expect(worker).toContain("readRemainingProviderBalance");
    expect(worker).toContain('remainingBalance > 0 ? "OK" : "LOW"');
  });

  it("never sends manual orders to provider adapters", () => {
    const worker = read("lib/services/fulfillment-job-service.ts");
    expect(worker).toContain('order.fulfillment_type === "MANUAL"');
    expect(worker.indexOf('order.fulfillment_type === "MANUAL"')).toBeLessThan(worker.indexOf("getProductProviderAdapter(order.provider_code)"));
    expect(worker).toContain("Manual orders never call provider APIs");
  });

  it("accepts checkout but defers provider work when automatic fulfillment is unsafe", () => {
    const db = read("lib/db.ts");
    const payment = read("lib/payments/payos-service.ts");
    const readiness = read("lib/services/provider-fulfillment-readiness.ts");
    expect(db).not.toContain("p.balance_status <> 'LOW'");
    expect(db).toContain("insert into private.orders");
    expect(readiness).toContain("!env.providerFulfillmentEnabled");
    expect(readiness).toContain('provider_balance_status?.toUpperCase() === "LOW"');
    expect(payment).toContain("const requiresAdmin = isManualFulfillment || Boolean(fulfillmentBlock)");
    expect(payment.indexOf("if (requiresAdmin)")).toBeLessThan(payment.indexOf("insert into private.fulfillment_jobs"));
  });

  it("keeps the Hit Meow key server-only and allowlists its host", () => {
    const env = read("lib/env.ts");
    const providers = read("lib/product-providers/index.ts");
    const security = read("lib/product-providers/security.ts");
    expect(env).toContain("process.env.HIT_MEOW_API_KEY");
    expect(env).not.toContain(["NEXT_PUBLIC", "HIT_MEOW_API_KEY"].join("_"));
    expect(providers).toContain('normalized === "HIT_MEOW"');
    expect(security).toContain('HIT_MEOW: new Set(["canboso.com"])');
    expect(env).toContain("process.env.LEHAI_PREMIUM_API_KEY");
    expect(env).not.toContain(["NEXT_PUBLIC", "LEHAI_PREMIUM_API_KEY"].join("_"));
    expect(providers).toContain('normalized === "LEHAI_PREMIUM"');
    expect(security).toContain('LEHAI_PREMIUM: new Set(["api.lehaipremium.me"])');
  });

  it("does not authorize delivery with order code alone", () => {
    const db = read("lib/db.ts");
    expect(db).toContain('order.payment_provider === "ADMIN_MANUAL"');
    expect(db).toContain("order_access_tokens");
    expect(db).toContain("const canReadDelivery = ownsOrder || validToken");
    expect(db).toContain("includeDelivery && order.status === \"DA_GIAO_HANG\"");
  });

  it("protects admin and cron routes with session MFA and bearer auth", () => {
    const auth = read("lib/api-auth.ts");
    expect(auth).toContain("!session.mfaVerified");
    expect(auth).toContain("authorization?.startsWith(\"Bearer \")");
    expect(auth).toContain("requireCsrf");
  });

  it("keeps admin sessions server-side and cookies hardened", () => {
    const session = read("lib/auth/session.ts");
    const adminUi = [read("components/admin/AdminLoginForm.tsx"), read("components/admin/AdminProductsManager.tsx")].join("\n");
    expect(session).toContain('"__Host-admin_session"');
    expect(session).toContain("httpOnly");
    expect(session).toContain('sameSite: "lax"');
    expect(session).toContain('path: "/"');
    expect(session).toContain("hashToken(rawToken)");
    expect(adminUi).not.toMatch(/ADMIN_ACTION_SECRET|sessionStorage/);
  });

  it("requires admin approval before customer sessions are issued", () => {
    const registerRoute = read("app/api/auth/register/route.ts");
    const loginRoute = read("app/api/auth/login/route.ts");
    const migration = read("supabase/migrations/024_customer_account_approval.sql");
    expect(registerRoute).not.toContain("createCustomerSession");
    expect(registerRoute).toContain("pendingApproval");
    expect(loginRoute).toContain('customer.approval_status === "PENDING"');
    expect(migration).toContain("customers_approval_status_check");
  });

  it("keeps production CSP free of unsafe-eval", () => {
    const config = read("next.config.ts");
    expect(config).toContain("production ? \"\" : \" 'unsafe-eval'\"");
    expect(config).toContain("frame-ancestors 'none'");
  });
});
