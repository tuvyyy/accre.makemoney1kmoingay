import { AdminOrderTable } from "@/components/admin/AdminOrderTable";
import { normalizeAdminOrderListQuery } from "@/lib/admin-order-list";
import { getAdminOrdersPage } from "@/lib/db/orders";
import { getProviders } from "@/lib/db/providers";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireAdminPagePermission("orders.read");
  const query = normalizeAdminOrderListQuery(await searchParams);
  const [result, providers] = await Promise.all([getAdminOrdersPage(query), getProviders()]);

  return <AdminOrderTable providers={providers} query={query} result={result} />;
}
