import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mapPublicSupportCase } from "@/lib/support-cases/public";
import type { SupportCase, SupportCaseEvent } from "@/types";

const read = (path: string) => readFileSync(path, "utf8");
const migration = read("supabase/migrations/036_support_case_replacements.sql");
const replacementService = read("lib/services/support-case-replacement-service.ts");
const supportQueries = read("lib/db/support-cases.ts");
const replacementRoute = read("app/api/admin/support-cases/[caseCode]/replacements/route.ts");
const accountRoutes = [
  "app/api/account/support-cases/route.ts",
  "app/api/account/support-cases/[caseCode]/route.ts",
  "app/api/account/support-cases/[caseCode]/messages/route.ts",
].map(read).join("\n");
const guestRoutes = [
  "app/api/orders/[code]/support-cases/route.ts",
  "app/api/orders/[code]/support-cases/[caseCode]/route.ts",
  "app/api/orders/[code]/support-cases/[caseCode]/messages/route.ts",
].map(read).join("\n");

function supportCase(overrides: Partial<SupportCase> = {}): SupportCase {
  return {
    id: "40000000-0000-4000-8000-000000000001",
    case_code: "BH-202608-ABC234",
    order_id: "10000000-0000-4000-8000-000000000001",
    order_code_snapshot: "DH1",
    customer_id: null,
    target_fulfillment_record_id: "20000000-0000-4000-8000-000000000001",
    request_kind: "WARRANTY",
    issue_type: "PRODUCT_STOPPED",
    subject: null,
    description: "Sản phẩm đã ngừng hoạt động.",
    eligibility_status: "ELIGIBLE",
    status: "RESOLVED",
    resolution_type: "REPLACED",
    resolution_note: "Shop đã cấp sản phẩm thay thế.",
    customer_last_message_at: null,
    admin_last_action_at: "2026-08-13T00:00:00.000Z",
    created_at: "2026-08-12T00:00:00.000Z",
    updated_at: "2026-08-13T00:00:00.000Z",
    resolved_at: "2026-08-13T00:00:00.000Z",
    ...overrides,
  };
}

describe("Phase 2 replacement persistence", () => {
  it("uses a dedicated idempotent entity and blocks ambiguous retries", () => {
    expect(migration).toContain("private.support_case_replacements");
    expect(migration).toContain("idempotency_key text not null unique");
    expect(migration).toContain("support_case_replacements_one_active_idx");
    expect(migration).toContain("where status in ('PENDING', 'PROCESSING', 'UNKNOWN')");
    expect(replacementService).toContain("warranty-replacement:${supportCase.id}:${sequenceNumber}");
    expect(replacementService).toContain("replacement.status !== \"PENDING\"");
    expect(replacementService).toContain('status: "UNKNOWN"');
  });

  it("preserves ORIGINAL and appends an encrypted REPLACEMENT chain", () => {
    expect(migration).toContain("delivery_ciphertext bytea");
    expect(migration).toContain("order_fulfillment_records_append_only");
    expect(replacementService).toContain("encryptDeliveryData(result.deliveryData)");
    expect(replacementService).toContain("'REPLACEMENT', ${replacement.replacement_of_fulfillment_record_id}");
    expect(replacementService).toContain("delivery_ciphertext, delivery_iv, delivery_auth_tag, delivery_key_version");
    expect(replacementService).not.toMatch(/update\s+private\.order_fulfillment_records/i);
  });

  it("keeps sale, source, status and original warranty window unchanged", () => {
    const orderUpdate = replacementService.match(/update private\.orders set[\s\S]*?where id = \$\{order\.id\} and status = 'DA_GIAO_HANG'/)?.[0] ?? "";
    const updateAssignments = orderUpdate.split("where id =")[0];
    expect(updateAssignments).toContain("delivery_ciphertext");
    for (const forbidden of ["sell_price =", "cost_price =", "profit =", "provider_id =", "provider_product_id =", "status =", "warranty_expires_at ="] ) {
      expect(updateAssignments).not.toContain(forbidden);
    }
    expect(replacementService).toContain("${order.warranty_started_at}, ${order.warranty_expires_at}");
    expect(replacementService).toContain("if (!order || order.status !== 'DA_GIAO_HANG')");
  });

  it("limits replacement sources to currently active API inventory", () => {
    expect(replacementService).toContain("product.is_active = true and product.archived_at is null");
    expect(replacementService).toContain("provider.is_active = true and provider.archived_at is null and provider.type = 'API'");
    expect(supportQueries).toContain("provider.type = 'API' and product.is_active = true and product.archived_at is null");
  });
});

describe("Phase 2 authorization and privacy", () => {
  it("requires admin mutation auth, CSRF and recent reauthentication for replacement", () => {
    expect(replacementRoute).toContain('requireAdminApi(request, { permission: "support.write", mutation: true, reauth: true })');
    expect(replacementRoute).toContain("getAdminSession");
    expect(replacementRoute).toContain("enforceRequestBodyLimit");
  });

  it("protects account and guest support by ownership or a scoped access token", () => {
    expect(accountRoutes).toContain('requireCsrf(request, "customer")');
    expect(accountRoutes).toContain("getCustomerSession");
    expect(guestRoutes).toContain("getOrderAuthorization");
    expect(guestRoutes).toContain("getAuthorizedSupportOrderId");
    expect(guestRoutes).toContain("requirePreauthCsrf(request)");
  });

  it("never exposes replacement provider, cost, ids or internal notes publicly", () => {
    const events: SupportCaseEvent[] = [{
      id: 1,
      case_id: supportCase().id,
      event_type: "REPLACEMENT_SUCCEEDED",
      actor_type: "SYSTEM",
      actor_id: null,
      visibility: "CUSTOMER",
      message: "Shop đã cấp sản phẩm thay thế. Thông tin sử dụng mới đã sẵn sàng.",
      metadata: {
        sequenceNumber: 1,
        provider: "SECRET_PROVIDER",
        providerOrderId: "SECRET_ORDER",
        costPrice: 25_000,
        externalProductId: "SECRET_PRODUCT",
      },
      created_at: "2026-08-13T00:00:00.000Z",
    }, {
      id: 2,
      case_id: supportCase().id,
      event_type: "REPLACEMENT_STARTED",
      actor_type: "SYSTEM",
      actor_id: null,
      visibility: "INTERNAL",
      message: "Contact SECRET_PROVIDER with token=SECRET_TOKEN",
      metadata: { costPrice: 25_000 },
      created_at: "2026-08-13T00:00:01.000Z",
    }];

    const json = JSON.stringify(mapPublicSupportCase(supportCase(), "GPT Plus", events));
    expect(json).toContain("Shop đã cấp sản phẩm thay thế");
    for (const forbidden of [
      "SECRET_PROVIDER", "SECRET_ORDER", "SECRET_PRODUCT", "SECRET_TOKEN",
      "providerOrderId", "costPrice", "externalProductId", "sequenceNumber",
    ]) expect(json).not.toContain(forbidden);
  });

  it("redacts common credential formats from provider errors", () => {
    expect(replacementService).toContain("[REDACTED]");
    expect(replacementService).toContain("Bearer\\s+");
    expect(replacementService).toContain("api[_-]?key|token|secret|authorization|cookie");
  });
});

describe("Phase 2 UI integration", () => {
  it("provides admin, customer and guest routes without public provider fields", () => {
    for (const path of [
      "app/admin/support/page.tsx",
      "app/admin/support/[caseCode]/page.tsx",
      "app/(shop)/account/support/page.tsx",
      "app/(shop)/account/support/[caseCode]/page.tsx",
      "app/(shop)/account/orders/[orderCode]/support/page.tsx",
      "app/(shop)/order/[code]/support/page.tsx",
      "app/(shop)/order/[code]/support/[caseCode]/page.tsx",
    ]) expect(read(path).length).toBeGreaterThan(100);

    const publicUi = [
      "components/shop/support/PublicSupportCaseDetail.tsx",
      "components/shop/support/SupportCreateForm.tsx",
      "components/shop/support/AccountSupportShell.tsx",
    ].map(read).join("\n");
    for (const forbidden of ["provider_order_id", "cost_price", "external_product_id", "support_contact"]) {
      expect(publicUi).not.toContain(forbidden);
    }
  });
});
