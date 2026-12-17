import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SupportCreateForm } from "@/components/shop/support/SupportCreateForm";
import styles from "@/components/shop/support/support-page.module.css";
import { StorefrontShell } from "@/components/vintage/StorefrontShell";
import { getOrderAuthorization } from "@/lib/auth/order-access";
import { getPublicOrderByCode } from "@/lib/db";
import { getAuthorizedSupportOrderId } from "@/lib/db/support-cases";
import { getPublicSupportCaseList } from "@/lib/services/support-case-service";
import { formatSupportDate, issueLabels, statusLabels } from "@/lib/support-cases/display";
import { evaluatePublicOrderWarranty } from "@/lib/support-cases/public-warranty";

export const dynamic = "force-dynamic";

export default async function GuestOrderSupportPage({ params, searchParams }: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ access?: string | string[] }>;
}) {
  const { code } = await params;
  const query = await searchParams;
  const accessToken = typeof query.access === "string" ? query.access : null;
  const authorization = await getOrderAuthorization(undefined, accessToken, code);
  const [order, orderId] = await Promise.all([
    getPublicOrderByCode(code, authorization),
    getAuthorizedSupportOrderId({ orderCode: code, ...authorization }),
  ]);
  if (!order || !orderId) notFound();
  const supportCases = await getPublicSupportCaseList({ orderId });
  const eligibility = evaluatePublicOrderWarranty(order);
  const accessSuffix = accessToken ? `?access=${encodeURIComponent(accessToken)}` : "";
  const endpoint = `/api/orders/${encodeURIComponent(code)}/support-cases${accessSuffix}`;

  return (
    <StorefrontShell section="lookup">
      <div className={styles.page}>
        <Link className={styles.back} href={`/order/${encodeURIComponent(code)}${accessSuffix}`}><ArrowLeft size={16} />Quay lại đơn hàng</Link>
        <div className={styles.grid}>
          <section className={styles.sheet}>
            <h1 className={styles.title}>Yêu cầu hỗ trợ</h1>
            <p className={styles.lead}>Mô tả rõ vấn đề, shop sẽ kiểm tra đơn của bạn.</p>
            <SupportCreateForm accessToken={accessToken} eligibility={eligibility.status} endpoint={endpoint} guest orderCode={order.order_code} productName={order.product_name} redirectBase={`/order/${encodeURIComponent(code)}/support`} />
          </section>
          <aside className={styles.aside}>
            <h2 className={styles.asideTitle}>Yêu cầu đã gửi</h2>
            <div className={styles.cases}>
              {supportCases.map((supportCase) => (
                <Link className={styles.case} href={`/order/${encodeURIComponent(code)}/support/${encodeURIComponent(supportCase.case_code)}${accessSuffix}`} key={supportCase.case_code}>
                  <p className={styles.caseCode}>{supportCase.case_code}</p>
                  <p className={styles.caseIssue}>{issueLabels[supportCase.issue_type]}</p>
                  <div className={styles.caseMeta}><span>{statusLabels[supportCase.status]}</span><span>{formatSupportDate(supportCase.updated_at)}</span></div>
                </Link>
              ))}
              {supportCases.length === 0 ? <p className={styles.empty}>Đơn này chưa có yêu cầu hỗ trợ.</p> : null}
            </div>
          </aside>
        </div>
      </div>
    </StorefrontShell>
  );
}
