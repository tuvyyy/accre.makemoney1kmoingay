import { MaintenanceBanner } from "@/components/shop/MaintenanceBanner";
import { MagazineProductsPage } from "@/components/shop/MagazineProductsPage";
import { getActiveProducts, getPaymentSettings, getSettings } from "@/lib/db";
import { getCustomerSession } from "@/lib/auth/session";
import { listCustomerGrants } from "@/lib/otp/portal-service";
import { grantIsUsable, otpPortalEnabled } from "@/lib/otp/portal-policy";

export const dynamic = "force-dynamic";

/** Full catalogue: search, sort, categories and the product grid. */
export default async function ProductsPage({
  searchParams,
}: {
  searchParams?: Promise<{ category?: string; product?: string }>;
}) {
  const params = await searchParams;
  const initialCategory = params?.category?.slice(0, 80);
  const initialProductSlug = params?.product?.slice(0, 180);
  const [products, settings, support, customer] = await Promise.all([
    getActiveProducts(),
    getSettings(),
    getPaymentSettings(),
    getCustomerSession(),
  ]);
  const grants = customer && otpPortalEnabled() ? await listCustomerGrants(customer.customer_id) : [];
  const hasOtpAccess = grants.some(grant => grantIsUsable(grant));

  return (
    <MagazineProductsPage
      banner={<MaintenanceBanner settings={settings} />}
      customer={customer ? { email: customer.email, name: customer.name, hasOtpAccess } : null}
      initialCategory={initialCategory}
      initialProductSlug={initialProductSlug}
      products={products}
      support={support}
    />
  );
}
