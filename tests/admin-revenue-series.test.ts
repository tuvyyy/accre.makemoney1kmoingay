import { describe, expect, it } from "vitest";
import { revenueSeries } from "@/lib/db/admin-reporting";

const sale = { date: "2026-12-31", order_count: 2, revenue: 150000, provider_cost: 165000, profit: -15000 };

describe("admin revenue chart", () => {
  it("keeps partial days of rolling windows and zero-fills dates across year boundaries", () => {
    const points = revenueSeries("7d", "2027-01-07", [sale]);
    expect(points).toHaveLength(8);
    expect(points[0]).toEqual({ date: sale.date, orderCount: 2, revenue: 150000, providerCost: 165000, profit: -15000 });
    expect(points[7]).toEqual({ date: "2027-01-07", orderCount: 0, revenue: 0, providerCost: 0, profit: 0 });
    expect(revenueSeries("30d", "2027-01-07", [sale])).toHaveLength(31);
  });

  it("includes months without sales up to the current month", () => {
    const points = revenueSeries("all", "2027-02-10", [{ ...sale, date: "2026-12-01" }]);
    expect(points.map(p => p.date)).toEqual(["2026-12-01", "2027-01-01", "2027-02-01"]);
    expect(points.map(p => p.revenue)).toEqual([150000, 0, 0]);
  });

  it("does not manufacture a trend for an empty filter", () => {
    expect(revenueSeries("all", "2027-01-01", [])).toEqual([]);
    expect(revenueSeries("7d", "2027-01-01", [])).toEqual([]);
  });
});
