import { notFound } from "next/navigation";
import { AdminOrderDetail } from "@/components/admin/AdminOrderDetail";
import {
  getAdminFulfillmentJobsForOrder,
  getAdminOrderByCode,
  getAdminOrderRefundsForOrder,
  getAdminPaymentEventsForOrder,
} from "@/lib/db/orders";
import { getAdminProviders } from "@/lib/db/providers";
import { getAdminOrderLifecycle } from "@/lib/db/admin-order-lifecycle";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

export default async function AdminOrderDetailPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  await requireAdminPagePermission("orders.read");
  const { code } = await params;
  const order = await getAdminOrderByCode(code);

  if (!order) {
    notFound();
  }

  const [paymentEvents, fulfillmentJobs, refunds, providers, lifecycle] = await Promise.all([
    getAdminPaymentEventsForOrder(order),
    getAdminFulfillmentJobsForOrder(order.id),
    getAdminOrderRefundsForOrder(order.id),
    getAdminProviders(),
    getAdminOrderLifecycle(order.id),
  ]);
  const providerName = providers.find((provider) => provider.id === order.provider_id)?.name ?? "Kho của tôi";

  return (
    <AdminOrderDetail
      fulfillmentJobs={fulfillmentJobs}
      lifecycle={lifecycle}
      order={order}
      paymentEvents={paymentEvents}
      providerName={providerName}
      providers={providers}
      refunds={refunds}
    />
  );
}
