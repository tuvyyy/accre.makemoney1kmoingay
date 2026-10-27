import { MinimalCustomerAuth } from "@/components/shop/MinimalCustomerAuth";
import { otpPortalEnabled } from "@/lib/otp/portal-policy";
import { otpMaintenanceAccess } from "@/lib/otp/maintenance";
import { OtpMaintenance } from "@/components/otp/OtpMaintenance";
import { registrationEmailPreview } from "@/lib/auth/registration-email-delivery";
import { customerApprovalRequired } from "@/lib/auth/customer-approval-policy";

export const dynamic = "force-dynamic";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const portal = otpPortalEnabled();
  const access = portal ? await otpMaintenanceAccess() : "open";
  if (access === "blocked") return <OtpMaintenance />;
  return (
    <>
      <MinimalCustomerAuth
        otpPortal={portal}
        maintenancePreview={access === "preview"}
        emailPreview={registrationEmailPreview()}
        approvalRequired={customerApprovalRequired()}
      />
      {children}
    </>
  );
}
