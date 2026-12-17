import { notFound } from "next/navigation";
import { AccountOrderList } from "@/components/shop/support/AccountOrderList";
import { VintageAccountShell } from "@/components/shop/support/VintageAccountShell";
import type { OrderStatus, PublicOrder } from "@/types";

export const dynamic = "force-dynamic";

const DAY = 86_400_000;

function order(code: string, name: string, price: number, status: OrderStatus, ageDays: number, extra: Partial<PublicOrder> = {}): PublicOrder {
  const created = new Date(Date.now() - ageDays * DAY).toISOString();
  const delivered = status === "DA_GIAO_HANG" ? created : null;
  return {
    order_code: code, customer_name: "0368000000", customer_contact: "0368000000", product_name: name,
    list_price: price, discount_amount: 0, voucher_code: null, final_amount: price, sell_price: price, status,
    payment_content: code, payment_provider: null, payment_status: null, payos_order_code: null, payos_checkout_url: null,
    payos_qr_code: null, paid_amount: price, paid_at: created, delivery_data: null, fulfillment_progress: null,
    delivered_at: delivered, warranty_policy_snapshot: delivered ? "Bảo hành 30 ngày" : null,
    warranty_started_at: delivered, warranty_expires_at: delivered ? new Date(Date.parse(delivered) + 30 * DAY).toISOString() : null,
    created_at: created, updated_at: created, ...extra,
  };
}

const ORDERS: PublicOrder[] = [
  order("AR8K2Q7M", "Chat GPT Plus 1 tháng", 99_000, "DA_GIAO_HANG", 3),
  order("ARX4P9TD", "Canva Pro 1 năm (dùng email riêng)", 149_000, "DANG_XU_LY", 0),
  order("AR2LM5VC", "YouTube Premium 6 tháng", 89_000, "DA_GIAO_HANG", 45),
  order("ARQ7N3HB", "Netflix Premium 1 tháng", 79_000, "DA_HUY", 60),
];

// Dev-only: the "Đơn của tôi" page with fixture orders (?empty=1 for no orders).
export default async function AccountPreviewPage({ searchParams }: { searchParams: Promise<{ empty?: string }> }) {
  if (process.env.NODE_ENV !== "development" || process.env.VERCEL) notFound();
  const orders = (await searchParams).empty ? [] : ORDERS;
  return (
    <VintageAccountShell active="orders" email="khach@example.com" name="0368000000" orderCount={orders.length}>
      <AccountOrderList orders={orders} />
    </VintageAccountShell>
  );
}
