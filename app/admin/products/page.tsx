import { hasAdminPermission } from "@/lib/auth/rbac";
import { AdminProductsWorkspace } from "@/components/admin/AdminProductsWorkspace";
import { getAdminProductsPage } from "@/lib/db/admin-products";
import { getProviders } from "@/lib/db/providers";
import type { AdminProductListResult, AdminProductListStatus } from "@/types/products";
import type { Provider } from "@/types/providers";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams?: Promise<{ page?: string; provider?: string; q?: string; status?: string; tab?: string }>;
}) {
  const session = await requireAdminPagePermission("catalog.read");
  const params = await searchParams;
  const validStatuses = new Set<AdminProductListStatus>([
    "ACTIVE", "ATTENTION", "ALL", "HIDDEN", "OUT_OF_STOCK",
  ]);
  // Legacy provider=ALL links refer to API suppliers only.
  const rawProvider = params?.provider?.trim().toUpperCase();
  const providerCode = params?.tab === "own" ? "OWN_STORE"
    : params?.tab === "shop" || !rawProvider ? "ALL"
    : ["API_B", "MANUAL", "ALL"].includes(rawProvider) ? "API_ONLY" : rawProvider;
  const requestedStatus = params?.status?.toUpperCase() as AdminProductListStatus | undefined;
  const status = requestedStatus && validStatuses.has(requestedStatus)
    ? requestedStatus
    : providerCode === "OWN_STORE" || (providerCode === "ALL" && params?.q && !params.tab)
      ? "ALL"
      : "ACTIVE";
  const page = Math.max(1, Number.parseInt(params?.page ?? "1", 10) || 1);
  const query = params?.q?.slice(0, 120) ?? "";

  let initialData: AdminProductListResult;
  let providers: Provider[] = [];

  let loadFailed = false;
  try {
    const [fetchedData, fetchedProviders] = await Promise.all([
      getAdminProductsPage({ page, pageSize: 40, providerCode: providerCode === "ALL" ? null : providerCode, view: "SHOP", status, query }),
      getProviders(),
    ]);
    initialData = fetchedData;
    providers = fetchedProviders;
  } catch (error) {
    loadFailed = true;
    console.error("Failed to load admin products:", error);
    initialData = {
      items: [],
      total: 0,
      page,
      pageSize: 40,
      counts: { all: 0, active: 0, hidden: 0, outOfStock: 0, attention: 0 },
    };
  }


  return <AdminProductsWorkspace
    key={JSON.stringify([providerCode, status, page, query])}
    initialProvider={providerCode}
    initialError={loadFailed}
    canEdit={hasAdminPermission(session.role, "catalog.write")}
    canReadProviders={hasAdminPermission(session.role, "providers.read")}
    canSync={hasAdminPermission(session.role, "providers.write")}
    initialStatus={status}
    initialQuery={query}
    initialData={initialData}
    providers={providers}
  />;
}
