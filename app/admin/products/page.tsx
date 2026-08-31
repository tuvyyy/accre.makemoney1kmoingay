import { AdminProductsWorkspace } from "@/components/admin/AdminProductsWorkspace";
import { getAdminProductsPage } from "@/lib/db/admin-products";
import { getProviders } from "@/lib/db/providers";
import type { AdminProductListStatus } from "@/types/products";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams?: Promise<{ page?: string; provider?: string; q?: string; status?: string }>;
}) {
  await requireAdminPagePermission("catalog.read");
  const params = await searchParams;
  const validStatuses = new Set<AdminProductListStatus>([
    "ACTIVE", "ATTENTION", "ALL", "HIDDEN", "OUT_OF_STOCK",
  ]);
  const requestedStatus = params?.status?.toUpperCase() as AdminProductListStatus | undefined;
  const status = requestedStatus && validStatuses.has(requestedStatus)
    ? requestedStatus
    : "ACTIVE";
  const page = Math.max(1, Number.parseInt(params?.page ?? "1", 10) || 1);
  const providerCode = params?.provider && params.provider !== "ALL" ? params.provider.toUpperCase() : null;
  const query = params?.q?.slice(0, 120) ?? "";
  const [initialData, providers] = await Promise.all([
    getAdminProductsPage({ page, pageSize: 40, providerCode, view: "SHOP", status, query }),
    getProviders(),
  ]);

  return <AdminProductsWorkspace
    initialProvider={params?.provider ?? "ALL"}
    initialStatus={status}
    initialQuery={query}
    initialData={initialData}
    providers={providers}
  />;
}
