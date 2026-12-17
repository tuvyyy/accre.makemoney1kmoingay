import { notFound } from "next/navigation";
import { CheckoutHelpLine } from "@/components/shop/CheckoutHelpLine";
import { CheckoutView } from "@/components/shop/CheckoutView";
import { MaintenanceBanner } from "@/components/shop/MaintenanceBanner";
import { supportZaloHref } from "@/components/shop/ShopContactFooter";
import { getCustomerSession } from "@/lib/auth/session";
import { getPaymentSettings, getProductBySlug, getSettings } from "@/lib/db";
import styles from "@/components/shop/checkout.module.css";
import { StorefrontShell } from "@/components/vintage/StorefrontShell";

export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [product, settings, support, customer] = await Promise.all([
    getProductBySlug(slug),
    getSettings(),
    getPaymentSettings(),
    getCustomerSession(),
  ]);

  if (!product) {
    notFound();
  }

  const disabledReason = settings.maintenance_mode
    ? "Shop đang bảo trì, vui lòng quay lại sau."
    : !settings.allow_new_orders
      ? "Shop đang tạm ngưng nhận đơn mới."
      : product.stock_status === "OUT_OF_STOCK"
        ? "Sản phẩm đã hết hàng."
        : undefined;

  return (
    <StorefrontShell section="products">
      <div className={`${styles.viewport} ${styles.inShell}`}>
      <MaintenanceBanner settings={settings} />
      <CheckoutView
        customer={customer ? { name: customer.name, email: customer.email } : null}
        disabledReason={disabledReason}
        product={product}
      />
      <CheckoutHelpLine zaloHref={supportZaloHref(support)} />
      </div>
    </StorefrontShell>
  );
}
