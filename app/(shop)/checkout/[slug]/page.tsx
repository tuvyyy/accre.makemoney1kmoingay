import { notFound } from "next/navigation";
import { CheckoutForm } from "@/components/shop/CheckoutForm";
import { MaintenanceBanner } from "@/components/shop/MaintenanceBanner";
import { OrderSummary } from "@/components/shop/OrderSummary";
import { getProductBySlug, getSettings } from "@/lib/db";

export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [product, settings] = await Promise.all([
    getProductBySlug(slug),
    getSettings(),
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
    <div className="min-h-screen bg-[#0a0f1c] text-[#f4ecdc]">
      <MaintenanceBanner settings={settings} />
      <section className="mx-auto grid max-w-7xl gap-5 px-4 py-6 sm:px-6 lg:grid-cols-[1.1fr_0.78fr] lg:py-10">
        <CheckoutForm disabledReason={disabledReason} product={product} />
        <OrderSummary product={product} />
      </section>
    </div>
  );
}
