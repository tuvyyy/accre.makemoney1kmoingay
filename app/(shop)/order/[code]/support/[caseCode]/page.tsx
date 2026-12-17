import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PublicSupportCaseDetail } from "@/components/shop/support/PublicSupportCaseDetail";
import styles from "@/components/shop/support/support-page.module.css";
import { StorefrontShell } from "@/components/vintage/StorefrontShell";
import { getOrderAuthorization } from "@/lib/auth/order-access";
import { getAuthorizedSupportOrderId, getSupportCaseByCodeForOrder } from "@/lib/db/support-cases";
import { getPublicSupportCase } from "@/lib/services/support-case-service";

export const dynamic = "force-dynamic";

export default async function GuestSupportDetailPage({ params, searchParams }: {
  params: Promise<{ code: string; caseCode: string }>;
  searchParams: Promise<{ access?: string | string[] }>;
}) {
  const { code, caseCode } = await params;
  const query = await searchParams;
  const accessToken = typeof query.access === "string" ? query.access : null;
  const authorization = await getOrderAuthorization(undefined, accessToken, code);
  const orderId = await getAuthorizedSupportOrderId({ orderCode: code, ...authorization });
  if (!orderId) notFound();
  const row = await getSupportCaseByCodeForOrder(caseCode, orderId);
  if (!row) notFound();
  const supportCase = await getPublicSupportCase(row);
  if (!supportCase) notFound();
  const suffix = accessToken ? `?access=${encodeURIComponent(accessToken)}` : "";
  const endpoint = `/api/orders/${encodeURIComponent(code)}/support-cases/${encodeURIComponent(caseCode)}`;
  return (
    <StorefrontShell section="lookup">
      <div className={`${styles.page} ${styles.wide}`}>
        <Link className={styles.back} href={`/order/${encodeURIComponent(code)}/support${suffix}`}><ArrowLeft size={16} />Quay lại hỗ trợ</Link>
        <PublicSupportCaseDetail accessToken={accessToken} endpoint={endpoint} guest orderHref={`/order/${encodeURIComponent(code)}${suffix}`} supportCase={supportCase} />
      </div>
    </StorefrontShell>
  );
}
