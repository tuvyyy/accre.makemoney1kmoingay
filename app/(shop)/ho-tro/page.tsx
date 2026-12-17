import type { Metadata } from "next";
import { ServiceDesk } from "@/components/shop/storefront/ServiceDesk";
import { getCustomerSession } from "@/lib/auth/session";
import { getPaymentSettings } from "@/lib/db";
import { listCustomerGrants } from "@/lib/otp/portal-service";
import { grantIsUsable, otpPortalEnabled } from "@/lib/otp/portal-policy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Hỗ trợ · acc re",
  description: "Nhắn Zalo kèm mã đơn để được hỗ trợ.",
};

export default async function SupportPage() {
  const [support, customer] = await Promise.all([getPaymentSettings(), getCustomerSession()]);
  const grants = customer && otpPortalEnabled() ? await listCustomerGrants(customer.customer_id) : [];

  return (
    <ServiceDesk
      customer={
        customer
          ? { email: customer.email, name: customer.name, hasOtpAccess: grants.some((grant) => grantIsUsable(grant)) }
          : null
      }
      mode="support"
      support={support}
    />
  );
}
