import { RegisterScreen } from "@/components/shop/AuthScreens";
import { otpPortalEnabled } from "@/lib/otp/portal-policy";
import { otpMaintenanceAccess } from "@/lib/otp/maintenance";
import { OtpMaintenance } from "@/components/otp/OtpMaintenance";

export const dynamic = "force-dynamic";
export default async function RegisterPage() {
  const portal = otpPortalEnabled();
  const access = portal ? await otpMaintenanceAccess() : "open";
  if (access === "blocked") return <OtpMaintenance />;
  return (
    <RegisterScreen
      otpPortal={portal}
      maintenancePreview={access === "preview"}
    />
  );
}
