import { AdminUsersManager } from "@/components/admin/AdminUsersManager";
import { getAdminCustomers } from "@/lib/db";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";
import { otpPortalEnabled } from "@/lib/otp/portal-policy";
import { hasAdminPermission } from "@/lib/auth/rbac";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams?: Promise<{ q?: string }>;
}) {
  const session = await requireAdminPagePermission("customers.read");
  const query = (await searchParams)?.q?.slice(0, 120) ?? "";
  return (
    <AdminUsersManager
      initialCustomers={await getAdminCustomers()}
      initialQuery={query}
      otpPortal={otpPortalEnabled()}
      canWrite={hasAdminPermission(session.role, "customers.write")}
    />
  );
}
