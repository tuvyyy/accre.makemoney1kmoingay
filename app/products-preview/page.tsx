import { notFound } from "next/navigation";
import { MagazineProductsPage } from "@/components/shop/MagazineProductsPage";
import type { PaymentSettings, Product } from "@/types";

export const dynamic = "force-dynamic";

const NOW = "2026-12-01T00:00:00.000Z";

function product(
  slug: string,
  name: string,
  category: string,
  price: number,
  sold: number,
  extra: Partial<Product> = {},
): Product {
  return {
    id: `preview-${slug}`, provider_product_id: null, slug, name, sell_price: price, compare_at_price: null,
    description: `${name} chính chủ, dùng ngay sau khi thanh toán.\n- Đăng nhập bằng email riêng\n- Đổi mật khẩu được`,
    warranty_policy: "Bảo hành trọn thời hạn gói.",
    support_level: null, is_active: true, show_on_web: true, created_at: NOW, updated_at: NOW,
    provider_id: null, external_product_id: null, category, image_url: null, cost_price: 0,
    sold_count: sold, stock_status: "IN_STOCK", fulfillment_type: "LOCAL_INVENTORY",
    ...extra,
  };
}

const PRODUCTS: Product[] = [
  product("chatgpt-plus", "Chat GPT Plus 1 tháng", "AI", 99_000, 1240, { fulfillment_type: "API", warranty_policy: "Bảo hành 1 tháng" }),
  product("slot-drive", "Slot Drive 2TB Chính chủ 1 tháng", "AI", 40_000, 700, { warranty_policy: "Bảo hành 1 tháng" }),
  product("canva-pro", "Canva Pro 1 năm", "Design", 149_000, 860, { warranty_policy: "Bảo hành 12 tháng" }),
  product("capcut-pro", "CapCut Pro 1 tháng", "Design", 39_000, 640, { stock_known: true, stock_quantity: 3, warranty_policy: "Bảo hành 1 tháng" }),
  product("gemini-pro", "Gemini Pro 12 tháng", "AI", 79_000, 410, { is_featured: true, warranty_policy: "Bảo hành 12 tháng" }),
  product("netflix-premium", "Netflix Premium 1 tháng", "Streaming", 89_000, 230),
  product("youtube-premium", "YouTube Premium 6 tháng", "Streaming", 29_000, 120),
  product("claude-pro", "Claude Pro 1 tháng", "AI", 449_000, 90, { stock_status: "CONTACT" }),
  product("spotify", "Spotify Premium 1 năm", "Streaming", 59_000, 0, { stock_status: "OUT_OF_STOCK" }),
  product("gmail-old", "Gmail cổ 2015", "Mail", 15_000, 300),
  product("outlook", "Outlook mail mới", "Mail", 3_000, 50, { warranty_policy: "Bảo hành 24h" }),
];

// Mirrors a sparse live catalogue: one category, same product in three packs.
const FEW: Product[] = [
  product("drive-gemini-1", "Drive 1TB + Gemini Pro (1 tháng)", "AI", 30_000, 4),
  product("drive-gemini-12", "Drive 1TB + Gemini Pro 12 tháng", "AI", 210_000, 2),
  product("drive-gemini-3", "Drive 1TB + Gemini Pro (3 tháng, mail riêng)", "AI", 60_000, 0),
];

const SUPPORT: PaymentSettings = {
  payment_bank_name: "", payment_bank_code: "", payment_account_number: "", payment_account_name: "", payment_qr_note: "",
  support_zalo_name: "acc re", support_zalo_phone: "0368878419", support_zalo_url: "", support_zalo_qr_image: "",
};

// Local development only: the /products catalogue with fixture products (no database needed).
export default async function ProductsPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; few?: string; product?: string; signed?: string }>;
}) {
  if (process.env.NODE_ENV !== "development" || process.env.VERCEL) notFound();
  const { category, few, product: productSlug, signed } = await searchParams;
  return (
    <MagazineProductsPage
      customer={signed ? { email: null, name: "0368000000", hasOtpAccess: signed === "otp" } : null}
      initialCategory={category}
      initialProductSlug={productSlug}
      products={few ? FEW : PRODUCTS}
      refreshProducts={false}
      support={SUPPORT}
    />
  );
}
