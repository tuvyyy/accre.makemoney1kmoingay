import { AdminUsersManager } from "@/components/admin/AdminUsersManager";
import { getAdminCustomers } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  return <AdminUsersManager initialCustomers={await getAdminCustomers()} />;
}
