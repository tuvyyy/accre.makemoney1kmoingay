import { AdminOrderTable } from "@/components/admin/AdminOrderTable";
import { getAdminOrders, getAdminProviders } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AdminOrdersPage() {
  const [orders, providers] = await Promise.all([getAdminOrders(), getAdminProviders()]);

  return <AdminOrderTable orders={orders} providers={providers} />;
}
