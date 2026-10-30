import { AdminUsersManager } from "@/components/admin/AdminUsersManager";
import { getAdminCustomers } from "@/lib/db";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";
import { otpPortalEnabled } from "@/lib/otp/portal-policy";
import { hasAdminPermission } from "@/lib/auth/rbac";
import Link from "next/link";
import { Table2 } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams?: Promise<{ q?: string }>;
}) {
  const session = await requireAdminPagePermission("customers.read");
  const query = (await searchParams)?.q?.slice(0, 120) ?? "";
  return (
    <>
      {hasAdminPermission(session.role, "customers.write") && (
        <div className="mb-4 flex justify-end">
          <Link href="/admin/otp" className="inline-flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100">
            <Table2 size={15} aria-hidden="true" />
            Bảng sheet tài khoản & khách
          </Link>
        </div>
      )}
      <AdminUsersManager
        initialCustomers={await getAdminCustomers()}
        initialQuery={query}
        otpPortal={otpPortalEnabled()}
        canWrite={hasAdminPermission(session.role, "customers.write")}
      />
    </>
  );
}
