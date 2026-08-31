import { AdminSettingsForm } from "@/components/admin/AdminSettingsForm";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";
import { getManagedAdminSettings } from "@/lib/db/admin-settings";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  await requireAdminPagePermission("settings.read");
  const settings = await getManagedAdminSettings();
  return <AdminSettingsForm initialSettings={settings} />;
}
