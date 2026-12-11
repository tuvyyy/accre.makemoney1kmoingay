import { MaintenanceBanner } from "@/components/shop/MaintenanceBanner";
import { HomeLanding } from "@/components/shop/storefront/HomeLanding";
import { getActiveProducts, getPaymentSettings, getSettings } from "@/lib/db";
import { getCustomerSession } from "@/lib/auth/session";
import { listCustomerGrants } from "@/lib/otp/portal-service";
import { grantIsUsable, otpPortalEnabled } from "@/lib/otp/portal-policy";

export const dynamic = "force-dynamic";

export default async function ShopHomePage({
  searchParams,
}: {
  searchParams?: Promise<{ product?: string }>;
}) {
  const params = await searchParams;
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
    <HomeLanding
      banner={<MaintenanceBanner settings={settings} />}
      customer={customer ? { email: customer.email, name: customer.name, hasOtpAccess } : null}
      initialProductSlug={initialProductSlug}
      products={products}
      support={support}
    />
  );
}
