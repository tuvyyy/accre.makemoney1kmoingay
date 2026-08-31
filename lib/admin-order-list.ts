import type { OrderStatus } from "@/types";

export const ADMIN_ORDER_PAGE_SIZE = 15;

export type AdminOrderWorkFilter = "ALL" | "ATTENTION" | "DELIVERED";
export type AdminOrderPeriodFilter = "ALL" | "TODAY" | "7D" | "30D";

export type AdminOrderListQuery = {
  page: number;
  pageSize: number;
  period: AdminOrderPeriodFilter;
  providerId: string | null;
  query: string;
  status: OrderStatus | null;
  work: AdminOrderWorkFilter;
};

const ORDER_STATUSES = new Set<OrderStatus>([
  "CHO_THANH_TOAN",
  "DA_THANH_TOAN",
  "DANG_XU_LY",
  "DANG_GOI_API",
  "DA_GIAO_HANG",
  "LOI_API",
  "CHO_XU_LY_THU_CONG",
  "DA_HUY",
  "DA_HOAN_TIEN",
]);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function normalizeAdminOrderListQuery(input: Record<string, string | undefined>): AdminOrderListQuery {
  const requestedPage = Number.parseInt(input.page ?? "1", 10);
  const work: AdminOrderWorkFilter = input.work === "ALL" || input.work === "DELIVERED"
    ? input.work
    : "ATTENTION";
  const period: AdminOrderPeriodFilter = input.period === "TODAY" || input.period === "7D" || input.period === "30D"
    ? input.period
    : "ALL";
  const status = input.status && ORDER_STATUSES.has(input.status as OrderStatus)
    ? input.status as OrderStatus
    : null;
  const providerId = input.provider && UUID_PATTERN.test(input.provider) ? input.provider : null;

  return {
    page: Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1,
    pageSize: ADMIN_ORDER_PAGE_SIZE,
    period,
    providerId,
    query: (input.q ?? "").trim().slice(0, 120),
    status,
    work,
  };
}

export function adminOrderListHref(query: AdminOrderListQuery, patch: Partial<AdminOrderListQuery> = {}) {
  const next = { ...query, ...patch };
  const params = new URLSearchParams();
  if (next.query) params.set("q", next.query);
  if (next.status) params.set("status", next.status);
  if (next.providerId) params.set("provider", next.providerId);
  if (next.period !== "ALL") params.set("period", next.period);
  if (next.work !== "ATTENTION") params.set("work", next.work);
  if (next.page > 1) params.set("page", String(next.page));
  const suffix = params.toString();
  return suffix ? `/admin/orders?${suffix}` : "/admin/orders";
}
