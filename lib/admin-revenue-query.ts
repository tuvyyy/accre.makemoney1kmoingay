export type AdminRevenuePeriod = "7d" | "30d" | "all";

export type AdminRevenueQuery = {
  page: number;
  pageSize: number;
  payment: string | null;
  period: AdminRevenuePeriod;
  providerId: string | null;
  query: string;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function normalizeAdminRevenueQuery(input: Record<string, string | undefined>): AdminRevenueQuery {
  const requestedPage = Number.parseInt(input.page ?? "1", 10);
  return {
    page: Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1,
    pageSize: 10,
    payment: input.payment && input.payment !== "all" ? input.payment.trim().slice(0, 50) : null,
    period: input.period === "30d" || input.period === "all" ? input.period : "7d",
    providerId: input.provider && UUID_PATTERN.test(input.provider) ? input.provider : null,
    query: (input.q ?? "").trim().slice(0, 120),
  };
}

export function adminRevenueHref(query: AdminRevenueQuery, page: number) {
  const params = new URLSearchParams();
  if (query.period !== "7d") params.set("period", query.period);
  if (query.providerId) params.set("provider", query.providerId);
  if (query.payment) params.set("payment", query.payment);
  if (query.query) params.set("q", query.query);
  if (page > 1) params.set("page", String(page));
  const suffix = params.toString();
  return suffix ? `/admin/revenue?${suffix}` : "/admin/revenue";
}
