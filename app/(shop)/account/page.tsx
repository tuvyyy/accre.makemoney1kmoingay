import { ArrowLeft, PackageCheck, UserRound } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccReWordmark } from "@/components/brand/AccReLogo";
import { CustomerLogoutButton } from "@/components/shop/CustomerLogoutButton";
import { getCustomerSession } from "@/lib/auth/session";
import { getAccountOrdersForCustomer } from "@/lib/db";
import { formatCurrency } from "@/lib/utils";
import type { OrderStatus } from "@/types";

export const dynamic = "force-dynamic";

const statusLabels: Record<OrderStatus, string> = {
  CHO_THANH_TOAN: "Chờ thanh toán", DA_THANH_TOAN: "Đã thanh toán", DANG_XU_LY: "Đang xử lý",
  DANG_GOI_API: "Đang lấy sản phẩm", DA_GIAO_HANG: "Đã giao hàng", LOI_API: "Cần hỗ trợ",
  CHO_XU_LY_THU_CONG: "Chờ admin giao", DA_HUY: "Đã hủy", DA_HOAN_TIEN: "Đã hoàn tiền",
};

export default async function CustomerAccountPage() {
  const session = await getCustomerSession();
  if (!session) redirect("/login");
  const orders = await getAccountOrdersForCustomer(session.customer_id);
  return (
    <main className="min-h-screen bg-[#0a0f1c] px-4 py-8 text-[#f4ecdc] sm:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6"><Link href="/"><AccReWordmark className="text-2xl" tone="light" /></Link><CustomerLogoutButton /></header>
        <section className="py-8">
          <Link className="inline-flex items-center gap-2 text-sm text-white/55 transition hover:text-white" href="/"><ArrowLeft size={16} />Quay lại cửa hàng</Link>
          <div className="mt-7 flex items-center gap-4"><div className="grid h-12 w-12 place-items-center rounded-full bg-[#ff5c39] text-white"><UserRound size={23} /></div><div><h1 className="text-3xl font-bold">{session.name || "Tài khoản của tôi"}</h1><p className="mt-1 text-sm text-white/50">{session.email}</p></div></div>
        </section>
        <section>
          <div className="mb-4 flex items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[#ff5c39]">Lịch sử mua hàng</p><h2 className="mt-1 text-2xl font-bold">Đơn hàng của bạn</h2></div><span className="text-sm text-white/45">{orders.length} đơn</span></div>
          <div className="overflow-hidden rounded-md border border-white/10">
            {orders.map((order) => <Link className="grid gap-3 border-b border-white/10 bg-white/[0.035] px-4 py-4 transition last:border-0 hover:bg-white/[0.07] sm:grid-cols-[1.2fr_2fr_1fr_auto] sm:items-center" href={`/order/${encodeURIComponent(order.order_code)}`} key={order.order_code}><div><div className="text-xs uppercase text-white/40">Mã đơn</div><div className="mt-1 font-mono text-sm font-semibold">{order.order_code}</div></div><div><div className="font-semibold">{order.product_name}</div><div className="mt-1 text-xs text-white/45">{new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(new Date(order.created_at))}</div></div><div className="font-bold text-[#ff7457]">{formatCurrency(order.sell_price)}</div><span className="w-fit rounded-full border border-white/15 px-3 py-1 text-xs font-semibold text-white/75">{statusLabels[order.status]}</span></Link>)}
            {orders.length === 0 ? <div className="grid min-h-64 place-items-center bg-white/[0.025] px-6 text-center"><div><PackageCheck className="mx-auto text-white/30" size={38} /><p className="mt-3 font-semibold">Bạn chưa có đơn hàng nào.</p><Link className="mt-4 inline-block rounded-md bg-[#ff5c39] px-4 py-2 text-sm font-bold text-white" href="/#products">Xem sản phẩm</Link></div></div> : null}
          </div>
        </section>
      </div>
    </main>
  );
}
