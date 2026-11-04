import { notFound } from "next/navigation";
import { CheckoutForm } from "@/components/shop/CheckoutForm";
import { MaintenanceBanner } from "@/components/shop/MaintenanceBanner";
import { OrderSummary } from "@/components/shop/OrderSummary";
import { ShopContactFooter } from "@/components/shop/ShopContactFooter";
import { getPaymentSettings, getProductBySlug, getSettings } from "@/lib/db";
import styles from "@/components/shop/checkout.module.css";
import { VintageFrame } from "@/components/vintage/VintageFrame";

export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [product, settings, support] = await Promise.all([
    getProductBySlug(slug),
    getSettings(),
    getPaymentSettings(),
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
    <div className={styles.page}>
      <VintageFrame />
      <div className={styles.viewport}>
      <MaintenanceBanner settings={settings} />
      <section className={styles.layout}>
        <CheckoutForm disabledReason={disabledReason} product={product} />
        <OrderSummary product={product} />
      </section>
      <ShopContactFooter compact support={support} />
      </div>
    </div>
  );
}
