import { redirect } from "next/navigation";
import LegacyOtpLookup from "@/components/otp/LegacyOtpLookup";
import { portalIdentity } from "@/lib/otp/portal-http";
import { otpMaintenanceAccess } from "@/lib/otp/maintenance";
import { OtpMaintenance } from "@/components/otp/OtpMaintenance";
import { CustomerEmailPrompt } from "@/components/shop/CustomerEmailPrompt";
import { getCustomerOtpSummary } from "@/lib/otp/portal-service";
import { grantIsUsable } from "@/lib/otp/portal-policy";
import { VintageHeader } from "@/components/vintage/VintageHeader";

export const dynamic = "force-dynamic";
export default async function OtpPage() {
  const access = await otpMaintenanceAccess();
  if (access === "blocked") return <OtpMaintenance />;
  const session = await portalIdentity();
  if (!session) redirect("/login");
  const accounts = await getCustomerOtpSummary(session.customer_id, session.name);
  const customer = {
    email: session.email,
    name: session.name,
    hasOtpAccess: accounts.grants.some((grant) => grantIsUsable(grant, accounts.now)),
  };
  return (
    <>
      <LegacyOtpLookup authenticated maintenancePreview={access === "preview"} initialAccounts={accounts}
        header={<VintageHeader customer={customer} currentPage="otp" />} />
      <CustomerEmailPrompt />
    </>
  );
}
