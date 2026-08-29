import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  CreditCard,
  Package,
  Shield,
  Star,
  Users,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { FormattedProductDescription } from "@/components/shop/FormattedProductDescription";
import { ProductPurchaseButton } from "@/components/shop/ProductPurchaseButton";
import {
  FigmaChrome,
  GRAIN,
  MONO,
  SERIF,
  SIG,
} from "@/components/shop/FigmaChrome";
import { MaintenanceBanner } from "@/components/shop/MaintenanceBanner";
import { getProductBySlug, getSettings } from "@/lib/db";
import {
  cn,
  formatCurrency,
  getShortDescription,
  getStockStatusLabel,
} from "@/lib/utils";
import type { Product } from "@/types";
import type { CheckoutInputMode } from "@/types/products";

function inferCategory(product: Product) {
  const text = `${product.name} ${product.category ?? ""}`.toLowerCase();

  if (product.category) return product.category;
  if (text.includes("gpt") || text.includes("gemini") || text.includes("ai")) return "AI";
  if (text.includes("capcut") || text.includes("canva") || text.includes("adobe")) return "Design";
  if (text.includes("mail") || text.includes("gmail") || text.includes("outlook")) return "Mail";
  if (text.includes("youtube") || text.includes("netflix")) return "Streaming";
  if (text.includes("drive") || text.includes("cloud")) return "Cloud";

  return product.fulfillment_type === "API" ? "API" : "Digital";
}

function providerKey(product: Product) {
  return `${product.provider?.code ?? ""} ${product.provider?.name ?? ""} ${
    product.provider_product?.provider?.code ?? ""
  } ${product.provider_product?.provider?.name ?? ""}`.toLowerCase();
}

function productHue(product: Product, category: string) {
  const key = providerKey(product);

  if (key.includes("hatde") || key.includes("hạt dẻ")) return "#b7791f";
  if (key.includes("sumistore") || key.includes("sumi")) return "#b8875b";
  if (key.includes("canboso")) return "#256f8a";
  if (key.includes("blackhatworld") || key.includes("bhw")) return "#111827";

  const text = `${product.name} ${category}`.toLowerCase();

  if (text.includes("gpt") || text.includes("mail") || text.includes("gmail")) return "#1d4a3a";
  if (text.includes("gemini") || text.includes("outlook") || text.includes("office")) return "#1e3570";
  if (text.includes("capcut") || text.includes("canva") || text.includes("design")) return "#7a2a45";
  if (text.includes("netflix") || text.includes("youtube")) return "#7d1717";
  if (text.includes("drive") || text.includes("cloud")) return "#46297a";

  return "#214a3b";
}

function productFeatures(product: Product, category: string) {
  return Array.from(
    new Set([
      product.fulfillment_type === "API" ? "Giao sau thanh toán" : "Shop xử lý",
      getStockStatusLabel(product.stock_status),
      category,
      product.support_level || "Hỗ trợ theo đơn",
      product.warranty_policy ? "Có bảo hành" : "Xem kỹ mô tả",
    ]),
  ).slice(0, 5);
}

function providerName(product: Product) {
  return (
    product.provider?.name ??
    product.provider_product?.provider?.name ??
    product.external_product_id?.split("_").at(0)?.toUpperCase() ??
    "Digital source"
  );
}

function PurchaseAction({
  disabledReason,
  isContactOnly,
  isOutOfStock,
  slug,
  checkoutInputMode,
}: {
  disabledReason?: string;
  isContactOnly: boolean;
  isOutOfStock: boolean;
  slug: string;
  checkoutInputMode?: CheckoutInputMode;
}) {
  const baseClass =
    "flex w-full items-center justify-between rounded-2xl px-6 py-4 text-[15px] font-bold transition-all duration-200 ease-out";

  if (disabledReason || isOutOfStock) {
    return (
      <button
        className={`${baseClass} cursor-not-allowed bg-[#f4ecdc]/12 text-[#f4ecdc]/45`}
        disabled
        type="button"
      >
        <span>{disabledReason ?? "Hết hàng"}</span>
        <ArrowRight size={18} />
      </button>
    );
  }

  if (isContactOnly) {
    return (
      <Link
        className={`${baseClass} border border-[#f4ecdc]/20 bg-[#f4ecdc]/10 text-[#f4ecdc] hover:-translate-y-0.5 hover:border-[#ff5c39] hover:text-[#ff5c39]`}
        href="/#support"
      >
        <span>Liên hệ shop</span>
        <ArrowRight size={18} />
      </Link>
    );
  }

  return (
    <ProductPurchaseButton
      checkoutInputMode={checkoutInputMode}
      className={`${baseClass} bg-[#ff5c39] text-white shadow-[0_20px_55px_rgba(255,92,57,0.24)] hover:-translate-y-0.5 hover:bg-[#ff744f]`}
      productSlug={slug}
      source="product_page"
    >
      <span className="flex items-center gap-2">
        <CreditCard size={18} />
        Mua ngay
      </span>
      <ArrowRight size={18} />
    </ProductPurchaseButton>
  );
}

export default async function ProductDetailPage({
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

  const category = inferCategory(product);
  const hue = productHue(product, category);
  const features = productFeatures(product, category);
  const sourceName = providerName(product);
  const isPaused = settings.maintenance_mode || !settings.allow_new_orders;
  const isOutOfStock = product.stock_status === "OUT_OF_STOCK";
  const isContactOnly = product.stock_status === "CONTACT";
  const disabledReason = isPaused
    ? "Shop đang tạm ngưng nhận đơn"
    : undefined;
  const originalPrice = product.compare_at_price && product.compare_at_price > product.sell_price
    ? product.compare_at_price
    : 0;
  const discount =
    originalPrice > product.sell_price && originalPrice > 0
      ? Math.round(((originalPrice - product.sell_price) / originalPrice) * 100)
      : 0;

  return (
    <FigmaChrome>
      <MaintenanceBanner settings={settings} />
      <main className="min-h-[calc(100vh-30px)] bg-[#0a0f1c] text-[#f4ecdc]">
        <section className="grid min-h-[calc(100vh-30px)] lg:grid-cols-[minmax(0,1.04fr)_minmax(430px,0.96fr)]">
          <div className="flex min-h-[calc(100vh-30px)] flex-col border-r border-[#f4ecdc]/10 px-5 pb-10 pt-20 sm:px-8 lg:px-12">
            <div className="mb-10 flex items-center justify-between gap-4">
              <Link
                className="inline-flex items-center gap-2 text-sm font-bold text-[#f4ecdc]/55 transition hover:text-[#ff5c39]"
                href="/#products"
              >
                <ArrowLeft size={16} />
                Quay lại kho
              </Link>
              <span
                className="rounded-full bg-[#f4ecdc]/10 px-4 py-2 text-[10px] uppercase tracking-[0.22em] text-[#f4ecdc]/55"
                style={{ fontFamily: MONO }}
              >
                {sourceName}
              </span>
            </div>

            <div className="mb-6 flex items-baseline gap-3">
              <span
                className="text-[22px] font-light italic text-[#ff5c39]"
                style={{ fontFamily: SERIF }}
              >
                -
              </span>
              <span
                className="text-[11px] uppercase tracking-[0.35em] text-[#f4ecdc]/45"
                style={{ fontFamily: MONO }}
              >
                05 / Chi tiết sản phẩm
              </span>
            </div>

            <div className="grid flex-1 gap-8 xl:grid-cols-[1fr_260px] xl:items-end">
              <div>
                <h1
                  className="max-w-5xl animate-[storeFadeUp_700ms_ease-out_both] text-[clamp(4rem,9vw,8.8rem)] font-normal leading-[0.86] tracking-[-0.045em]"
                  style={{ fontFamily: SERIF }}
                >
                  <span className="font-light italic text-[#ff5c39]">
                    {category}
                  </span>
                  <br />
                  {product.name}
                </h1>

                <FormattedProductDescription
                  className="mt-8 max-w-2xl text-[17px] leading-7 text-[#f4ecdc]/68"
                  fallback={getShortDescription(product)}
                  value={product.description}
                />
              </div>

              <div className="space-y-4">
                <div className="text-right">
                  <div
                    className="text-[clamp(2.8rem,6vw,4.5rem)] font-normal leading-none tracking-[-0.04em]"
                    style={{ fontFamily: SERIF }}
                  >
                    {formatCurrency(product.sell_price)}
                  </div>
                  {originalPrice > 0 ? (
                    <div
                      className="mt-2 text-[11px] uppercase tracking-[0.14em] text-[#f4ecdc]/38"
                      style={{ fontFamily: MONO }}
                    >
                      <span className="line-through">
                        {formatCurrency(originalPrice)}
                      </span>
                      {discount > 0 ? ` · -${discount}%` : null}
                    </div>
                  ) : null}
                </div>
                <PurchaseAction
                  disabledReason={disabledReason}
                  isContactOnly={isContactOnly}
                  isOutOfStock={isOutOfStock}
                  slug={product.slug}
                  checkoutInputMode={product.checkout_input_mode}
                />
              </div>
            </div>

            <div
              className="mt-12 overflow-hidden rounded-[28px] p-7 shadow-[0_28px_90px_rgba(0,0,0,0.22)]"
              style={{ background: hue }}
            >
              <div
                className="absolute inset-0 opacity-25 mix-blend-overlay"
                style={{ backgroundImage: GRAIN }}
              />
              <div className="relative grid gap-8 sm:grid-cols-[1fr_auto] sm:items-end">
                <div>
                  <div
                    className="mb-3 text-[10px] uppercase tracking-[0.3em] text-[#f4ecdc]/58"
                    style={{ fontFamily: MONO }}
                  >
                    {sourceName} · {category}
                  </div>
                  <h2
                    className="text-[clamp(2rem,4vw,3.5rem)] font-normal leading-none tracking-[-0.03em]"
                    style={{ fontFamily: SERIF }}
                  >
                    {product.name}
                  </h2>
                  <div className="mt-5 flex flex-wrap gap-2">
                    {features.slice(0, 4).map((feature) => (
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#f4ecdc]/14 px-3 py-1.5 text-xs text-[#f4ecdc]"
                        key={feature}
                      >
                        <Check className="text-[#ff5c39]" size={12} />
                        {feature}
                      </span>
                    ))}
                  </div>
                </div>
                <div
                  className="text-[clamp(6rem,14vw,11rem)] font-light italic leading-[0.72] text-[#f4ecdc]/18"
                  style={{ fontFamily: SERIF }}
                >
                  {product.name.at(0)}
                </div>
              </div>
            </div>
          </div>

          <aside className="px-5 pb-10 pt-20 sm:px-8 lg:px-12">
            <div className="mx-auto max-w-[620px] overflow-hidden rounded-[30px] border border-[#f4ecdc]/85 bg-[#0d1423] shadow-[0_30px_90px_rgba(0,0,0,0.32)]">
              <div className="relative overflow-hidden px-7 py-8" style={{ background: hue }}>
                <div className="absolute inset-0 opacity-25 mix-blend-overlay" style={{ backgroundImage: GRAIN }} />
                <div className="absolute -right-8 -top-10 h-28 w-28 rounded-full border-[18px] border-[#f4ecdc]/12" />
                <div className="relative">
                  <div
                    className="mb-4 text-[10px] uppercase tracking-[0.32em] text-[#f4ecdc]/58"
                    style={{ fontFamily: MONO }}
                  >
                    Snapshot sản phẩm
                  </div>
                  <h2
                    className="max-w-md text-[clamp(2rem,4vw,3.2rem)] font-normal leading-[0.95] tracking-[-0.035em]"
                    style={{ fontFamily: SERIF }}
                  >
                    {product.name}
                  </h2>
                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-1">
                      {Array.from({ length: 5 }).map((_, index) => (
                        <Star
                          className="text-[#ff5c39]"
                          fill={index < 4 ? SIG : "transparent"}
                          key={index}
                          size={13}
                        />
                      ))}
                    </div>
                    <span
                      className="text-[10px] uppercase tracking-[0.16em] text-[#f4ecdc]/58"
                      style={{ fontFamily: MONO }}
                    >
                      {getStockStatusLabel(product.stock_status)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-5 px-7 py-7">
                <div>
                  <div
                    className="mb-3 text-[10px] uppercase tracking-[0.3em] text-[#f4ecdc]/35"
                    style={{ fontFamily: MONO }}
                  >
                    Thông tin chính
                  </div>
                  <div className="grid gap-3">
                    {[
                      ["Nguồn hàng", sourceName],
                      ["Loại xử lý", product.fulfillment_type === "API" ? "API sau thanh toán" : "Thủ công"],
                      ["Mã nguồn", product.external_product_id ?? "Ẩn"],
                    ].map(([label, value]) => (
                      <div
                        className="flex items-center justify-between gap-4 rounded-xl border border-[#f4ecdc]/10 bg-[#f4ecdc]/6 px-4 py-3"
                        key={label}
                      >
                        <span
                          className="text-[10px] uppercase tracking-[0.18em] text-[#f4ecdc]/42"
                          style={{ fontFamily: MONO }}
                        >
                          {label}
                        </span>
                        <span className="max-w-[55%] truncate text-right text-sm font-semibold text-[#f4ecdc]">
                          {value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-[#ff5c39]/25 bg-[#ff5c39]/10 px-4 py-3">
                  <div className="mb-1 flex items-center gap-2 text-sm font-bold text-[#ff5c39]">
                    <Shield size={15} />
                    Chính sách
                  </div>
                  <p
                    className="text-[14px] leading-6 text-[#f4ecdc]/78"
                    style={{ fontFamily: SERIF }}
                  >
                    {product.warranty_policy ??
                      "Không gọi API mua hàng khi khách vừa tạo đơn. Chỉ giao sau khi thanh toán khớp mã đơn."}
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  {[
                    { icon: Zap, label: "Không mua trước" },
                    { icon: BadgeCheck, label: "Snapshot đơn" },
                    { icon: Users, label: "Hỗ trợ nhanh" },
                  ].map(({ icon: Icon, label }) => (
                    <div
                      className="rounded-xl bg-[#f4ecdc]/7 p-3 text-center text-xs font-semibold text-[#f4ecdc]/70"
                      key={label}
                    >
                      <Icon className="mx-auto mb-2 text-[#ff5c39]" size={16} />
                      {label}
                    </div>
                  ))}
                </div>

                <div className="border-t border-[#f4ecdc]/16 pt-5">
                  <div className="mb-4 flex items-end justify-between gap-4">
                    <div>
                      <div
                        className="text-[10px] uppercase tracking-[0.3em] text-[#f4ecdc]/35"
                        style={{ fontFamily: MONO }}
                      >
                        Giá bán
                      </div>
                      <div
                        className="mt-1 text-[42px] font-normal leading-none tracking-[-0.03em]"
                        style={{ fontFamily: SERIF }}
                      >
                        {formatCurrency(product.sell_price)}
                      </div>
                    </div>
                    <div className="grid h-12 w-12 place-items-center rounded-full bg-[#f4ecdc] text-[#0a0f1c]">
                      <Package size={22} />
                    </div>
                  </div>

                  <div className="space-y-3">
                    <PurchaseAction
                      disabledReason={disabledReason}
                      isContactOnly={isContactOnly}
                      isOutOfStock={isOutOfStock}
                      slug={product.slug}
                      checkoutInputMode={product.checkout_input_mode}
                    />
                    <Link
                      className={cn(
                        "flex w-full items-center justify-between rounded-2xl border border-[#f4ecdc]/16 bg-[#f4ecdc]/8 px-6 py-4 text-[15px] font-bold text-[#f4ecdc]/75 transition hover:-translate-y-0.5 hover:border-[#ff5c39] hover:text-[#ff5c39]",
                      )}
                      href="/#products"
                    >
                      Xem sản phẩm khác
                      <ArrowRight size={18} />
                    </Link>
                  </div>
                </div>

                <div
                  className="flex flex-wrap items-center justify-center gap-5 border-t border-[#f4ecdc]/10 pt-4 text-[9px] uppercase tracking-[0.14em] text-[#f4ecdc]/34"
                  style={{ fontFamily: MONO }}
                >
                  <span>Giao sau thanh toán</span>
                  <span>Bảo hành theo đơn</span>
                  <span>Không lưu kho trước</span>
                </div>
              </div>
            </div>
          </aside>
        </section>

        <section className="border-t border-[#f4ecdc]/10 px-5 py-14 sm:px-8 lg:px-12">
          <div className="grid gap-4 md:grid-cols-4">
            {[
              ["01", "Tạo đơn", "Khách tạo đơn và nhận mã chuyển khoản riêng."],
              ["02", "Thanh toán", "Giao dịch được xác nhận theo đúng mã đơn."],
              ["03", "Gọi kho", "Hệ thống mới gọi đúng provider/API nguồn."],
              ["04", "Giao hàng", "Tài khoản hiển thị trực tiếp ở trang order."],
            ].map(([num, title, text]) => (
              <div
                className="rounded-2xl border border-[#f4ecdc]/10 bg-[#f4ecdc]/6 p-5"
                key={num}
              >
                <div
                  className="mb-8 text-[10px] uppercase tracking-[0.28em] text-[#ff5c39]"
                  style={{ fontFamily: MONO }}
                >
                  {num}
                </div>
                <h3 className="text-2xl font-normal" style={{ fontFamily: SERIF }}>
                  {title}
                </h3>
                <p className="mt-3 text-sm leading-6 text-[#f4ecdc]/58">{text}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </FigmaChrome>
  );
}
