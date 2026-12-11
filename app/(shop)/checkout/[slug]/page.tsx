import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckoutForm } from "@/components/shop/CheckoutForm";
import { MaintenanceBanner } from "@/components/shop/MaintenanceBanner";
import { OrderSummary } from "@/components/shop/OrderSummary";
import { supportZaloHref } from "@/components/shop/ShopContactFooter";
import { getCustomerSession } from "@/lib/auth/session";
import { getPaymentSettings, getProductBySlug, getSettings } from "@/lib/db";
import styles from "@/components/shop/checkout.module.css";
import { VintageFrame } from "@/components/vintage/VintageFrame";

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
    <div className={styles.page}>
      <VintageFrame />
      <div className={styles.viewport}>
      <MaintenanceBanner settings={settings} />
      <section className={styles.layout}>
        <OrderSummary product={product} />
        <CheckoutForm
          customer={customer ? { name: customer.name, email: customer.email } : null}
          disabledReason={disabledReason}
          product={product}
        />
      </section>
      <p className={styles.postscript}>
        <b>P.S.</b>
        Cần giúp đỡ?
        <span className={styles.postscriptLinks}>
          <a className={styles.postscriptLink} href={supportZaloHref(support)} rel="noopener noreferrer" target="_blank">Nhắn Zalo Admin <ArrowUpRight aria-hidden="true" size={13} /></a>
          <Link className={styles.postscriptLink} href="/#lookup">Tra cứu đơn hàng</Link>
        </span>
      </p>
      </div>
    </div>
  );
}
