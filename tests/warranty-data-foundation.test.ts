import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toPublicOrder, toPublicProductResponse } from "@/lib/db";
import type { Order, Product } from "@/types";

const read = (path: string) => readFileSync(path, "utf8");
const migration = read("supabase/migrations/034_warranty_data_foundation.sql");
const fulfillmentRecords = read("lib/services/order-fulfillment-records.ts");
const automaticDelivery = read("lib/services/fulfillment-job-service.ts");
const manualDelivery = read("app/api/admin/orders/[code]/delivery/route.ts");
const manualOrderCreation = read("app/api/admin/orders/route.ts");
const adminOrderUpdate = read("app/api/admin/orders/[code]/route.ts");

describe("Phase 0 warranty data foundation", () => {
  it("A-F keeps source, names, prices, and warranty as immutable delivery snapshots", () => {
    expect(migration).toContain("private.order_fulfillment_records");
    expect(migration).toContain("provider_code_snapshot");
    expect(migration).toContain("provider_name_snapshot");
    expect(migration).toContain("provider_product_name_snapshot");
    expect(migration).toContain("cost_price_snapshot");
    expect(migration).toContain("warranty_policy_snapshot");
    expect(migration).toContain("before update or delete on private.order_fulfillment_records");
    expect(fulfillmentRecords).toContain("orders.warranty_policy_snapshot, orders.delivered_at");
    expect(fulfillmentRecords).toContain("orders.provider_id, provider.code, provider.name");
  });

  it("B archives provider history and excludes archived sources from new work", () => {
    const db = read("lib/db.ts");
    const providers = read("lib/db/providers.ts");
    expect(migration).toContain("add column if not exists archived_at timestamptz");
    expect(migration).toContain("provider history must be archived, not deleted");
    expect(migration).toContain("PROVIDER_ARCHIVED");
    expect(migration).toContain("PROVIDER_PRODUCT_ARCHIVED");
    expect(db).toContain("pp.archived_at is null");
    expect(db).toContain("p.archived_at is null");
    expect(providers).toContain("where archived_at is null");
  });

  it("G exposes only shop product fields publicly", () => {
    const publicProduct = toPublicProductResponse({
      id: "shop-1",
      name: "Product",
      slug: "product",
      description: "Safe",
      sell_price: 50_000,
      compare_at_price: null,
      image_url: null,
      category: "Digital",
      stock_status: "AVAILABLE",
      support_level: "STANDARD",
      warranty_policy: "Bảo hành 7 ngày",
      is_active: true,
      is_featured: false,
      created_at: "2026-08-12T00:00:00.000Z",
      updated_at: "2026-08-12T00:00:00.000Z",
      provider_product_id: "private-product",
      provider_id: "private-provider",
      external_product_id: "external-secret",
      cost_price: 20_000,
      fulfillment_type: "API",
      provider: { code: "SECRET" },
    } as Product);

    for (const forbidden of [
      "provider", "provider_id", "provider_product_id", "external_product_id",
      "cost_price", "warehouse_label", "warehouse_color", "raw_data", "fulfillment_type",
    ]) {
      expect(publicProduct).not.toHaveProperty(forbidden);
    }
  });

  it("H never exposes order source or internal fulfillment metadata publicly", () => {
    const publicOrder = toPublicOrder({
      order_code: "ACR-1",
      customer_name: "Customer",
      customer_contact: "customer@example.com",
      product_name: "Product",
      sell_price: 50_000,
      status: "DA_GIAO_HANG",
      fulfillment_type: "API",
      payment_content: "ACR-1",
      payment_provider: "PAYOS",
      payment_status: "PAID",
      payos_order_code: 1,
      payos_checkout_url: null,
      payos_qr_code: null,
      paid_amount: 50_000,
      paid_at: "2026-08-12T00:00:00.000Z",
      delivery_data: null,
      provider_id: "private-provider",
      provider_product_id: "private-product",
      external_product_id: "external-secret",
      cost_price: 20_000,
      profit: 30_000,
      created_at: "2026-08-12T00:00:00.000Z",
      updated_at: "2026-08-12T00:00:00.000Z",
    } as Order, true);

    for (const forbidden of [
      "provider_id", "provider_product_id", "provider_code", "provider_order_id",
      "external_product_id", "cost_price", "profit", "fulfillment_type", "api_result",
    ]) {
      expect(publicOrder).not.toHaveProperty(forbidden);
    }
  });

  it("H2 includes product_description and customer_note in public order response", () => {
    const publicOrder = toPublicOrder({
      order_code: "ACR-2",
      customer_name: "Customer",
      customer_contact: "customer@example.com",
      customer_note: "Giao buổi sáng",
      product_name: "Gemini Pro Add Family",
      product_description: "Hướng dẫn: gửi email Google cho admin sau khi thanh toán",
      sell_price: 50_000,
      status: "CHO_THANH_TOAN",
      fulfillment_type: "API",
      payment_content: "ACR-2",
      created_at: "2026-08-12T00:00:00.000Z",
      updated_at: "2026-08-12T00:00:00.000Z",
    } as Order);

    expect(publicOrder.customer_note).toBe("Giao buổi sáng");
    expect(publicOrder.product_description).toBe("Hướng dẫn: gửi email Google cho admin sau khi thanh toán");
  });

  it("I creates a manual ORIGINAL fulfillment record in the delivery transaction", () => {
    expect(manualDelivery).toContain("withTransaction");
    expect(manualDelivery).toContain("createOriginalFulfillmentRecord(tx");
    expect(manualDelivery).toContain('source: "ADMIN_MANUAL"');
    expect(manualDelivery.indexOf("update private.orders set status = 'DA_GIAO_HANG'"))
      .toBeLessThan(manualDelivery.indexOf("createOriginalFulfillmentRecord(tx"));
    expect(manualOrderCreation).toContain('if (status === "DA_GIAO_HANG")');
    expect(manualOrderCreation).toContain("createOriginalFulfillmentRecord(tx");
    expect(manualOrderCreation).toContain('${status === "DA_GIAO_HANG" ? soldAt : null}');
    expect(manualDelivery).toContain('actorType: "ADMIN"');
  });

  it("J snapshots a real provider order id during automatic fulfillment", () => {
    expect(automaticDelivery).toContain("withTransaction");
    expect(automaticDelivery).toContain("createOriginalFulfillmentRecord(tx");
    expect(automaticDelivery).toContain("providerOrderId: result.providerOrderId ?? null");
    expect(fulfillmentRecords).toContain("${input.providerOrderId ?? null}");
  });

  it("K prevents post-delivery timestamp, warranty, source, and ORIGINAL mutation", () => {
    expect(migration).toContain("new.delivered_at is distinct from old.delivered_at");
    expect(migration).toContain("new.warranty_started_at is distinct from old.warranty_started_at");
    expect(migration).toContain("new.warranty_expires_at is distinct from old.warranty_expires_at");
    expect(migration).toContain("new.provider_id is distinct from old.provider_id");
    expect(adminOrderUpdate).toContain("DELIVERED_SOURCE_IMMUTABLE");
    expect(adminOrderUpdate).toContain("DELIVERED_WARRANTY_IMMUTABLE");
    expect(migration).toContain("order_fulfillment_records is append-only");
  });

  it("backfills only evidence-backed deliveries and never invents source ids", () => {
    expect(migration).toContain("from private.order_events");
    expect(migration).not.toMatch(/set delivered_at = orders\.updated_at/i);
    expect(migration).toContain("sourceConfidence");
    expect(migration).toContain("historicalSourceLossPossible");
    expect(migration).toContain("event.metadata->>'providerOrderId'");
    expect(migration).toContain("audit.metadata->>'providerOrderId'");
  });

  it("supports generic private provider contacts and replacement chains", () => {
    expect(migration).toContain("private.provider_support_contacts");
    for (const channel of ["ZALO", "TELEGRAM", "WEBSITE", "FACEBOOK", "EMAIL", "OTHER"]) {
      expect(migration).toContain(`'${channel}'`);
    }
    expect(migration).toContain("record_type in ('ORIGINAL', 'REPLACEMENT')");
    expect(migration).toContain("replacement_of_id");
  });
});
