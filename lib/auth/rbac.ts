export const ADMIN_ROLES = ["OWNER", "OPS", "FINANCE", "SUPPORT", "MARKETING", "VIEWER"] as const;

export type AdminRole = (typeof ADMIN_ROLES)[number];

export type AdminPermission =
  | "dashboard.read"
  | "orders.read"
  | "orders.write"
  | "finance.read"
  | "finance.write"
  | "catalog.read"
  | "catalog.write"
  | "fulfillment.read"
  | "fulfillment.write"
  | "providers.read"
  | "providers.write"
  | "customers.read"
  | "customers.write"
  | "support.read"
  | "support.write"
  | "marketing.read"
  | "marketing.write"
  | "audit.read"
  | "settings.read"
  | "settings.write"
  | "admins.manage";

const ALL_PERMISSIONS: readonly AdminPermission[] = [
  "dashboard.read", "orders.read", "orders.write", "finance.read", "finance.write",
  "catalog.read", "catalog.write", "fulfillment.read", "fulfillment.write",
  "providers.read", "providers.write", "customers.read", "customers.write",
  "support.read", "support.write", "marketing.read", "marketing.write",
  "audit.read", "settings.read", "settings.write", "admins.manage",
];

const ROLE_PERMISSIONS: Record<AdminRole, ReadonlySet<AdminPermission>> = {
  OWNER: new Set(ALL_PERMISSIONS),
  OPS: new Set([
    "dashboard.read", "orders.read", "orders.write", "catalog.read", "catalog.write",
    "fulfillment.read", "fulfillment.write", "providers.read", "providers.write",
    "customers.read", "support.read", "support.write",
  ]),
  FINANCE: new Set(["dashboard.read", "orders.read", "finance.read", "finance.write", "audit.read"]),
  SUPPORT: new Set(["dashboard.read", "orders.read", "customers.read", "support.read", "support.write"]),
  MARKETING: new Set(["dashboard.read", "catalog.read", "marketing.read", "marketing.write"]),
  VIEWER: new Set([
    "dashboard.read", "orders.read", "finance.read", "catalog.read", "fulfillment.read",
    "providers.read", "customers.read", "support.read", "marketing.read", "audit.read",
  ]),
};

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  OWNER: "Chủ hệ thống",
  OPS: "Vận hành",
  FINANCE: "Tài chính",
  SUPPORT: "Hỗ trợ",
  MARKETING: "Marketing",
  VIEWER: "Chỉ xem",
};

export function normalizeAdminRole(value: string | null | undefined): AdminRole {
  if (value === "ADMIN") return "OWNER";
  return ADMIN_ROLES.includes(value as AdminRole) ? value as AdminRole : "VIEWER";
}

export function hasAdminPermission(role: string | null | undefined, permission: AdminPermission) {
  return ROLE_PERMISSIONS[normalizeAdminRole(role)].has(permission);
}

export function adminRolePermissions(role: string | null | undefined) {
  return [...ROLE_PERMISSIONS[normalizeAdminRole(role)]];
}
