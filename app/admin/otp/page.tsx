import { AdminOtpSheet } from "@/components/admin/AdminOtpSheet";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";
import { hasAdminPermission } from "@/lib/auth/rbac";
import { redirect } from "next/navigation";
import { localOtpSheetEnabled } from "@/lib/otp/local-sheet-access";
import { getOtpSheet } from "@/lib/otp/sheet-service";

export const dynamic = "force-dynamic";

export default async function AdminOtpSheetPage() {
  const session = await requireAdminPagePermission("dashboard.read");
  if (!hasAdminPermission(session.role, "customers.write")) redirect("/admin/otp/overview");
  return <AdminOtpSheet initial={await getOtpSheet()} localPreview={localOtpSheetEnabled()} />;
}
