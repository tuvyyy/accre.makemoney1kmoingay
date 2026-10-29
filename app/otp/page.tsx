import { redirect } from "next/navigation";
import LegacyOtpLookup from "@/components/otp/LegacyOtpLookup";
import { portalIdentity } from "@/lib/otp/portal-http";
import { otpMaintenanceAccess } from "@/lib/otp/maintenance";
import { OtpMaintenance } from "@/components/otp/OtpMaintenance";

export const dynamic = "force-dynamic";
export default async function OtpPage() {
  const access = await otpMaintenanceAccess();
  if (access === "blocked") return <OtpMaintenance />;
  const session = await portalIdentity();
  if (!session) redirect("/login");
  return (
    <LegacyOtpLookup authenticated maintenancePreview={access === "preview"} />
  );
}
