import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  inventoryEnableTransition,
  isInventoryItemCorrectable,
  isInventoryItemHardDeletable,
} from "@/lib/inventory/policy";

const read = (path: string) => readFileSync(path, "utf8");
const service = read("lib/services/product-inventory-service.ts");
const itemRoute = read("app/api/admin/products/[id]/inventory/[itemId]/route.ts");
const revealRoute = read("app/api/admin/products/[id]/inventory/[itemId]/reveal/route.ts");
const issueRoute = read("app/api/admin/products/[id]/inventory/[itemId]/issue/route.ts");
const manager = read("components/admin/products/ProductInventoryManager.tsx");
const migration = read("supabase/migrations/046_inventory_management_permissions.sql");

function section(from: string, to: string) {
  const start = service.indexOf(from);
  const end = service.indexOf(to, start + from.length);
  return service.slice(start, end < 0 ? undefined : end);
}

describe("inventory status policy", () => {
  it("allows correction and hard deletion only before reservation or delivery", () => {
    expect(isInventoryItemCorrectable("AVAILABLE")).toBe(true);
    expect(isInventoryItemCorrectable("DISABLED")).toBe(true);
    expect(isInventoryItemCorrectable("RESERVED")).toBe(false);
    expect(isInventoryItemCorrectable("DELIVERED")).toBe(false);
    expect(isInventoryItemHardDeletable("AVAILABLE")).toBe(true);
    expect(isInventoryItemHardDeletable("DISABLED")).toBe(true);
    expect(isInventoryItemHardDeletable("RESERVED")).toBe(false);
    expect(isInventoryItemHardDeletable("DELIVERED")).toBe(false);
  });

  it("only enables disabled stock and only disables available stock", () => {
    expect(inventoryEnableTransition("DISABLED", true)).toBe("AVAILABLE");
    expect(inventoryEnableTransition("AVAILABLE", false)).toBe("DISABLED");
    expect(inventoryEnableTransition("RESERVED", true)).toBeNull();
    expect(inventoryEnableTransition("DELIVERED", false)).toBeNull();
  });
});

describe("inventory correction and deletion safety", () => {
  it("locks before edit, re-encrypts the replacement credential and emits safe audit", () => {
    const update = section("export async function updateProductInventoryItem", "export async function setProductInventoryItemEnabled");
    expect(update).toContain("for update");
    expect(update).toContain("isInventoryItemCorrectable(locked.status)");
    expect(update).toContain("encryptDeliveryData");
    expect(update).toContain("delivery_ciphertext = ${encrypted.ciphertext}");
    expect(update).toContain('eventType: "INVENTORY_ITEM_UPDATED"');
    const metadata = update.match(/metadata:\s*\{[^}]+\}/)?.[0] ?? "";
    expect(metadata).not.toMatch(/password|twoFactor|content|ciphertext/i);
  });

  it("hard deletes only unowned, unreferenced mutable stock under a row lock", () => {
    const deletion = section("export async function deleteProductInventoryItem", "export async function revealProductInventoryItem");
    expect(deletion).toContain("for update");
    expect(deletion).toContain("isInventoryItemHardDeletable(item.status)");
    expect(deletion).toContain("reserved_order_id");
    expect(deletion).toContain("delivered_order_id");
    expect(deletion).toContain("reserved_replacement_id");
    expect(deletion).toContain("delivered_replacement_id");
    expect(deletion).toContain("private.support_case_replacements");
    expect(deletion).toContain("private.order_fulfillment_records");
    expect(deletion).toContain('eventType: "INVENTORY_ITEM_DELETED"');
    expect(migration).toContain("grant delete on private.product_inventory_items to app_runtime");
  });

  it("requires recent admin reauthentication for edit, delete and reveal", () => {
    expect(itemRoute).toContain('action === "UPDATE"');
    expect(itemRoute).toContain('requireAdminApi(request, { permission: "catalog.write", mutation: true, reauth: true })');
    expect(revealRoute).toContain('requireAdminApi(request, { permission: "catalog.write", mutation: true, reauth: true })');
    expect(revealRoute).toContain('"Cache-Control": "no-store');
    expect(revealRoute).toContain('Pragma: "no-cache"');
    expect(service).toContain('eventType: "INVENTORY_ITEM_REVEALED"');
  });

  it("keeps list/search responses masked and server paginated", () => {
    const list = section("export async function getProductInventoryPage", "export async function getProductInventoryItemDetail");
    expect(list).toContain("lower(coalesce(display_hint, ''))");
    expect(list).toContain("limit ${pageSize} offset ${offset}");
    expect(list).not.toContain("delivery_ciphertext");
    expect(list).not.toContain("decryptDeliveryData");
    expect(manager).toContain("Tìm tài khoản đã che");
    expect(manager).toContain("EllipsisVertical");
  });
});

describe("delivered inventory correction flow", () => {
  it("routes delivered issues through immutable support/replacement history", () => {
    expect(issueRoute).toContain('requireAdminApi(request, { permission: "catalog.write", mutation: true, reauth: true })');
    const issue = section("export async function createAdminInventoryIssue", "export const disableProductInventoryItem");
    expect(issue).toContain('item.status !== "DELIVERED"');
    expect(issue).toContain("target_fulfillment_record_id");
    expect(issue).toContain("insertSupportCase");
    expect(issue).not.toMatch(/set\s+status\s*=\s*'AVAILABLE'/i);
    expect(manager).toContain("Mục cũ được xem là đã lộ credential");
    expect(manager).toContain("Đổi sản phẩm giao");
  });
});
