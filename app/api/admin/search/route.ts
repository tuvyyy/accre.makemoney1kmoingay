import { NextResponse } from "next/server";
import { normalizeAdminGlobalSearchQuery } from "@/lib/admin-global-search";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import { hasAdminPermission } from "@/lib/auth/rbac";
import { searchAdminSystem } from "@/lib/db/admin-global-search";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authError = await requireAdminApi(request, { permission: "dashboard.read" });
  if (authError) return authError;

  const session = await getAdminSession();
  const query = normalizeAdminGlobalSearchQuery(new URL(request.url).searchParams.get("q"));
  const role = session?.role;
  const items = await searchAdminSystem(query, {
    catalog: hasAdminPermission(role, "catalog.read"),
    customers: hasAdminPermission(role, "customers.read"),
    finance: hasAdminPermission(role, "finance.read"),
    fulfillment: hasAdminPermission(role, "fulfillment.read"),
    orders: hasAdminPermission(role, "orders.read"),
  });

  return NextResponse.json(
    { data: { items, query }, ok: true },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } },
  );
}

