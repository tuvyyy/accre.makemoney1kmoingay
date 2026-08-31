import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ADMIN_ORDER_PAGE_SIZE,
  adminOrderListHref,
  normalizeAdminOrderListQuery,
} from "@/lib/admin-order-list";
import { normalizeAdminRevenueQuery } from "@/lib/admin-revenue-query";

const ordersDb = readFileSync("lib/db/orders.ts", "utf8");
const reportingDb = readFileSync("lib/db/admin-reporting.ts", "utf8");
const reportingIndexes = readFileSync("supabase/migrations/057_admin_order_reporting_indexes.sql", "utf8");
const ordersPage = readFileSync("app/admin/orders/page.tsx", "utf8");
const dashboardPage = readFileSync("app/admin/page.tsx", "utf8");
const revenuePage = readFileSync("app/admin/revenue/page.tsx", "utf8");

describe("admin order list query", () => {
  it("normalizes untrusted filters and keeps the page size bounded", () => {
    expect(normalizeAdminOrderListQuery({
      page: "-20",
      period: "FOREVER",
      provider: "not-a-uuid",
      q: " x ".repeat(100),
      status: "DROP_TABLE",
      work: "UNKNOWN",
    })).toEqual({
      page: 1,
      pageSize: ADMIN_ORDER_PAGE_SIZE,
      period: "ALL",
      providerId: null,
      query: expect.any(String),
      status: null,
      work: "ATTENTION",
    });
    expect(normalizeAdminOrderListQuery({ q: " x ".repeat(100) }).query.length).toBeLessThanOrEqual(120);
  });

  it("preserves valid filters in pagination links", () => {
    const query = normalizeAdminOrderListQuery({
      page: "3",
      period: "30D",
      provider: "10000000-0000-4000-8000-000000000001",
      q: "ORD-123",
      status: "DA_GIAO_HANG",
      work: "ALL",
    });
    const href = adminOrderListHref(query, { page: 4 });
    expect(href).toContain("page=4");
    expect(href).toContain("q=ORD-123");
    expect(href).toContain("status=DA_GIAO_HANG");
    expect(href).toContain("provider=10000000-0000-4000-8000-000000000001");
  });

  it("paginates and aggregates in SQL instead of loading 500 orders", () => {
    const pagedQuery = ordersDb.slice(ordersDb.indexOf("export async function getAdminOrdersPage"));
    expect(pagedQuery).toContain("limit ${query.pageSize}");
    expect(pagedQuery).toContain("filtered_count");
    expect(pagedQuery).toContain("sum(sell_price)");
    expect(pagedQuery).not.toContain("limit 500");
    expect(ordersPage).toContain("getAdminOrdersPage(query)");
    expect(ordersPage).not.toContain("getAdminOrders()");
    expect(reportingIndexes).toContain("orders_admin_created_id_idx");
    expect(reportingIndexes).toContain("orders_admin_revenue_created_idx");
    expect(reportingIndexes).toContain("orders_admin_attention_created_idx");
  });
});

describe("admin revenue reporting query", () => {
  it("normalizes report filters", () => {
    expect(normalizeAdminRevenueQuery({ page: "2", payment: "PAYOS", period: "all", q: " test " }))
      .toMatchObject({ page: 2, pageSize: 10, payment: "PAYOS", period: "all", query: "test" });
  });

  it("uses database aggregates for dashboard and revenue", () => {
    expect(reportingDb).toContain("getAdminRevenueReport");
    expect(reportingDb).toContain("getAdminDashboardReport");
    expect(reportingDb).toContain("coalesce(sum(sell_price), 0)");
    expect(reportingDb).toContain("coalesce(sum(cost_price), 0)");
    expect(reportingDb).not.toContain("limit 500");
    expect(dashboardPage).toContain("getAdminDashboardReport(period)");
    expect(revenuePage).toContain("getAdminRevenueReport(query)");
    expect(dashboardPage).not.toContain("getAdminOrders()");
    expect(revenuePage).not.toContain("getAdminOrders()");
  });
});
