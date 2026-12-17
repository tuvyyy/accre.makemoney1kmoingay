import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ServiceDesk } from "@/components/shop/storefront/ServiceDesk";
import { getCustomerSession } from "@/lib/auth/session";
import { getPaymentSettings } from "@/lib/db";
import { listCustomerGrants } from "@/lib/otp/portal-service";
import { grantIsUsable, otpPortalEnabled } from "@/lib/otp/portal-policy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tra đơn hàng · acc re",
  description: "Nhập mã đơn để xem tài khoản đã giao.",
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function OrderEntryPage({
  searchParams,
}: {
  searchParams: Promise<{
    code?: string | string[];
    oid?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const orderCode = first(params.code) ?? first(params.oid);

  if (orderCode) {
    redirect(`/order/${encodeURIComponent(orderCode)}`);
  }

  const [support, customer] = await Promise.all([getPaymentSettings(), getCustomerSession()]);
  const grants = customer && otpPortalEnabled() ? await listCustomerGrants(customer.customer_id) : [];

  return (
    <ServiceDesk
      customer={
        customer
          ? { email: customer.email, name: customer.name, hasOtpAccess: grants.some((grant) => grantIsUsable(grant)) }
          : null
      }
      mode="lookup"
      support={support}
    />
  );
}
