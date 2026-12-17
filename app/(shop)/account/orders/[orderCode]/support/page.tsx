import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AccountSupportShell } from "@/components/shop/support/AccountSupportShell";
import { SupportCreateForm } from "@/components/shop/support/SupportCreateForm";
import styles from "@/components/shop/support/support-page.module.css";
import { getCustomerSession } from "@/lib/auth/session";
import { getAccountOrderForCustomer } from "@/lib/db";
import { evaluatePublicOrderWarranty } from "@/lib/support-cases/public-warranty";

export const dynamic = "force-dynamic";

export default async function AccountOrderSupportPage({ params }: { params: Promise<{ orderCode: string }> }) {
  const session = await getCustomerSession();
  if (!session) redirect("/login");
  const { orderCode } = await params;
  const order = await getAccountOrderForCustomer(orderCode, session.customer_id);
  if (!order) notFound();
  const eligibility = evaluatePublicOrderWarranty(order);
  return (
    <AccountSupportShell active="orders" customerId={session.customer_id} email={session.email} name={session.name}>
      <Link className={styles.back} href="/account"><ArrowLeft size={16} />Quay lại đơn hàng</Link>
      <section className={styles.sheet}>
        <h2 className={styles.title}>Yêu cầu hỗ trợ</h2>
        <p className={styles.lead}>Mô tả rõ vấn đề, shop sẽ kiểm tra đơn của bạn.</p>
        <SupportCreateForm eligibility={eligibility.status} endpoint="/api/account/support-cases" orderCode={order.order_code} productName={order.product_name} redirectBase="/account/support" />
      </section>
    </AccountSupportShell>
  );
}
