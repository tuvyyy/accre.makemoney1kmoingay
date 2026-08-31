import { AdminUsersManager } from "@/components/admin/AdminUsersManager";
import { getAdminCustomers } from "@/lib/db";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams?: Promise<{ q?: string }>;
}) {
  await requireAdminPagePermission("customers.read");
  const query = (await searchParams)?.q?.slice(0, 120) ?? "";
  return <AdminUsersManager initialCustomers={await getAdminCustomers()} initialQuery={query} />;
}
