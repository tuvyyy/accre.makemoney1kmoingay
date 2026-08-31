import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ADMIN_GLOBAL_SEARCH_MAX_LENGTH,
  ADMIN_GLOBAL_SEARCH_MIN_LENGTH,
  normalizeAdminGlobalSearchQuery,
} from "@/lib/admin-global-search";

const read = (path: string) => readFileSync(path, "utf8");
const querySource = read("lib/db/admin-global-search.ts");
const routeSource = read("app/api/admin/search/route.ts");
const uiSource = read("components/admin/AdminGlobalSearch.tsx");
const migration = read("supabase/migrations/060_admin_global_search_indexes.sql");

describe("admin global search", () => {
  it("normalizes whitespace and bounds untrusted search input", () => {
    expect(ADMIN_GLOBAL_SEARCH_MIN_LENGTH).toBe(2);
    expect(normalizeAdminGlobalSearchQuery("  ORD   123  ")).toBe("ORD 123");
    expect(normalizeAdminGlobalSearchQuery("x".repeat(ADMIN_GLOBAL_SEARCH_MAX_LENGTH + 10))).toHaveLength(ADMIN_GLOBAL_SEARCH_MAX_LENGTH);
    expect(normalizeAdminGlobalSearchQuery(null)).toBe("");
  });

  it("covers every requested business identifier", () => {
    expect(querySource).toContain("o.order_code ilike");
    expect(querySource).toContain("customer.email");
    expect(querySource).toContain("customer.contact");
    expect(querySource).toContain("o.product_name ilike");
    expect(querySource).toContain("payment.transaction_id");
    expect(querySource).toContain("source_order_hits");
    expect(querySource).toContain("o.payos_order_code");
  });

  it("filters each result family through role permissions", () => {
    expect(routeSource).toContain('requireAdminApi(request, { permission: "dashboard.read" })');
    for (const permission of ["orders.read", "finance.read", "catalog.read", "customers.read", "fulfillment.read"]) {
      expect(routeSource).toContain(`hasAdminPermission(role, "${permission}")`);
    }
    for (const gate of ["access.orders", "access.finance", "access.catalog", "access.customers", "access.fulfillment"]) {
      expect(querySource).toContain(gate);
    }
  });

  it("provides responsive keyboard-first search UI", () => {
    expect(uiSource).toContain("Ctrl K");
    expect(uiSource).toContain('event.key === "ArrowDown"');
    expect(uiSource).toContain('event.key === "Enter"');
    expect(uiSource).toContain("max-h-[min(70dvh,38rem)]");
    expect(uiSource).toContain("Tìm mã đơn, email, SĐT, sản phẩm, mã PayOS hoặc mã đơn nguồn");
  });

  it("adds trigram indexes for the contains-search fields", () => {
    expect(migration).toContain("create extension if not exists pg_trgm");
    expect(migration).toContain("orders_admin_search_customer_contact_trgm_idx");
    expect(migration).toContain("payment_events_admin_search_transaction_trgm_idx");
    expect(migration).toContain("fulfillment_jobs_admin_search_provider_order_trgm_idx");
    expect(migration).toContain("shop_products_admin_search_name_trgm_idx");
  });
});
