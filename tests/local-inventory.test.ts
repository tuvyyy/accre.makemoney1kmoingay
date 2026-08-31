import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { parseDeliveryContent } from "@/lib/delivery-content";
import { maskInventoryAccount, parseInventoryImport } from "@/lib/inventory/import-parser";

const read = (path: string) => readFileSync(path, "utf8");
const migration = read("supabase/migrations/043_local_digital_inventory.sql");
const inventoryService = read("lib/services/inventory-fulfillment-service.ts");
const productInventoryService = read("lib/services/product-inventory-service.ts");
const worker = read("lib/services/fulfillment-job-service.ts");
const payment = read("lib/payments/payos-service.ts");
const adminInventoryRoute = read("app/api/admin/products/[id]/inventory/route.ts");
const adminInventoryItemRoute = read("app/api/admin/products/[id]/inventory/[itemId]/route.ts");
const manualDeliveryRoute = read("app/api/admin/orders/[code]/delivery/route.ts");

describe("local digital inventory import", () => {
  it("parses account|password|2fa, ignores blanks, and reports bad lines", () => {
    const result = parseInventoryImport([
      "buyer@example.com|secret-pass|ABCDEF123456",
      "",
      "missing-password||",
      "second@example.com|second-pass|",
    ].join("\n"));

    expect(result).toHaveLength(3);
    expect(result[0]).toEqual(expect.objectContaining({
      ok: true,
      line: 1,
      credential: expect.objectContaining({
        account: "buyer@example.com",
        password: "secret-pass",
        twoFactor: "ABCDEF123456",
      }),
    }));
    expect(result[1]).toEqual({ ok: false, line: 3, message: "Thiếu mật khẩu" });
    expect(result[2]).toEqual(expect.objectContaining({ ok: true, line: 4 }));
  });

  it("creates delivery content compatible with web and Telegram parsing", () => {
    const [parsed] = parseInventoryImport("buyer@example.com|secret-pass|ABCDEF123456");
    expect(parsed?.ok).toBe(true);
    if (!parsed?.ok) return;

    const delivery = parseDeliveryContent(parsed.credential.content);
    expect(delivery.account).toBe("buyer@example.com");
    expect(delivery.password).toBe("secret-pass");
    expect(delivery.twoFactor).toBe("ABCDEF123456");
    expect(maskInventoryAccount(parsed.credential.account)).toBe("buy***@example.com");
  });

  it("encrypts imported credentials without plaintext in ciphertext", async () => {
    vi.resetModules();
    vi.stubEnv("DELIVERY_ENCRYPTION_KEY_V1", Buffer.alloc(32, 19).toString("base64"));
    const { encryptDeliveryData, decryptDeliveryData } = await import("@/lib/security/crypto");
    const content = "Tài khoản: buyer@example.com\nMật khẩu: secret-pass\nMã 2FA: ABCDEF123456";
    const encrypted = encryptDeliveryData({ type: "ACCOUNT_INVENTORY", content });
    const storedBytes = Buffer.concat([encrypted.ciphertext, encrypted.iv, encrypted.authTag]).toString("utf8");

    expect(storedBytes).not.toContain("buyer@example.com");
    expect(storedBytes).not.toContain("secret-pass");
    expect(storedBytes).not.toContain("ABCDEF123456");
    expect(decryptDeliveryData(encrypted)).toEqual({ type: "ACCOUNT_INVENTORY", content });
  });
});

describe("local inventory database and fulfillment invariants", () => {
  beforeAll(() => {
    vi.stubEnv("DELIVERY_ENCRYPTION_KEY_V1", Buffer.alloc(32, 19).toString("base64"));
  });

  it("adds the enum safely and stores only encrypted inventory fields", () => {
    expect(migration).toContain("alter type fulfillment_type add value if not exists 'LOCAL_INVENTORY'");
    expect(migration).toContain("private.product_inventory_items");
    expect(migration).toContain("delivery_ciphertext bytea not null");
    expect(migration).toContain("delivery_iv bytea not null");
    expect(migration).toContain("delivery_auth_tag bytea not null");
    expect(migration).not.toMatch(/\b(password|two_factor|2fa|account)\s+text\b/i);
    expect(migration).toContain("revoke all on private.product_inventory_items from public, anon, authenticated");
  });

  it("enforces one reservation per order and never allocates disabled or delivered stock", () => {
    expect(migration).toContain("product_inventory_items_one_item_per_order_idx");
    expect(migration).toContain("on private.product_inventory_items(reserved_order_id)");
    expect(migration).toContain("delivered_order_id = reserved_order_id");
    expect(inventoryService).toContain("where reserved_order_id = ${order.id}");
    expect(inventoryService).toContain("and status = 'AVAILABLE'");
    expect(inventoryService).not.toMatch(/status\s+in\s*\([^)]*DISABLED[^)]*\)/i);
    expect(inventoryService).not.toMatch(/status\s+in\s*\([^)]*DELIVERED[^)]*\)[\s\S]*limit 1/i);
  });

  it("uses transactional row locks for concurrent allocation and product isolation", () => {
    expect(inventoryService).toContain("withTransaction");
    expect(inventoryService).toContain("where shop_product_id = ${order.shop_product_id}");
    expect(inventoryService).toContain("for update skip locked");
    expect(inventoryService.indexOf("where reserved_order_id = ${order.id}"))
      .toBeLessThan(inventoryService.indexOf("for update skip locked"));
    expect(inventoryService.indexOf("set status = 'RESERVED'"))
      .toBeLessThan(inventoryService.indexOf("const payload = decryptDeliveryData"));
  });

  it("commits encrypted order delivery and inventory delivery together", () => {
    expect(inventoryService).toContain("encryptDeliveryData(payload)");
    expect(inventoryService).toContain("update private.orders set status = 'DA_GIAO_HANG'");
    expect(inventoryService).toContain("set status = 'DELIVERED', delivered_order_id = ${order.id}");
    expect(inventoryService).toContain("createOriginalFulfillmentRecord(tx");
    expect(inventoryService).toContain('eventType: "INVENTORY_ITEM_DELIVERED"');
    expect(inventoryService).not.toMatch(/console\.(log|error).*payload/i);
  });

  it("defers paid out-of-stock orders for safe manual delivery", () => {
    expect(inventoryService).toContain('const safeNote = "Hết hàng trong kho nội bộ."');
    expect(inventoryService).toContain("status = 'CHO_XU_LY_THU_CONG'");
    expect(inventoryService).toContain('eventType: "LOCAL_INVENTORY_OUT_OF_STOCK"');
    expect(manualDeliveryRoute).toContain('order.fulfillment_type === "LOCAL_INVENTORY"');
  });

  it("keeps local, manual, and provider fulfillment paths separated", () => {
    expect(payment).toContain('order.fulfillment_type === "LOCAL_INVENTORY"');
    expect(payment).toContain("isManualFulfillment || isLocalInventory");
    expect(worker.indexOf('order.fulfillment_type === "LOCAL_INVENTORY"'))
      .toBeLessThan(worker.indexOf("getProductProviderAdapter(order.provider_code)"));
    expect(worker.indexOf('order.fulfillment_type === "MANUAL"'))
      .toBeLessThan(worker.indexOf("getProductProviderAdapter(order.provider_code)"));
    expect(worker).toContain("fulfillOrderFromLocalInventory");
    expect(worker).toContain("getProductProviderAdapter(order.provider_code)");
  });

  it("protects admin inventory routes and never decrypts inventory lists", () => {
    expect(adminInventoryRoute).toContain("requireAdminApi(request");
    expect(adminInventoryRoute).toContain("enforceRequestBodyLimit");
    expect(adminInventoryItemRoute).toContain('requireAdminApi(request, { permission: "catalog.write", mutation: true })');
    const listQuery = productInventoryService.slice(
      productInventoryService.indexOf("export async function getProductInventoryPage"),
      productInventoryService.indexOf("export async function importProductInventory"),
    );
    expect(listQuery).not.toContain("decryptDeliveryData");
    expect(listQuery).not.toContain("delivery_ciphertext");
    expect(listQuery).not.toContain("delivery_auth_tag");
  });
});
