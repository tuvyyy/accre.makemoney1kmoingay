export const ADMIN_GLOBAL_SEARCH_MIN_LENGTH = 2;
export const ADMIN_GLOBAL_SEARCH_MAX_LENGTH = 120;

export type AdminGlobalSearchKind = "ORDER" | "PRODUCT" | "CUSTOMER" | "PAYMENT";

export type AdminGlobalSearchItem = {
  href: string;
  id: string;
  kind: AdminGlobalSearchKind;
  matchedBy: string;
  meta: string | null;
  subtitle: string;
  title: string;
};

export function normalizeAdminGlobalSearchQuery(value: unknown) {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, ADMIN_GLOBAL_SEARCH_MAX_LENGTH);
}

