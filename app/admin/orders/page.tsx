import { AdminOrderTable } from "@/components/admin/AdminOrderTable";
import { getAdminOrders } from "@/lib/db/orders";
import { getProviders } from "@/lib/db/providers";

export const dynamic = "force-dynamic";

export default async function AdminOrdersPage() {
  const [orders, providers] = await Promise.all([getAdminOrders(), getProviders()]);

  return <AdminOrderTable orders={orders} providers={providers} />;
}
