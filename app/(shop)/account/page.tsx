import { LifeBuoy, PackageCheck } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountSupportShell } from "@/components/shop/support/AccountSupportShell";
import { getCustomerSession } from "@/lib/auth/session";
import { getAccountOrdersForCustomer } from "@/lib/db";
import { evaluatePublicOrderWarranty, publicWarrantySummary } from "@/lib/support-cases/public-warranty";
import { formatCurrency } from "@/lib/utils";
import type { OrderStatus } from "@/types";

export const dynamic = "force-dynamic";

const statusLabels: Record<OrderStatus, string> = {
  CHO_THANH_TOAN: "Chờ thanh toán",
  DA_THANH_TOAN: "Đã thanh toán",
  DANG_XU_LY: "Đang xử lý",
  DANG_GOI_API: "Đang lấy sản phẩm",
  DA_GIAO_HANG: "Đã giao hàng",
  LOI_API: "Cần hỗ trợ",
  CHO_XU_LY_THU_CONG: "Chờ admin giao",
  DA_HUY: "Đã hủy",
  DA_HOAN_TIEN: "Đã hoàn tiền",
};

export default async function CustomerAccountPage() {
  const session = await getCustomerSession();
  if (!session) redirect("/login");
  const orders = await getAccountOrdersForCustomer(session.customer_id);

  return (
    <AccountSupportShell active="orders" email={session.email} name={session.name}>
      <section>
        <div className="mb-4 flex items-end justify-between gap-4">
          <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[#ff7457]">Lịch sử mua hàng</p><h2 className="mt-1 text-2xl font-bold">Đơn hàng của bạn</h2></div>
          <span className="text-sm text-white/45">{orders.length} đơn</span>
        </div>
        <div className="space-y-3">
          {orders.map((order) => {
            const warranty = evaluatePublicOrderWarranty(order);
            return (
              <article className="rounded-lg border border-white/10 bg-white/[0.035] p-4 transition hover:border-white/20" key={order.order_code}>
                <div className="grid gap-4 sm:grid-cols-[minmax(0,1.6fr)_minmax(10rem,0.8fr)_auto] sm:items-center">
                  <div><p className="font-semibold">{order.product_name}</p><p className="mt-1 font-mono text-xs text-white/45">{order.order_code}</p><p className="mt-2 text-sm text-[#d8c7a9]">{publicWarrantySummary(warranty)}</p></div>
                  <div><p className="font-bold text-[#ff8a70]">{formatCurrency(order.sell_price)}</p><p className="mt-1 text-xs text-white/45">{statusLabels[order.status]}</p></div>
                  <div className="flex flex-wrap gap-2 sm:justify-end">
                    <Link className="inline-flex h-10 items-center rounded-md border border-white/15 px-3 text-sm font-bold hover:bg-white/5" href={`/order/${encodeURIComponent(order.order_code)}`}>Xem đơn</Link>
                    <Link className="inline-flex h-10 items-center gap-2 rounded-md bg-[#ff5c39] px-3 text-sm font-bold text-white hover:bg-[#ff7457]" href={`/account/orders/${encodeURIComponent(order.order_code)}/support`}><LifeBuoy size={16} />Yêu cầu hỗ trợ</Link>
                  </div>
                </div>
              </article>
            );
          })}
          {orders.length === 0 ? <div className="grid min-h-64 place-items-center rounded-lg border border-white/10 bg-white/[0.025] px-6 text-center"><div><PackageCheck className="mx-auto text-white/30" size={38} /><p className="mt-3 font-semibold">Bạn chưa có đơn hàng nào.</p><Link className="mt-4 inline-block rounded-md bg-[#ff5c39] px-4 py-2 text-sm font-bold text-white" href="/#products">Xem sản phẩm</Link></div></div> : null}
        </div>
      </section>
    </AccountSupportShell>
  );
}
