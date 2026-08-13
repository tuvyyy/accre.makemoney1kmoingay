import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  deriveProviderQuality,
  MIN_PROVIDER_SAMPLE,
  nullableMoneySum,
  safeRate,
} from "@/lib/services/provider-quality";
import { isProviderQualityIssue } from "@/lib/services/support-case-state";
import {
  resolveWarrantyAnalyticsRange,
  WARRANTY_ANALYTICS_TIME_BASIS,
} from "@/lib/services/warranty-analytics";

const analyticsSql = readFileSync("lib/db/support-analytics.ts", "utf8");
const analyticsPage = readFileSync(
  "app/admin/support/analytics/page.tsx",
  "utf8",
);
const providerPage = readFileSync(
  "app/admin/support/analytics/providers/[providerCode]/page.tsx",
  "utf8",
);
const productPage = readFileSync(
  "app/admin/support/analytics/products/[shopProductId]/page.tsx",
  "utf8",
);
const supportList = readFileSync("lib/db/support-cases.ts", "utf8");
const migration = readFileSync(
  "supabase/migrations/037_warranty_analytics_indexes.sql",
  "utf8",
);

describe("warranty analytics definitions", () => {
  it("uses separate documented timestamps and a bounded 30-day default", () => {
    const result = resolveWarrantyAnalyticsRange({
      now: new Date("2026-08-13T12:00:00Z"),
    });
    expect(result.period).toBe("30d");
    expect(result.filters.from).toBe("2026-07-15T00:00:00.000Z");
    expect(result.filters.to).toBe("2026-08-14T00:00:00.000Z");
    expect(WARRANTY_ANALYTICS_TIME_BASIS).toEqual({
      sales: "ORIGINAL fulfillment delivered_at",
      cases: "support_cases created_at",
      replacements: "REPLACEMENT fulfillment delivered_at",
    });

    const bounded = resolveWarrantyAnalyticsRange({
      period: "custom",
      from: "2020-01-01",
      to: "2026-08-13",
      now: new Date("2026-08-13T12:00:00Z"),
    });
    expect(
      (new Date(bounded.filters.to).getTime() -
        new Date(bounded.filters.from).getTime()) /
        86_400_000,
    ).toBe(366);
  });

  it("separates support-only issues from provider quality issues", () => {
    expect(isProviderQualityIssue("LOGIN_FAILED")).toBe(true);
    expect(isProviderQualityIssue("PRODUCT_STOPPED")).toBe(true);
    expect(isProviderQualityIssue("NEED_GUIDANCE")).toBe(false);
    expect(isProviderQualityIssue("NOT_RECEIVED")).toBe(false);
  });

  it("never labels a low sample as high risk", () => {
    expect(MIN_PROVIDER_SAMPLE).toBe(20);
    expect(
      deriveProviderQuality({
        deliveredOriginals: 3,
        warrantyRate: 1 / 3,
        replacementRate: 1 / 3,
      }).label,
    ).toBe("INSUFFICIENT_DATA");
    expect(
      deriveProviderQuality({
        deliveredOriginals: 100,
        warrantyRate: 0.12,
        replacementRate: 0.08,
      }).label,
    ).toBe("HIGH_RISK");
    expect(
      deriveProviderQuality({
        deliveredOriginals: 100,
        warrantyRate: 0.06,
        replacementRate: 0,
      }).label,
    ).toBe("WATCH");
    expect(
      deriveProviderQuality({
        deliveredOriginals: 100,
        warrantyRate: 0.01,
        replacementRate: 0.01,
      }).label,
    ).toBe("STABLE");
  });

  it("keeps unknown costs unknown and protects zero denominators", () => {
    expect(nullableMoneySum([20_000, null, 25_000])).toEqual({
      amount: 45_000,
      missing: 1,
    });
    expect(safeRate(1, 0)).toBe(0);
    expect(safeRate(2, 10)).toBe(0.2);
  });
});

describe("warranty analytics SQL guarantees", () => {
  it("attributes cases and replacement descendants to the ORIGINAL snapshot", () => {
    expect(analyticsSql).toContain(
      "join private.order_fulfillment_records original on original.id = roots.root_id",
    );
    expect(analyticsSql).toContain("original.provider_code_snapshot");
    expect(analyticsSql).toContain(
      "currentProvider: row.providerCode === current[0]?.provider_code",
    );
    expect(analyticsSql).not.toContain("where provider.archived_at is null");
  });

  it("counts one affected root but sums every replacement cost", () => {
    expect(analyticsSql).toContain("count(distinct root_id)");
    expect(analyticsSql).toContain(
      "count(distinct root_id)::int as replacement_affected",
    );
    expect(analyticsSql).toContain(
      "select sum(cost_price_snapshot) from filtered_replacements",
    );
    expect(analyticsSql).toContain(
      "sum(cost_price_snapshot)::float8 as replacement_cost",
    );
  });

  it("counts warranty-like cases distinctly and excludes active cases from resolution time", () => {
    expect(analyticsSql).toContain(
      "count(distinct root_id) from filtered_cases where request_kind = 'WARRANTY'",
    );
    expect(analyticsSql).toContain(
      "status in ('RESOLVED','REJECTED') and resolved_at is not null",
    );
    expect(analyticsSql).toContain(
      "response_event.created_at >= contacted.created_at",
    );
  });

  it("does not multiply provider aggregates and preserves nullable snapshot joins", () => {
    expect(analyticsSql).toContain("original_stats as (");
    expect(analyticsSql).toContain("case_stats as (");
    expect(analyticsSql).toContain("replacement_stats as (");
    expect(analyticsSql).not.toContain(
      "left join originals original on original.provider_code = key.provider_code",
    );
    expect(analyticsSql).toContain(
      "is not distinct from product_key.shop_product_id_snapshot",
    );
  });

  it("keeps active/archive filtering explicit and roots operational drill-downs to ORIGINAL", () => {
    expect(analyticsSql).toContain(
      "provider.id is not null and provider.archived_at is null",
    );
    expect(analyticsSql).toContain("provider.archived_at is not null");
    expect(analyticsSql).not.toContain("(provider.archived_at is null) =");
    expect(supportList).toContain("with recursive fulfillment_roots as (");
    expect(supportList).toContain(
      "original_fulfillment.provider_code_snapshot ilike",
    );
    expect(analyticsSql).toContain(
      "original.shop_product_id_snapshot = ${filters.shopProductId}::uuid",
    );
  });

  it("uses local snapshot tables only and adds focused indexes", () => {
    for (const forbidden of [
      "fetch(",
      "axios",
      "LEHAI",
      "BLACKHATWORLD_API",
      "/balance",
    ]) {
      expect(analyticsSql).not.toContain(forbidden);
    }
    expect(migration).toContain("provider_code_snapshot, delivered_at desc");
    expect(migration).toContain("shop_product_id_snapshot, delivered_at desc");
    expect(migration).toContain("case_id, event_type, created_at, id");
    expect(migration).toContain("support_cases(created_at desc)");
  });
});

describe("warranty analytics admin surface", () => {
  it("keeps analytics inside the protected admin support module", () => {
    expect(analyticsPage).toContain('SupportModuleHeader active="analytics"');
    expect(providerPage).toContain("snapshot thực tế từng giao");
    expect(productPage).toContain("snapshot lịch sử");
    expect(analyticsPage).not.toContain("use client");
  });

  it("supports provider and replacement-resolution drill-down without mutating analytics", () => {
    expect(supportList).toContain("support_case.resolution_type =");
    expect(supportList).toContain("fulfillment.provider_code_snapshot ilike");
    expect(analyticsPage).not.toMatch(/delete\s+from\s+private\./i);
    expect(analyticsPage).not.toMatch(/update\s+private\./i);
  });
});
