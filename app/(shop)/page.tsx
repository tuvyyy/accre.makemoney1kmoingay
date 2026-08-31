import { MaintenanceBanner } from "@/components/shop/MaintenanceBanner";
import { MagazineProductsPage } from "@/components/shop/MagazineProductsPage";
import { getActiveProducts, getPaymentSettings, getSettings } from "@/lib/db";
import { getCustomerSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function ShopHomePage({
  searchParams,
}: {
  searchParams?: Promise<{ product?: string }>;
}) {
  const params = await searchParams;
  const [products, settings, support, customer] = await Promise.all([
    getActiveProducts(),
    getSettings(),
    getPaymentSettings(),
    getCustomerSession(),
  ]);

  return (
    <MagazineProductsPage
      banner={<MaintenanceBanner settings={settings} />}
      customer={customer ? { email: customer.email, name: customer.name } : null}
      initialProductSlug={params?.product?.slice(0, 180)}
      products={products}
      support={support}
    />
  );
}
