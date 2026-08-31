import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const migration = read("supabase/migrations/045_local_inventory_replacements.sql");
const service = read("lib/services/support-case-replacement-service.ts");
const route = read("app/api/admin/support-cases/[caseCode]/replacements/route.ts");
const optionsRoute = read("app/api/admin/support-cases/[caseCode]/replacement-inventory/route.ts");
const supportQueries = read("lib/db/support-cases.ts");
const adminUi = read("components/admin/support/AdminSupportCaseActions.tsx");
const telegramDb = read("lib/db/telegram-notifications.ts");
const telegramRenderer = read("lib/telegram/notifications.ts");

function segment(from: string, to: string) {
  return service.slice(service.indexOf(from), service.indexOf(to));
}

describe("local inventory replacement persistence", () => {
  it("keeps original inventory ownership immutable and consumes a separate item", () => {
    expect(migration).toContain("reserved_replacement_id");
    expect(migration).toContain("delivered_replacement_id");
    expect(migration).toContain("support_case_replacements_inventory_item_unique_idx");
    expect(migration).toContain("product_inventory_items_delivered_replacement_unique_idx");
    expect(service).toContain("set status = 'DELIVERED', delivered_replacement_id = ${replacement.id}");
    expect(service).not.toMatch(/set\s+status\s*=\s*'AVAILABLE'[\s\S]{0,120}delivered_order_id/i);
  });

  it("locks auto and specific selections with the required concurrency semantics", () => {
    const local = segment(
      "export async function createLocalInventorySupportCaseReplacement",
      "\n}",
    );
    expect(service).toContain("from private.product_inventory_items where id = ${input.inventoryItemId} for update");
    expect(service).toContain("for update skip locked");
    expect(service).toContain("where id = ${item.id} and status = 'AVAILABLE'");
    expect(local).not.toContain("getProductProviderAdapter");
  });

  it("maps retries to the persisted replacement and appends a fulfillment chain", () => {
    const localFlow = service.slice(service.indexOf("export async function createLocalInventorySupportCaseReplacement"));
    expect(localFlow).toContain("select pg_advisory_xact_lock");
    expect(localFlow).toContain("where case_id = ${lockedCase.id} and replacement_source_type = 'LOCAL_INVENTORY'");
    expect(localFlow).toContain("if (persistedReplacement)");
    expect(localFlow.indexOf("if (persistedReplacement)")).toBeLessThan(
      localFlow.indexOf("lockReplacementContext(tx, input.caseCode)"),
    );
    expect(migration).toContain("support_case_replacements_fulfillment_record_unique_idx");
    expect(service).toContain("'REPLACEMENT', ${replacement.replacement_of_fulfillment_record_id}");
    expect(service).not.toMatch(/update\s+private\.order_fulfillment_records/i);
  });

  it("fails safely on empty inventory without changing order delivery", () => {
    const noStock = service.slice(service.indexOf("if (!item) {"), service.indexOf("if (!target.provider_id"));
    expect(noStock).toContain("LOCAL_INVENTORY_REPLACEMENT_OUT_OF_STOCK");
    expect(noStock).toContain("return { replacement: null, duplicate: false, outOfStock: true }");
    expect(noStock).not.toContain("update private.orders");
    expect(noStock).not.toContain("update private.product_inventory_items");
  });

  it("keeps delivery encrypted and order delivered", () => {
    expect(service).toContain("decryptDeliveryData({");
    expect(service).toContain("const encrypted = encryptDeliveryData(deliveryData)");
    expect(service).toContain("where id = ${order.id} and status = 'DA_GIAO_HANG'");
    const update = service.match(/update private\.orders set[\s\S]*?where id = \$\{order\.id\} and status = 'DA_GIAO_HANG'/)?.[0] ?? "";
    expect(update.split("where id =")[0]).not.toContain("status =");
    expect(update).not.toContain("delivery_data");
  });
});

describe("local inventory replacement authorization and privacy", () => {
  it("keeps admin mutation auth, CSRF and recent reauthentication", () => {
    expect(route).toContain('requireAdminApi(request, { permission: "support.write", mutation: true, reauth: true })');
    expect(route).toContain("getAdminSession");
    expect(route).toContain("enforceRequestBodyLimit");
    expect(optionsRoute).toContain('requireAdminApi(request, { permission: "support.read" })');
  });

  it("returns only masked inventory hints to the admin browser", () => {
    const options = segment(
      "export async function getLocalInventoryReplacementOptions",
      "async function recordLocalReplacementFailure",
    );
    expect(options).toContain("select id, display_hint, created_at");
    for (const forbidden of ["delivery_ciphertext", "delivery_iv", "delivery_auth_tag", "decryptDeliveryData"]) {
      expect(options).not.toContain(forbidden);
      expect(optionsRoute).not.toContain(forbidden);
      expect(adminUi).not.toContain(forbidden);
    }
  });

  it("records safe audit identifiers and never delivery credentials", () => {
    expect(service).toContain('eventType: "LOCAL_INVENTORY_REPLACEMENT_RESERVED"');
    expect(service).toContain('eventType: "LOCAL_INVENTORY_REPLACEMENT_SUCCEEDED"');
    expect(service).toContain('eventType: "LOCAL_INVENTORY_REPLACEMENT_FAILED"');
    const auditMetadata = service.match(/metadata: \{\s*orderId:[\s\S]*?\},\s*sql: tx,/g)?.join("\n") ?? "";
    expect(auditMetadata).toContain("inventoryItemId");
    for (const forbidden of ["password", "delivery_ciphertext", "deliveryData", "content:"]) {
      expect(auditMetadata).not.toContain(forbidden);
    }
  });

  it("notifies Telegram safely and relies on protected order retrieval", () => {
    expect(telegramDb).toContain("enqueueTelegramOrderReplacementNotification");
    expect(telegramDb).toContain("ORDER_REPLACED");
    expect(telegramRenderer).toContain("getTelegramDeliveryForUser");
    expect(telegramRenderer).toContain("deliveredOrderMessage");
    expect(telegramRenderer).toContain("replaced: true");
    const notification = telegramDb.slice(telegramDb.indexOf("enqueueTelegramOrderReplacementNotification"));
    for (const forbidden of ["delivery_ciphertext", "password", "content", "deliveryData"]) {
      expect(notification).not.toContain(forbidden);
    }
  });
});

describe("local inventory replacement admin experience", () => {
  it("supports automatic and specific masked selection with confirmation", () => {
    expect(adminUi).toContain("Đổi sản phẩm giao");
    expect(adminUi).toContain('setSelectionStrategy("AUTO")');
    expect(adminUi).toContain('setSelectionStrategy("SPECIFIC")');
    expect(adminUi).toContain("current_delivery_hint");
    expect(adminUi).toContain("Mục cũ không được đưa lại vào kho");
  });

  it("renders delivery and replacement history without credentials", () => {
    expect(supportQueries).toContain("inventory_display_hint");
    expect(supportQueries).toContain("replacement_reason");
    expect(supportQueries).toContain("replacement_source_type");
    const historyQuery = supportQueries.slice(
      supportQueries.indexOf("type FulfillmentHistoryRow"),
      supportQueries.indexOf("const replacementsPromise"),
    );
    expect(historyQuery).not.toContain("delivery_ciphertext");
  });
});
