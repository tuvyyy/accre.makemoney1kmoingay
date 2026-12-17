import { notFound, redirect } from "next/navigation";
import { AccountSupportShell } from "@/components/shop/support/AccountSupportShell";
import { PublicSupportCaseDetail } from "@/components/shop/support/PublicSupportCaseDetail";
import { getCustomerSession } from "@/lib/auth/session";
import { getSupportCaseByCodeForCustomer } from "@/lib/db/support-cases";
import { getPublicSupportCase } from "@/lib/services/support-case-service";

export const dynamic = "force-dynamic";

export default async function CustomerSupportDetailPage({ params }: { params: Promise<{ caseCode: string }> }) {
  const session = await getCustomerSession();
  if (!session) redirect("/login");
  const { caseCode } = await params;
  const row = await getSupportCaseByCodeForCustomer(caseCode, session.customer_id);
  if (!row) notFound();
  const supportCase = await getPublicSupportCase(row);
  if (!supportCase) notFound();
  return <AccountSupportShell active="support" customerId={session.customer_id} email={session.email} name={session.name}><PublicSupportCaseDetail endpoint={`/api/account/support-cases/${encodeURIComponent(caseCode)}`} orderHref={`/order/${encodeURIComponent(supportCase.order_code)}`} supportCase={supportCase} /></AccountSupportShell>;
}
