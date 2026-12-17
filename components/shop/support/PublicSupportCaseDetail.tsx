import { CalendarClock, ExternalLink, MessageSquareText, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { SupportCaseInteraction } from "@/components/shop/support/SupportCaseInteraction";
import { eligibilityLabels, eventLabels, formatSupportDate, issueLabels, statusLabels } from "@/lib/support-cases/display";
import type { PublicSupportCase } from "@/types";

export function PublicSupportCaseDetail({ supportCase, endpoint, orderHref, accessToken, guest = false }: {
  supportCase: PublicSupportCase;
  endpoint: string;
  orderHref: string;
  accessToken?: string | null;
  guest?: boolean;
}) {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section className="space-y-5">
        <div className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-mono text-xs text-white/45">{supportCase.case_code}</p>
              <h2 className="mt-2 text-2xl font-bold">{issueLabels[supportCase.issue_type]}</h2>
            </div>
            <span className="rounded-full border border-[#caaa98]/35 bg-[#caaa98]/10 px-3 py-1 text-xs font-bold text-[#e7d2a8]">{statusLabels[supportCase.status]}</span>
          </div>
          <dl className="mt-5 grid gap-4 border-t border-white/10 pt-5 sm:grid-cols-2">
            <div><dt className="text-xs uppercase text-white/40">Sản phẩm</dt><dd className="mt-1 font-semibold">{supportCase.product_name}</dd></div>
            <div><dt className="text-xs uppercase text-white/40">Đơn hàng</dt><dd className="mt-1"><Link className="inline-flex items-center gap-1 font-mono text-sm text-[#ff8a70] hover:underline" href={orderHref}>{supportCase.order_code}<ExternalLink size={13} /></Link></dd></div>
            <div><dt className="text-xs uppercase text-white/40">Bảo hành</dt><dd className="mt-1 font-semibold">{eligibilityLabels[supportCase.eligibility.status]}</dd></div>
            <div><dt className="text-xs uppercase text-white/40">Cập nhật</dt><dd className="mt-1 text-sm">{formatSupportDate(supportCase.updated_at)}</dd></div>
          </dl>
          <div className="mt-5 border-t border-white/10 pt-5"><p className="text-xs uppercase text-white/40">Mô tả đã gửi</p><p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-white/75">{supportCase.description}</p></div>
          {supportCase.resolution ? <div className="mt-5 rounded-md border border-emerald-300/25 bg-emerald-300/10 p-4"><p className="text-xs font-bold uppercase text-emerald-200">Kết quả xử lý</p><p className="mt-2 text-sm leading-6">{supportCase.resolution.note}</p>{supportCase.resolution.type === "REPLACED" ? <Link className="mt-3 inline-flex items-center gap-2 rounded-md bg-[#caaa98] px-4 py-2 text-sm font-bold text-[#202940] hover:bg-[#dcc39a]" href={orderHref}>Xem thông tin thay thế<ExternalLink size={14} /></Link> : null}</div> : null}
        </div>
        <div className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
          <h3 className="flex items-center gap-2 text-lg font-bold"><MessageSquareText size={19} />Tiến trình hỗ trợ</h3>
          <ol className="mt-5 space-y-0">
            {supportCase.timeline.map((event, index) => (
              <li className="relative grid grid-cols-[1rem_minmax(0,1fr)] gap-3 pb-6 last:pb-0" key={`${event.created_at}-${index}`}>
                <div className="relative"><span className="relative z-10 mt-1 block h-3 w-3 rounded-full bg-[#d0b17e]" />{index < supportCase.timeline.length - 1 ? <span className="absolute left-[5px] top-3 h-full w-px bg-white/15" /> : null}</div>
                <div><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{eventLabels[event.event_type]}</p><time className="text-xs text-white/40">{formatSupportDate(event.created_at)}</time></div>{event.message ? <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-white/65">{event.message}</p> : null}</div>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <aside className="space-y-5">
        <div className="rounded-lg border border-white/10 bg-white/[0.04] p-5"><h3 className="flex items-center gap-2 font-bold"><ShieldCheck size={18} />Tình trạng bảo hành</h3><p className="mt-3 text-lg font-bold">{eligibilityLabels[supportCase.eligibility.status]}</p>{supportCase.eligibility.expires_at ? <p className="mt-1 flex items-center gap-2 text-sm text-white/55"><CalendarClock size={15} />Đến {formatSupportDate(supportCase.eligibility.expires_at)}</p> : null}</div>
        <SupportCaseInteraction accessToken={accessToken} endpoint={endpoint} canCancel={supportCase.status === "NEW"} guest={guest} needsReply={supportCase.status === "WAITING_CUSTOMER"} />
      </aside>
    </div>
  );
}
