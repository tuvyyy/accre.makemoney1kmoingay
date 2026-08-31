import Link from "next/link";
import { FulfillmentJobActions } from "@/components/admin/FulfillmentJobActions";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { getAdminFulfillmentJobs } from "@/lib/db/orders";
import { formatDateTime, getFulfillmentJobStatusLabel } from "@/lib/utils";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

function tone(status: string) {
  if (status === "SUCCESS") return "green";
  if (status === "FAILED" || status === "CANCELLED") return "red";
  if (status === "PROCESSING") return "amber";
  return "blue";
}

export default async function AdminFulfillmentJobsPage() {
  await requireAdminPagePermission("fulfillment.read");
  const jobs = await getAdminFulfillmentJobs();

  return (
    <>
      <Card className="p-0">
        <div className="table-scroll">
          <table className="w-full min-w-[1120px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <th className="px-4 py-3 font-semibold">Thời gian</th>
                <th className="px-4 py-3 font-semibold">Mã đơn</th>
                <th className="px-4 py-3 font-semibold">Kho xử lý</th>
                <th className="px-4 py-3 font-semibold">Trạng thái</th>
                <th className="px-4 py-3 font-semibold">Số lần thử</th>
                <th className="px-4 py-3 font-semibold">Bắt đầu lúc</th>
                <th className="px-4 py-3 font-semibold">Lỗi gần nhất</th>
                <th className="px-4 py-3 font-semibold">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr className="border-b border-slate-100 align-top last:border-0" key={job.id}>
                  <td className="px-4 py-3 text-slate-600">{formatDateTime(job.created_at)}</td>
                  <td className="px-4 py-3 font-semibold text-ink">
                    <Link className="hover:text-blue-700" href={`/admin/orders/${job.order_code}`}>
                      {job.order_code}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{job.provider_code ?? "-"}</td>
                  <td className="px-4 py-3"><Badge tone={tone(job.status)}>{getFulfillmentJobStatusLabel(job.status)}</Badge></td>
                  <td className="px-4 py-3 text-slate-700">{job.attempts}/{job.max_attempts}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {job.locked_at ? formatDateTime(job.locked_at) : "-"}
                  </td>
                  <td className="max-w-xs px-4 py-3 text-slate-600">{job.last_error ?? "-"}</td>
                  <td className="px-4 py-3">
                    <FulfillmentJobActions jobId={job.id} status={job.status} />
                  </td>
                </tr>
              ))}
              {jobs.length === 0 ? (
                <tr>
                  <td className="px-4 py-8 text-center text-slate-500" colSpan={8}>
                    Chưa có yêu cầu giao hàng tự động.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
