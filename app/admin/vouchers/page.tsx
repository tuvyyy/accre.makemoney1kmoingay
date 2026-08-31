import { AdminVouchersWorkspace } from "@/components/admin/vouchers/AdminVouchersWorkspace";
import { getAdminVouchersPage } from "@/lib/db/vouchers";
import type { AdminVoucherStatus } from "@/types";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

const STATUSES = new Set<AdminVoucherStatus | "ALL">([
  "ALL", "RUNNING", "UPCOMING", "EXPIRED", "DISABLED", "EXHAUSTED",
]);

export default async function AdminVouchersPage({
  searchParams,
}: {
  searchParams?: Promise<{ page?: string; q?: string; status?: string }>;
}) {
  await requireAdminPagePermission("marketing.read");
  const params = await searchParams;
  const requestedStatus = (params?.status?.toUpperCase() ?? "RUNNING") as AdminVoucherStatus | "ALL";
  const status = STATUSES.has(requestedStatus) ? requestedStatus : "RUNNING";
  const page = Math.max(1, Number.parseInt(params?.page ?? "1", 10) || 1);
  const query = params?.q?.trim().slice(0, 64) ?? "";
  const data = await getAdminVouchersPage({ page, pageSize: 40, query, status });

  return <AdminVouchersWorkspace data={data} query={query} status={status} />;
}
