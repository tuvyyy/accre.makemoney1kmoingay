import { MinimalCustomerAuth } from "@/components/shop/MinimalCustomerAuth";
import { otpPortalEnabled } from "@/lib/otp/portal-policy";
import { otpMaintenanceAccess } from "@/lib/otp/maintenance";
import { OtpMaintenance } from "@/components/otp/OtpMaintenance";
import { registrationEmailPreview } from "@/lib/auth/registration-email-delivery";
import { customerApprovalRequired } from "@/lib/auth/customer-approval-policy";
import { getPaymentSettings } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const portal = otpPortalEnabled();
  const access = portal ? await otpMaintenanceAccess() : "open";
  if (access === "blocked") return <OtpMaintenance />;
  const support = await getPaymentSettings().catch(() => null);
  return (
    <>
      <MinimalCustomerAuth
        otpPortal={portal}
        maintenancePreview={access === "preview"}
        emailPreview={registrationEmailPreview()}
        approvalRequired={customerApprovalRequired()}
        supportZaloPhone={support?.support_zalo_phone || ""}
        supportZaloUrl={support?.support_zalo_url || ""}
      />
      {children}
    </>
  );
}
