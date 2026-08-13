import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PublicSupportCaseDetail } from "@/components/shop/support/PublicSupportCaseDetail";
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
  return <main className="min-h-screen bg-[#0a0f1c] px-4 py-8 text-[#f4ecdc]"><div className="mx-auto max-w-6xl"><Link className="mb-7 inline-flex items-center gap-2 text-sm text-white/55 hover:text-white" href={`/order/${encodeURIComponent(code)}/support${suffix}`}><ArrowLeft size={16} />Quay lại hỗ trợ</Link><PublicSupportCaseDetail accessToken={accessToken} endpoint={endpoint} guest orderHref={`/order/${encodeURIComponent(code)}${suffix}`} supportCase={supportCase} /></div></main>;
}
