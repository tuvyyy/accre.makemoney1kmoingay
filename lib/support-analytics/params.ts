import { resolveWarrantyAnalyticsRange } from "@/lib/services/warranty-analytics";

export type AnalyticsSearchParams = Record<string, string | string[] | undefined>;

export function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export function resolveAnalyticsParams(params: AnalyticsSearchParams, overrides?: { providerCode?: string; shopProductId?: string }) {
  return resolveWarrantyAnalyticsRange({
    period: firstParam(params.period),
    from: firstParam(params.from),
    to: firstParam(params.to),
    providerCode: overrides?.providerCode ?? firstParam(params.provider),
    providerState: firstParam(params.provider_state),
    shopProductId: overrides?.shopProductId ?? firstParam(params.product),
  });
}

export function analyticsQuery(params: AnalyticsSearchParams, overrides: Record<string, string | null> = {}) {
  const query = new URLSearchParams();
  for (const key of ["period", "from", "to", "provider", "provider_state", "product"]) {
    const value = firstParam(params[key]);
    if (value) query.set(key, value);
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (value) query.set(key, value);
    else query.delete(key);
  }
  return query.toString();
}
