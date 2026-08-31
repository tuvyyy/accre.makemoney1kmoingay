import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { evaluateWarrantyEligibility } from "@/lib/services/warranty-eligibility";
import {
  canTransitionSupportCase,
  determineSupportRequestKind,
  isTerminalSupportCase,
} from "@/lib/services/support-case-state";
import { isOrderAuthorizedForSupport } from "@/lib/support-cases/policy";
import { mapPublicSupportCase } from "@/lib/support-cases/public";
import { parseSupportCaseCreateBody, parseSupportMessage } from "@/lib/validations/support-case";
import type { Order, OrderFulfillmentRecord, SupportCase, SupportCaseEvent } from "@/types";

const migration = readFileSync("supabase/migrations/035_support_case_engine.sql", "utf8");
const routes = [
  "app/api/account/support-cases/route.ts",
  "app/api/orders/[code]/support-cases/route.ts",
  "app/api/admin/support-cases/route.ts",
  "app/api/admin/support-cases/[caseCode]/route.ts",
].map((file) => readFileSync(file, "utf8")).join("\n");

function order(overrides: Partial<Order> = {}): Order {
  return {
    id: "10000000-0000-4000-8000-000000000001", order_code: "DH1", customer_id: null,
    visitor_id: null, visitor_session_id: null, customer_name: "Test", customer_contact: "",
    customer_note: null, product_id: null, shop_product_id: null, provider_product_id: null,
    provider_id: null, external_product_id: null, product_name: "GPT Plus",
    list_price_snapshot: 1, discount_amount: 0, voucher_id: null,
    voucher_code_snapshot: null, sell_price: 1,
    cost_price: 1, profit: 0, warranty_policy_snapshot: "Bảo hành 7 ngày",
    delivered_at: "2026-08-10T00:00:00.000Z", warranty_started_at: "2026-08-10T00:00:00.000Z",
    warranty_expires_at: "2026-08-17T00:00:00.000Z", payment_content: "DH1",
    payment_provider: "PAYOS", payment_status: "PAID", payos_order_code: null,
    payos_checkout_url: null, payos_qr_code: null, payos_payment_link_id: null,
    paid_amount: 1, paid_at: null, payment_raw: null, status: "DA_GIAO_HANG",
    fulfillment_type: "API", delivery_data: null, api_result: null, note: null,
    created_at: "2026-08-10T00:00:00.000Z", updated_at: "2026-08-10T00:00:00.000Z",
    ...overrides,
  };
}

function fulfillment(overrides: Partial<OrderFulfillmentRecord> = {}): OrderFulfillmentRecord {
  return {
    id: "20000000-0000-4000-8000-000000000001", order_id: "10000000-0000-4000-8000-000000000001",
    order_code: "DH1", record_type: "ORIGINAL", replacement_of_id: null,
    shop_product_id_snapshot: null, shop_product_name_snapshot: "GPT Plus",
    provider_id: "30000000-0000-4000-8000-000000000001", provider_code_snapshot: "SECRET_PROVIDER",
    provider_name_snapshot: "Secret Provider", provider_product_id: null,
    external_product_id_snapshot: "external-secret", provider_product_name_snapshot: "Provider GPT",
    provider_order_id: "provider-order-secret", cost_price_snapshot: 10, sell_price_snapshot: 20,
    warranty_policy_snapshot: "Bảo hành 7 ngày", delivered_at: "2026-08-10T00:00:00.000Z",
    metadata: {}, created_at: "2026-08-10T00:00:00.000Z", ...overrides,
  };
}

function supportCase(overrides: Partial<SupportCase> = {}): SupportCase {
  return {
    id: "40000000-0000-4000-8000-000000000001", case_code: "BH-202608-ABC234",
    order_id: "10000000-0000-4000-8000-000000000001", order_code_snapshot: "DH1",
    customer_id: null, target_fulfillment_record_id: fulfillment().id, request_kind: "WARRANTY",
    issue_type: "PRODUCT_STOPPED", subject: null, description: "Sản phẩm đã ngừng hoạt động.",
    eligibility_status: "ELIGIBLE", status: "NEW", resolution_type: null, resolution_note: null,
    customer_last_message_at: null, admin_last_action_at: null,
    created_at: "2026-08-12T00:00:00.000Z", updated_at: "2026-08-12T00:00:00.000Z",
    resolved_at: null, ...overrides,
  };
}

describe("warranty eligibility", () => {
  it("handles active, expired, none, login, full and undelivered policies", () => {
    expect(evaluateWarrantyEligibility({ order: order(), fulfillmentRecord: fulfillment(), currentTime: new Date("2026-08-12") }).status).toBe("ELIGIBLE");
    expect(evaluateWarrantyEligibility({ order: order(), fulfillmentRecord: fulfillment(), currentTime: new Date("2026-08-20") }).status).toBe("EXPIRED");
    expect(evaluateWarrantyEligibility({ order: order({ warranty_policy_snapshot: "Không bảo hành" }), fulfillmentRecord: fulfillment({ warranty_policy_snapshot: "Không bảo hành" }) }).status).toBe("NO_WARRANTY");
    expect(evaluateWarrantyEligibility({ order: order({ warranty_policy_snapshot: "Bảo hành login" }), fulfillmentRecord: fulfillment({ warranty_policy_snapshot: "Bảo hành login" }) }).status).toBe("MANUAL_REVIEW");
    const full = evaluateWarrantyEligibility({ order: order({ warranty_policy_snapshot: "Bảo hành full", warranty_expires_at: null }), fulfillmentRecord: fulfillment({ warranty_policy_snapshot: "Bảo hành full" }) });
    expect(full.status).toBe("ELIGIBLE"); expect(full.expiresAt).toBeNull();
    expect(evaluateWarrantyEligibility({ order: order({ status: "DA_THANH_TOAN", delivered_at: null }), fulfillmentRecord: null }).status).toBe("NOT_DELIVERED");
    expect(evaluateWarrantyEligibility({ order: order({ warranty_policy_snapshot: "Legacy mystery" }), fulfillmentRecord: fulfillment({ warranty_policy_snapshot: "Legacy mystery" }) }).status).toBe("MANUAL_REVIEW");
  });
});

describe("support case workflow", () => {
  it("determines request kind server-side and enforces transitions", () => {
    expect(determineSupportRequestKind("LOGIN_FAILED")).toBe("WARRANTY");
    expect(determineSupportRequestKind("NOT_RECEIVED")).toBe("SUPPORT");
    expect(canTransitionSupportCase("NEW", "IN_REVIEW")).toBe(true);
    expect(canTransitionSupportCase("NEW", "RESOLVED")).toBe(false);
    expect(isTerminalSupportCase("RESOLVED")).toBe(true);
  });

  it("uses customer ownership or the scoped guest token result", () => {
    expect(isOrderAuthorizedForSupport({ customer_id: "customer-a" }, { customerId: "customer-a" }, false)).toBe(true);
    expect(isOrderAuthorizedForSupport({ customer_id: "customer-a" }, { customerId: "customer-b" }, false)).toBe(false);
    expect(isOrderAuthorizedForSupport({ customer_id: null }, { accessToken: "opaque" }, true)).toBe(true);
  });

  it("rejects arbitrary fields, HTML and bad messages", () => {
    expect(parseSupportCaseCreateBody({ issue_type: "OTHER", description: "A valid plain text problem", provider: "SECRET" }).ok).toBe(false);
    expect(parseSupportCaseCreateBody({ issue_type: "OTHER", description: "<b>unsafe input</b>" }).ok).toBe(false);
    expect(parseSupportMessage("not-an-object")).toBeNull();
    expect(parseSupportMessage({ message: "<script>alert(1)</script>" })).toBeNull();
  });
});

describe("support case privacy and database guarantees", () => {
  it("serializes only customer-visible safe fields", () => {
    const events: SupportCaseEvent[] = [{
      id: 1, case_id: supportCase().id, event_type: "ELIGIBILITY_EVALUATED", actor_type: "SYSTEM",
      actor_id: null, visibility: "CUSTOMER", message: null,
      metadata: { status: "ELIGIBLE", reason: "WITHIN_WARRANTY_WINDOW", providerOrderId: "secret", token: "secret" },
      created_at: "2026-08-12T00:00:00.000Z",
    }, {
      id: 2, case_id: supportCase().id, event_type: "INTERNAL_NOTE", actor_type: "ADMIN",
      actor_id: null, visibility: "INTERNAL", message: "Provider secret note",
      metadata: { providerCode: "SECRET_PROVIDER", costPrice: 10 }, created_at: "2026-08-12T01:00:00.000Z",
    }];
    const json = JSON.stringify(mapPublicSupportCase(supportCase(), "GPT Plus", events));
    for (const forbidden of ["SECRET_PROVIDER", "providerOrderId", "costPrice", "Provider secret note", "token"]) {
      expect(json).not.toContain(forbidden);
    }
    expect(json).toContain("GPT Plus");
  });

  it("keeps events append-only and active cases race-safe", () => {
    expect(migration).toContain("support_cases_one_active_issue_idx");
    expect(migration).toContain("where status in ('NEW', 'IN_REVIEW', 'WAITING_PROVIDER', 'WAITING_CUSTOMER')");
    expect(migration).toContain("before update or delete on private.support_case_events");
    expect(migration).toContain("terminal support cases are immutable");
    expect(migration).toContain("target_fulfillment_record_id");
    expect(readFileSync("lib/db/support-cases.ts", "utf8")).toContain("order by delivered_at desc, created_at desc, id desc");
    expect(readFileSync("lib/db/support-cases.ts", "utf8")).toContain("on conflict do nothing");
  });

  it("protects APIs with customer/guest/admin auth, CSRF, limits and server pagination", () => {
    expect(routes).toContain("requireCsrf(request, \"customer\")");
    expect(routes).toContain("requirePreauthCsrf(request)");
    expect(routes).toContain("getOrderAuthorization");
    expect(routes).toContain('requireAdminApi(request, { permission: "support.write", mutation: true })');
    expect(routes).toContain("consumeRateLimit");
    expect(routes).toContain("page_size");
  });
});
