import "server-only";

import { unstable_cache } from "next/cache";
import {
  getProviderProductQuality,
  getProviderQualityStats,
  getShopProductQuality,
  getShopProductSourceComparison,
  getWaitingProviderCases,
  getWarrantyAnalyticsFilterOptions,
  getWarrantyBreakdowns,
  getWarrantyDataQuality,
  getWarrantyOverview,
  getWarrantyTrend,
} from "@/lib/db/support-analytics";
import { deriveProviderQuality } from "@/lib/services/provider-quality";
import type { ProviderQualityRow, ShopProductSourceComparison, WarrantyAnalyticsFilters } from "@/types";

function withQuality<T extends Omit<ProviderQualityRow, "qualityLabel" | "qualityReasons">>(row: T): T & Pick<ProviderQualityRow, "qualityLabel" | "qualityReasons"> {
  const quality = deriveProviderQuality(row);
  return { ...row, qualityLabel: quality.label, qualityReasons: quality.reasons };
}

const readOverview = unstable_cache(async (filters: WarrantyAnalyticsFilters) => {
  const [overview, providers, trend, waitingCases, breakdowns, dataQuality, options, products] = await Promise.all([
    getWarrantyOverview(filters),
    getProviderQualityStats(filters),
    getWarrantyTrend(filters),
    getWaitingProviderCases(filters),
    getWarrantyBreakdowns(filters),
    getWarrantyDataQuality(filters),
    getWarrantyAnalyticsFilterOptions(),
    getShopProductQuality(filters),
  ]);
  return {
    overview,
    providers: providers.map(withQuality),
    trend,
    waitingCases,
    breakdowns,
    dataQuality,
    options,
    products,
  };
}, ["support-warranty-analytics-overview-v1"], { revalidate: 45 });

const readProviderDetail = unstable_cache(async (filters: WarrantyAnalyticsFilters) => {
  const [providers, products, breakdowns, trend, waitingCases, dataQuality] = await Promise.all([
    getProviderQualityStats(filters),
    getProviderProductQuality(filters),
    getWarrantyBreakdowns(filters),
    getWarrantyTrend(filters),
    getWaitingProviderCases(filters),
    getWarrantyDataQuality(filters),
  ]);
  return {
    provider: providers[0] ? withQuality(providers[0]) : null,
    products,
    breakdowns,
    trend,
    waitingCases,
    dataQuality,
  };
}, ["support-warranty-provider-detail-v1"], { revalidate: 45 });

const readProductComparison = unstable_cache(async (filters: WarrantyAnalyticsFilters) => {
  const rows = await getShopProductSourceComparison(filters);
  return rows.map((row): ShopProductSourceComparison => ({ ...withQuality(row), currentProvider: row.currentProvider }));
}, ["support-warranty-product-comparison-v1"], { revalidate: 45 });

export function getWarrantyAnalyticsDashboard(filters: WarrantyAnalyticsFilters) {
  return readOverview(filters);
}

export function getWarrantyProviderAnalytics(filters: WarrantyAnalyticsFilters) {
  return readProviderDetail(filters);
}

export function getWarrantyProductComparison(filters: WarrantyAnalyticsFilters) {
  return readProductComparison(filters);
}
