import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SupportCreateForm } from "@/components/shop/support/SupportCreateForm";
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
    <main className="min-h-screen bg-[#0a0f1c] px-4 py-8 text-[#f4ecdc]">
      <div className="mx-auto max-w-5xl">
        <Link className="inline-flex items-center gap-2 text-sm text-white/55 hover:text-white" href={`/order/${encodeURIComponent(code)}${accessSuffix}`}><ArrowLeft size={16} />Quay lại đơn hàng</Link>
        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <section className="rounded-lg border border-white/10 bg-[#0d1424] p-5 sm:p-7">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#ff7457]">Yêu cầu hỗ trợ</p>
            <h1 className="mt-2 text-3xl font-bold">Shop sẽ kiểm tra đơn của bạn</h1>
            <p className="mt-2 text-sm leading-6 text-white/55">Mô tả rõ vấn đề để yêu cầu được xử lý nhanh hơn.</p>
            <div className="mt-7"><SupportCreateForm accessToken={accessToken} eligibility={eligibility.status} endpoint={endpoint} guest orderCode={order.order_code} productName={order.product_name} redirectBase={`/order/${encodeURIComponent(code)}/support`} /></div>
          </section>
          <aside className="rounded-lg border border-white/10 bg-white/[0.035] p-5">
            <h2 className="font-bold">Yêu cầu đã gửi</h2>
            <div className="mt-4 space-y-3">
              {supportCases.map((supportCase) => <Link className="block rounded-md border border-white/10 p-3 hover:bg-white/5" href={`/order/${encodeURIComponent(code)}/support/${encodeURIComponent(supportCase.case_code)}${accessSuffix}`} key={supportCase.case_code}><p className="font-mono text-xs text-white/40">{supportCase.case_code}</p><p className="mt-1 text-sm font-bold">{issueLabels[supportCase.issue_type]}</p><div className="mt-2 flex items-center justify-between gap-2 text-xs"><span className="text-[#e7d2a8]">{statusLabels[supportCase.status]}</span><span className="text-white/35">{formatSupportDate(supportCase.updated_at)}</span></div></Link>)}
              {supportCases.length === 0 ? <p className="text-sm leading-6 text-white/45">Đơn này chưa có yêu cầu hỗ trợ.</p> : null}
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
