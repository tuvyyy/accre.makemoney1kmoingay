import { AlertTriangle, CheckCircle2, ChevronDown, Clock3, ReceiptText } from "lucide-react";
import Link from "next/link";
import { AdminPaymentReviewAction } from "@/components/admin/AdminPaymentReviewAction";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { getAdminPaymentEvents } from "@/lib/db/orders";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

function eventTone(status: string) {
  if (status === "MATCHED") return "green";
  if (["AMOUNT_MISMATCH", "MULTIPLE_PAYMENT", "LATE_PAYMENT", "ERROR", "VERIFY_FAILED"].includes(status)) return "red";
  if (["UNMATCHED", "IGNORED"].includes(status)) return "amber";
  return "gray";
}

function reviewLabel(reason: string | null) {
  const labels: Record<string, string> = {
    AMOUNT_MISMATCH: "Sai số tiền",
    LATE_AFTER_CANCELLATION: "Tiền đến sau khi đơn kết thúc",
    MULTIPLE_PAYMENT: "Khách thanh toán nhiều lần",
    UNMATCHED_ORDER: "Không tìm thấy đơn tương ứng",
  };
  return reason ? labels[reason] ?? reason : "Cần kiểm tra giao dịch";
}

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams?: Promise<{ focus?: string }>;
}) {
  await requireAdminPagePermission("finance.read");
  const focusId = (await searchParams)?.focus ?? null;
  const paymentEvents = await getAdminPaymentEvents(focusId);
  const pendingReviews = paymentEvents.filter((event) => event.review_status === "PENDING");

  return (
    <div className="grid gap-4">
      <Card className={pendingReviews.length ? "border-red-200 bg-red-50" : "border-emerald-200 bg-emerald-50"}>
        <div className="flex items-start gap-3">
          {pendingReviews.length ? <AlertTriangle className="mt-0.5 shrink-0 text-red-700" size={20} /> : <CheckCircle2 className="mt-0.5 shrink-0 text-emerald-700" size={20} />}
          <div>
            <h1 className="font-bold text-ink">{pendingReviews.length ? `${pendingReviews.length} khoản tiền cần xử lý` : "Không có khoản tiền bất thường đang chờ"}</h1>
            <p className="mt-1 text-sm leading-6 text-slate-600">Webhook lặp được tự bỏ qua. Danh sách này chỉ giữ tiền thật cần kiểm tra và hoàn; ghi nhận tại đây không tự chuyển tiền.</p>
          </div>
        </div>
      </Card>

      {pendingReviews.length ? (
        <section className="grid gap-3">
          {pendingReviews.map((event) => (
            <Card className={`border-red-200 p-0 ${focusId === event.id ? "ring-2 ring-blue-500 ring-offset-2" : ""}`} id={`payment-${event.id}`} key={event.id}>
              <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.55fr)] lg:p-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="red">{reviewLabel(event.review_reason)}</Badge>
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500"><Clock3 size={13} />{formatDateTime(event.created_at)}</span>
                  </div>
                  <p className="mt-3 text-2xl font-bold text-ink">{formatCurrency(event.amount)}</p>
                  <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                    <p><span className="text-slate-500">Đơn:</span> {event.order_code ? <Link className="font-bold text-blue-700 hover:underline" href={`/admin/orders/${event.order_code}`}>{event.order_code}</Link> : <strong className="text-red-700">Chưa khớp đơn</strong>}</p>
                    <p className="min-w-0"><span className="text-slate-500">Giao dịch:</span> <strong className="break-all font-mono text-xs">{event.transaction_id ?? "Không có mã"}</strong></p>
                  </div>
                  {event.error_message ? <p className="mt-3 rounded-md bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">{event.error_message}</p> : null}
                </div>
                <div className="border-t border-red-100 pt-4 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
                  <AdminPaymentReviewAction eventId={event.id} />
                </div>
              </div>
            </Card>
          ))}
        </section>
      ) : null}

      <details className="group rounded-lg border border-slate-200 bg-white">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-4 sm:px-5">
          <ReceiptText className="text-slate-400" size={18} />
          <span className="min-w-0 flex-1"><strong className="block text-sm text-ink">Lịch sử webhook và giao dịch</strong><small className="mt-0.5 block text-xs text-slate-500">{paymentEvents.length} sự kiện gần nhất · chỉ mở khi cần tra kỹ thuật</small></span>
          <ChevronDown className="text-slate-400 transition group-open:rotate-180" size={17} />
        </summary>
        <div className="table-scroll border-t border-slate-200">
          <table className="w-full min-w-[1050px] border-collapse text-left text-sm">
            <thead><tr className="border-b border-slate-200 bg-slate-50 text-slate-500"><th className="px-4 py-3 font-semibold">Thời gian</th><th className="px-4 py-3 font-semibold">Nguồn</th><th className="px-4 py-3 font-semibold">Mã payOS</th><th className="px-4 py-3 font-semibold">Transaction ID</th><th className="px-4 py-3 font-semibold">Đơn</th><th className="px-4 py-3 font-semibold">Số tiền</th><th className="px-4 py-3 font-semibold">Kết quả</th><th className="px-4 py-3 font-semibold">Đối soát</th></tr></thead>
            <tbody>
              {paymentEvents.length ? paymentEvents.map((event) => (
                <tr className={`border-b border-slate-100 align-top last:border-0 ${focusId === event.id ? "bg-blue-50 ring-1 ring-inset ring-blue-300" : ""}`} id={`payment-${event.id}`} key={event.id}>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatDateTime(event.created_at)}</td>
                  <td className="px-4 py-3 font-semibold text-ink">{event.provider_code}</td>
                  <td className="px-4 py-3 font-mono text-xs text-ink">{event.payos_order_code ?? "-"}</td>
                  <td className="max-w-64 break-all px-4 py-3 font-mono text-xs text-slate-600">{event.transaction_id ?? "Không có"}</td>
                  <td className="px-4 py-3 font-semibold text-ink">{event.order_code ? <Link className="text-blue-700 hover:underline" href={`/admin/orders/${event.order_code}`}>{event.order_code}</Link> : "Chưa khớp"}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-semibold text-ink">{formatCurrency(event.amount)}</td>
                  <td className="px-4 py-3"><Badge tone={eventTone(event.status)}>{event.status}</Badge>{event.error_message ? <p className="mt-1 max-w-xs text-xs text-slate-500">{event.error_message}</p> : null}</td>
                  <td className="px-4 py-3"><p className={event.review_status === "PENDING" ? "font-bold text-red-700" : "text-slate-500"}>{event.review_status === "PENDING" ? reviewLabel(event.review_reason) : event.review_status === "RESOLVED" ? `Đã hoàn · ${event.refund_reference ?? "có ghi nhận"}` : "Không cần"}</p></td>
                </tr>
              )) : <tr><td className="px-4 py-8 text-center text-slate-500" colSpan={8}>Chưa có sự kiện thanh toán.</td></tr>}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
