import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { getAdminPaymentEvents } from "@/lib/db/orders";
import { formatCurrency, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

function eventTone(status: string) {
  if (status === "MATCHED") {
    return "green";
  }

  if (status === "AMOUNT_MISMATCH" || status === "ERROR" || status === "VERIFY_FAILED") {
    return "red";
  }

  if (status === "UNMATCHED" || status === "IGNORED") {
    return "amber";
  }

  return "gray";
}

export default async function AdminPaymentsPage() {
  const paymentEvents = await getAdminPaymentEvents();

  return (
    <>
      <Card className="p-0">
        <div className="table-scroll">
          <table className="w-full min-w-[1080px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <th className="px-4 py-3 font-semibold">Thời gian</th>
                <th className="px-4 py-3 font-semibold">Nguồn thanh toán</th>
                <th className="px-4 py-3 font-semibold">payOS orderCode</th>
                <th className="px-4 py-3 font-semibold">Transaction ID</th>
                <th className="px-4 py-3 font-semibold">Mã đơn</th>
                <th className="px-4 py-3 font-semibold">Amount</th>
                <th className="px-4 py-3 font-semibold">Description</th>
                <th className="px-4 py-3 font-semibold">Trạng thái</th>
                <th className="px-4 py-3 font-semibold">Error message</th>
              </tr>
            </thead>
            <tbody>
              {paymentEvents.length > 0 ? (
                paymentEvents.map((event) => (
                  <tr
                    className="border-b border-slate-100 align-top last:border-0"
                    key={event.id}
                  >
                    <td className="px-4 py-3 text-slate-600">
                      {formatDateTime(event.created_at)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-ink">
                      {event.provider_code}
                    </td>
                    <td className="px-4 py-3 font-semibold text-ink">
                      {event.payos_order_code ?? "-"}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {event.transaction_id ?? "Không có"}
                    </td>
                    <td className="px-4 py-3 font-semibold text-ink">
                      {event.order_code ?? "Chưa khớp"}
                    </td>
                    <td className="px-4 py-3 font-semibold text-ink">
                      {formatCurrency(event.amount)}
                    </td>
                    <td className="max-w-sm px-4 py-3 text-slate-600">
                      <span className="line-clamp-2">
                        {event.description ?? "Không có"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={eventTone(event.status)}>
                        {event.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {event.error_message ?? "-"}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td className="px-4 py-8 text-center text-slate-500" colSpan={9}>
                    Chưa có payment event.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
