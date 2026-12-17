import { listCustomerGrants } from "@/lib/otp/portal-service";
import { grantIsUsable, otpPortalEnabled } from "@/lib/otp/portal-policy";
import { VintageAccountShell } from "./VintageAccountShell";

/** Account pages: the storefront header (with the OTP link when the customer has a usable grant) over the account tabs. */
export async function AccountSupportShell({ children, active, customerId, name, email, orderCount }: {
  children: React.ReactNode;
  active: "orders" | "support";
  customerId: string;
  name: string | null;
  email: string | null;
  orderCount?: number;
}) {
  const grants = otpPortalEnabled() ? await listCustomerGrants(customerId) : [];
  return (
    <VintageAccountShell
      active={active}
      email={email}
      hasOtpAccess={grants.some((grant) => grantIsUsable(grant))}
      name={name}
      orderCount={orderCount}
    >
      {children}
    </VintageAccountShell>
  );
}
