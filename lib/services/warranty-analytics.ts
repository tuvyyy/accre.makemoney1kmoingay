import type { WarrantyAnalyticsFilters, WarrantyAnalyticsPeriod } from "@/types";

const MAX_RANGE_DAYS = 366;

function startOfUtcDay(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function addUtcDays(date: Date, days: number) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function validDate(value: string | null | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function resolveWarrantyAnalyticsRange(input: {
  period?: string | null;
  from?: string | null;
  to?: string | null;
  providerCode?: string | null;
  providerState?: string | null;
  shopProductId?: string | null;
  now?: Date;
}): { period: WarrantyAnalyticsPeriod; filters: WarrantyAnalyticsFilters } {
  const now = startOfUtcDay(input.now ?? new Date());
  const requestedPeriod = input.period;
  const period: WarrantyAnalyticsPeriod = ["7d", "30d", "90d", "this_month", "last_month", "custom"].includes(requestedPeriod ?? "")
    ? requestedPeriod as WarrantyAnalyticsPeriod
    : "30d";

  let from: Date;
  let to = addUtcDays(now, 1);
  if (period === "this_month") {
    from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  } else if (period === "last_month") {
    from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  } else if (period === "custom") {
    from = validDate(input.from) ?? addUtcDays(now, -29);
    to = addUtcDays(validDate(input.to) ?? now, 1);
    if (to <= from) to = addUtcDays(from, 1);
    if ((to.getTime() - from.getTime()) / 86_400_000 > MAX_RANGE_DAYS) to = addUtcDays(from, MAX_RANGE_DAYS);
  } else {
    const days = period === "7d" ? 7 : period === "90d" ? 90 : 30;
    from = addUtcDays(now, -(days - 1));
  }

  return {
    period,
    filters: {
      from: from.toISOString(),
      to: to.toISOString(),
      providerCode: input.providerCode?.trim().slice(0, 80) || null,
      providerState: input.providerState === "ACTIVE" || input.providerState === "ARCHIVED"
        ? input.providerState
        : "ALL",
      shopProductId: /^[0-9a-f-]{36}$/i.test(input.shopProductId ?? "") ? input.shopProductId! : null,
    },
  };
}

/**
 * Sales use ORIGINAL.delivered_at, cases use support_cases.created_at, and replacement
 * costs use REPLACEMENT.delivered_at. This intentionally reports period activity rather
 * than silently rewriting every metric onto one timestamp.
 */
export const WARRANTY_ANALYTICS_TIME_BASIS = {
  sales: "ORIGINAL fulfillment delivered_at",
  cases: "support_cases created_at",
  replacements: "REPLACEMENT fulfillment delivered_at",
} as const;
