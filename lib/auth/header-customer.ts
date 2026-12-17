import "server-only";
import type { HeaderCustomer } from "@/components/vintage/VintageHeader";
import { getCustomerSession } from "@/lib/auth/session";
import { listCustomerGrants } from "@/lib/otp/portal-service";
import { grantIsUsable, otpPortalEnabled } from "@/lib/otp/portal-policy";

/** The signed-in customer as the storefront header shows them, with the OTP link when a grant is usable. */
export async function getHeaderCustomer(): Promise<HeaderCustomer | null> {
  const customer = await getCustomerSession();
  if (!customer) return null;
  const grants = otpPortalEnabled() ? await listCustomerGrants(customer.customer_id) : [];
  return { email: customer.email, name: customer.name, hasOtpAccess: grants.some((grant) => grantIsUsable(grant)) };
}
