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
  await requireAdminPagePermission("catalog.read");
  const params = await searchParams;
  const validStatuses = new Set<AdminProductListStatus>([
    "ACTIVE", "ATTENTION", "ALL", "HIDDEN", "OUT_OF_STOCK",
  ]);
  const rawProvider = params?.tab === "own"
    ? "OWN_STORE"
    : params?.provider
      ? params.provider.trim()
      : "OWN_STORE";
  const normalizedInitialProvider = ["API_B", "MANUAL", "ALL"].includes(rawProvider.toUpperCase())
    ? "API_ONLY"
    : rawProvider.toUpperCase() === "OWN_STORE"
      ? "OWN_STORE"
      : rawProvider;
  const requestedStatus = params?.status?.toUpperCase() as AdminProductListStatus | undefined;
  const status = requestedStatus && validStatuses.has(requestedStatus)
    ? requestedStatus
    : normalizedInitialProvider === "OWN_STORE"
      ? "ALL"
      : "ACTIVE";
  const page = Math.max(1, Number.parseInt(params?.page ?? "1", 10) || 1);
  const providerCode = normalizedInitialProvider.toUpperCase();
  const query = params?.q?.slice(0, 120) ?? "";

  let initialData: AdminProductListResult;
  let providers: Provider[] = [];

  try {
    const [fetchedData, fetchedProviders] = await Promise.all([
      getAdminProductsPage({ page, pageSize: 40, providerCode, view: "SHOP", status, query }),
      getProviders(),
    ]);
    initialData = fetchedData;
    providers = fetchedProviders;
  } catch (error) {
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
    initialProvider={normalizedInitialProvider}
    initialStatus={status}
    initialQuery={query}
    initialData={initialData}
    providers={providers}
  />;
}
