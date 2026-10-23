import { MinimalCustomerAuth } from "@/components/shop/MinimalCustomerAuth";
import { otpPortalEnabled } from "@/lib/otp/portal-policy";
import { otpMaintenanceAccess } from "@/lib/otp/maintenance";
import { OtpMaintenance } from "@/components/otp/OtpMaintenance";

export const dynamic = "force-dynamic";
export default async function LoginPage() {
  const portal = otpPortalEnabled();
  const access = portal ? await otpMaintenanceAccess() : "open";
  if (access === "blocked") return <OtpMaintenance />;
  return (
    <MinimalCustomerAuth
      otpPortal={portal}
      maintenancePreview={access === "preview"}
    />
  );
}
