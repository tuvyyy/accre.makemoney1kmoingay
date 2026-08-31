import { AdminAdminsManager } from "@/components/admin/AdminAdminsManager";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";
import { getAdminUsers } from "@/lib/db/admin-users";

export const dynamic = "force-dynamic";

export default async function AdminAdminsPage() {
  const session = await requireAdminPagePermission("admins.manage");
  const users = await getAdminUsers();
  return <AdminAdminsManager currentAdminId={session.adminId} initialUsers={users} />;
}
