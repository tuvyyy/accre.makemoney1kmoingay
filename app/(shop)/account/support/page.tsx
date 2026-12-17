import { LifeBuoy } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountSupportShell } from "@/components/shop/support/AccountSupportShell";
import { getCustomerSession } from "@/lib/auth/session";
import { getPublicSupportCaseList } from "@/lib/services/support-case-service";
import { formatSupportDate, issueLabels, statusLabels } from "@/lib/support-cases/display";

export const dynamic = "force-dynamic";

export default async function CustomerSupportListPage() {
  const session = await getCustomerSession();
  if (!session) redirect("/login");
  const supportCases = await getPublicSupportCaseList({ customerId: session.customer_id });

  return (
    <AccountSupportShell active="support" customerId={session.customer_id} email={session.email} name={session.name}>
      <section>
        <div className="mb-4"><p className="text-xs font-bold uppercase tracking-[0.18em] text-[#ff7457]">Theo dõi yêu cầu</p><h2 className="mt-1 text-2xl font-bold">Hỗ trợ & Bảo hành</h2></div>
        <div className="space-y-3">
          {supportCases.map((supportCase) => (
            <Link className="block rounded-lg border border-white/10 bg-white/[0.035] p-4 transition hover:border-white/25 hover:bg-white/[0.055]" href={`/account/support/${encodeURIComponent(supportCase.case_code)}`} key={supportCase.case_code}>
              <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="font-mono text-xs text-white/45">{supportCase.case_code}</p><h3 className="mt-1 font-bold">{supportCase.product_name}</h3><p className="mt-2 text-sm text-white/65">{issueLabels[supportCase.issue_type]}</p></div><div className="text-right"><span className="inline-flex rounded-full border border-[#caaa98]/30 bg-[#caaa98]/10 px-3 py-1 text-xs font-bold text-[#e7d2a8]">{statusLabels[supportCase.status]}</span><p className="mt-2 text-xs text-white/40">Cập nhật {formatSupportDate(supportCase.updated_at)}</p></div></div>
            </Link>
          ))}
          {supportCases.length === 0 ? <div className="grid min-h-64 place-items-center rounded-lg border border-white/10 bg-white/[0.025] p-6 text-center"><div><LifeBuoy className="mx-auto text-white/30" size={38} /><p className="mt-3 font-semibold">Bạn chưa có yêu cầu hỗ trợ nào.</p><p className="mt-1 text-sm text-white/45">Mở một đơn hàng để gửi yêu cầu khi cần.</p></div></div> : null}
        </div>
      </section>
    </AccountSupportShell>
  );
}
