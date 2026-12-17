import { notFound } from "next/navigation";
import { HomeLanding } from "@/components/shop/storefront/HomeLanding";
import type { PaymentSettings, Product } from "@/types";

export const dynamic = "force-dynamic";

const NOW = "2026-12-01T00:00:00.000Z";

function product(slug: string, name: string, category: string, price: number, sold: number, compare?: number): Product {
  return {
    id: `preview-${slug}`, provider_product_id: null, slug, name, sell_price: price, compare_at_price: compare ?? null,
    description: `${name} chính chủ, dùng ngay sau khi thanh toán.`, warranty_policy: "Bảo hành trọn thời hạn gói.",
    support_level: null, is_active: true, show_on_web: true, created_at: NOW, updated_at: NOW,
    provider_id: null, external_product_id: null, category, image_url: null, cost_price: 0,
    sold_count: sold, stock_status: "IN_STOCK", fulfillment_type: "LOCAL_INVENTORY",
  };
}

const PRODUCTS: Product[] = [
  product("chatgpt-plus", "Chat GPT Plus", "AI", 99_000, 1240, 129_000),
  product("canva-pro", "Canva Pro", "Design", 149_000, 860),
  product("capcut-pro", "CapCut Pro", "Design", 39_000, 640),
  product("gemini-pro", "Gemini Pro", "AI", 79_000, 410),
  product("netflix-premium", "Netflix Premium", "Streaming", 89_000, 230),
  { ...product("youtube-premium", "YouTube Premium", "Streaming", 29_000, 120), is_featured: true },
];

const SUPPORT: PaymentSettings = {
  payment_bank_name: "", payment_bank_code: "", payment_account_number: "", payment_account_name: "", payment_qr_note: "",
  support_zalo_name: "acc re", support_zalo_phone: "0368878419", support_zalo_url: "", support_zalo_qr_image: "",
};

// Local development only: the storefront home with fixture products (no database needed).
export default function HomePreviewPage() {
  if (process.env.NODE_ENV !== "development" || process.env.VERCEL) notFound();
  return <HomeLanding customer={null} products={PRODUCTS} refreshProducts={false} support={SUPPORT} />;
}
