import { AdminProductsWorkspace } from "@/components/admin/AdminProductsWorkspace";
import { getAdminProductsPage } from "@/lib/db/admin-products";
import { getAdminProviders } from "@/lib/db/providers";
import type { AdminProductListStatus } from "@/types/products";

export const dynamic = "force-dynamic";

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams?: Promise<{ page?: string; provider?: string; q?: string; status?: string; view?: string }>;
}) {
  const params = await searchParams;
  const view = params?.view === "source" ? "SOURCE" : "SHOP";
  const validStatuses = new Set<AdminProductListStatus>([
    "ACTIVE", "ATTENTION", "ALL", "HIDDEN", "OUT_OF_STOCK", "AVAILABLE", "RECENT",
  ]);
  const requestedStatus = params?.status?.toUpperCase() as AdminProductListStatus | undefined;
  const status = requestedStatus && validStatuses.has(requestedStatus)
    ? requestedStatus
    : view === "SOURCE" ? "ALL" : "ACTIVE";
  const page = Math.max(1, Number.parseInt(params?.page ?? "1", 10) || 1);
  const providerCode = params?.provider && params.provider !== "ALL" ? params.provider.toUpperCase() : null;
  const query = params?.q?.slice(0, 120) ?? "";
  const [initialData, providers] = await Promise.all([
    getAdminProductsPage({ page, pageSize: 40, providerCode, view, status, query }),
    getAdminProviders(),
  ]);

  return <AdminProductsWorkspace
    initialProvider={params?.provider ?? "ALL"}
    initialView={view}
    initialStatus={status}
    initialQuery={query}
    initialData={initialData}
    providers={providers}
  />;
}
