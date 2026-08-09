import { AdminProductsWorkspace } from "@/components/admin/AdminProductsWorkspace";
import { getAdminProducts, getAdminProviders } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams?: Promise<{ provider?: string; view?: string }>;
}) {
  const [products, providers] = await Promise.all([getAdminProducts(), getAdminProviders()]);
  const params = await searchParams;

  return <AdminProductsWorkspace
    initialProvider={params?.provider ?? "ALL"}
    initialView={params?.view === "source" ? "SOURCE" : "SHOP"}
    products={products}
    providers={providers}
  />;
}
