import { WarrantyDetails } from "@/components/shop/WarrantyDetails";
import { policyLabel } from "@/lib/warranty";
import { LifeBuoy, PackageCheck } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountSupportShell } from "@/components/shop/support/AccountSupportShell";
import { getCustomerSession } from "@/lib/auth/session";
import { getAccountOrdersForCustomer } from "@/lib/db";
import { evaluatePublicOrderWarranty, publicWarrantySummary } from "@/lib/support-cases/public-warranty";
import { formatCurrency } from "@/lib/utils";
import type { OrderStatus } from "@/types";
import styles from "@/components/shop/support/account-orders.module.css";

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
        <div className={styles.heading}>
          <div><p className={styles.eyebrow}>Lịch sử mua hàng</p><h2 className={styles.title}>Đơn hàng của bạn</h2></div>
          <span className={styles.muted}>{orders.length} đơn</span>
        </div>
        <div className={styles.list}>
          {orders.map((order) => {
            const warranty = evaluatePublicOrderWarranty(order);
            return (
              <article className={styles.card} key={order.order_code}>
                <div className="grid gap-4 sm:grid-cols-[minmax(0,1.6fr)_minmax(10rem,0.8fr)_auto] sm:items-center">
                  <div><p className="font-semibold">{order.product_name}</p><p className={styles.code}>{order.order_code}</p><p className={styles.warranty}>{publicWarrantySummary(warranty)}</p>
                    {(order.warranty_terms_snapshot?.usage || order.warranty_terms_snapshot?.conditions || !!order.warranty_terms_snapshot?.remedies.length) && <details className="mt-2 text-sm">
                      <summary className="cursor-pointer font-semibold">{policyLabel(order.warranty_policy_snapshot || "Chi tiết gói", order.warranty_terms_snapshot.usage)}</summary>
                      <WarrantyDetails terms={order.warranty_terms_snapshot} policy={order.warranty_policy_snapshot} />
                    </details>}
                  </div>
                  <div><p className={styles.price}>{formatCurrency(order.sell_price)}</p><p className={styles.status}>{statusLabels[order.status]}</p></div>
                  <div className="flex flex-wrap gap-2 sm:justify-end">
                    <Link className={styles.button} href={`/order/${encodeURIComponent(order.order_code)}`}>Xem đơn</Link>
                    <Link className={`${styles.button} ${styles.primary}`} href={`/account/orders/${encodeURIComponent(order.order_code)}/support`}><LifeBuoy size={16} />{warranty.status === "ELIGIBLE" ? "Yêu cầu bảo hành" : "Yêu cầu hỗ trợ"}</Link>
                  </div>
                </div>
              </article>
            );
          })}
          {orders.length === 0 ? <div className={styles.empty}><div><PackageCheck size={38} aria-hidden="true" /><p>Bạn chưa có đơn hàng nào.</p><Link className={`${styles.button} ${styles.primary}`} href="/#products">Xem sản phẩm</Link></div></div> : null}
        </div>
      </section>
    </AccountSupportShell>
  );
}
