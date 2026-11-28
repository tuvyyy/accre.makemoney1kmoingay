import { redirect } from "next/navigation";
import { AdminGoogleSheetSync } from "@/components/admin/AdminGoogleSheetSync";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";
import { hasAdminPermission } from "@/lib/auth/rbac";
import { env } from "@/lib/env";
import { getGoogleSheetStagingView } from "@/lib/otp/google-sheet-sync";

export const dynamic = "force-dynamic";

export default async function AdminOtpGoogleSheetPage() {
  const session = await requireAdminPagePermission("dashboard.read");
  if (!hasAdminPermission(session.role, "customers.write")) {
    redirect("/admin/otp/logs");
  }

  const baseUrl = env.appUrl.replace(/\/+$/, "") || "https://accre-shop.vercel.app";
  const endpointUrl = `${baseUrl}/api/integrations/google-sheets/otp-sync`;

  return (
    <AdminGoogleSheetSync
      initial={await getGoogleSheetStagingView()}
      endpointUrl={endpointUrl}
    />
  );
}
