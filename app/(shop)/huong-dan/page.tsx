import type { Metadata } from "next";
import { GuideBody } from "@/components/shop/storefront/GuideBody";
import { getCustomerSession } from "@/lib/auth/session";
import { getPaymentSettings } from "@/lib/db";
import { listCustomerGrants } from "@/lib/otp/portal-service";
import { grantIsUsable, otpPortalEnabled } from "@/lib/otp/portal-policy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Hướng dẫn & chính sách · acc re",
  description: "Hướng dẫn mua hàng, thanh toán, chính sách bảo hành và điều khoản sử dụng tại acc re.",
};

export default async function GuidePage() {
  const [support, customer] = await Promise.all([getPaymentSettings(), getCustomerSession()]);
  const grants = customer && otpPortalEnabled() ? await listCustomerGrants(customer.customer_id) : [];

  return (
    <GuideBody
      customer={
        customer
          ? { email: customer.email, name: customer.name, hasOtpAccess: grants.some((grant) => grantIsUsable(grant)) }
          : null
      }
      support={support}
    />
  );
}
