import { notFound } from "next/navigation";
import { AdminOrderDetail } from "@/components/admin/AdminOrderDetail";
import {
  getAdminFulfillmentJobsForOrder,
  getAdminOrderByCode,
  getAdminPaymentEventsForOrder,
} from "@/lib/db/orders";
import { getAdminProviders } from "@/lib/db/providers";

export const dynamic = "force-dynamic";

export default async function AdminOrderDetailPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const order = await getAdminOrderByCode(code);

  if (!order) {
    notFound();
  }

  const [paymentEvents, fulfillmentJobs, providers] = await Promise.all([
    getAdminPaymentEventsForOrder(order),
    getAdminFulfillmentJobsForOrder(order.id),
    getAdminProviders(),
  ]);
  const providerName = providers.find((provider) => provider.id === order.provider_id)?.name ?? "Kho của tôi";

  return (
    <AdminOrderDetail
      fulfillmentJobs={fulfillmentJobs}
      order={order}
      paymentEvents={paymentEvents}
      providerName={providerName}
      providers={providers}
    />
  );
}
