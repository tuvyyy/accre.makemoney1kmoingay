import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { getWarrantyProductComparison } from "@/lib/services/support-analytics";
import {
  formatHours,
  formatPercent,
  qualityLabels,
  qualityTones,
} from "@/lib/support-analytics/display";
import {
  analyticsQuery,
  resolveAnalyticsParams,
  type AnalyticsSearchParams,
} from "@/lib/support-analytics/params";
import { formatCurrency } from "@/lib/utils";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

export default async function ProductSourceComparisonPage({
  params,
  searchParams,
}: {
  params: Promise<{ shopProductId: string }>;
  searchParams: Promise<AnalyticsSearchParams>;
}) {
  await requireAdminPagePermission("support.read");
  const [{ shopProductId }, raw] = await Promise.all([params, searchParams]);
  const { filters } = resolveAnalyticsParams(raw, { shopProductId });
  if (!filters.shopProductId) notFound();
  const rows = await getWarrantyProductComparison(filters);
  if (!rows.length) notFound();
  const query = analyticsQuery(raw, { product: null });

  return (
    <div className="space-y-4">
      <header className="border-b border-slate-200 pb-4">
        <Link
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-900"
          href={`/admin/support/analytics?${query}`}
        >
          <ArrowLeft size={16} />
          Quay lại phân tích
        </Link>
        <h1 className="mt-3 text-3xl font-bold text-slate-950">
          So sánh nguồn sản phẩm
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          So sánh nguồn hiện tại và nguồn từng dùng bằng snapshot lịch sử.
        </p>
      </header>
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1160px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Nguồn</th>
                <th className="px-4 py-3">Đơn giao</th>
                <th className="px-4 py-3">Vốn danh nghĩa/đơn</th>
                <th className="px-4 py-3">Chi phí thực tế/đơn</th>
                <th className="px-4 py-3">BH %</th>
                <th className="px-4 py-3">Đổi %</th>
                <th className="px-4 py-3">Phản hồi kho</th>
                <th className="px-4 py-3">LN sau BH</th>
                <th className="px-4 py-3">Đánh giá</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  className="border-t border-slate-100"
                  key={row.providerCode}
                >
                  <td className="px-4 py-3">
                    <p className="flex items-center gap-2 font-bold text-slate-900">
                      {row.providerName}
                      {row.currentProvider ? (
                        <Badge tone="blue">Đang dùng</Badge>
                      ) : (
                        <Badge tone="gray">Trước đây</Badge>
                      )}
                    </p>
                    {row.archived ? (
                      <p className="mt-1 text-xs text-slate-400">Đã lưu trữ</p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">{row.deliveredOriginals}</td>
                  <td className="px-4 py-3">
                    {row.deliveredOriginals
                      ? formatCurrency(
                          row.originalCost / row.deliveredOriginals,
                        )
                      : "—"}
                  </td>
                  <td className="px-4 py-3 font-semibold">
                    {row.effectiveCostPerSale === null
                      ? "—"
                      : formatCurrency(row.effectiveCostPerSale)}
                  </td>
                  <td className="px-4 py-3 text-amber-700">
                    {formatPercent(row.warrantyRate)}
                  </td>
                  <td className="px-4 py-3">
                    {formatPercent(row.replacementRate)}
                  </td>
                  <td className="px-4 py-3">
                    {formatHours(row.medianProviderResponseHours)}
                  </td>
                  <td className="px-4 py-3 text-blue-700">
                    {formatCurrency(row.netAfterWarranty)}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={qualityTones[row.qualityLabel]}>
                      {qualityLabels[row.qualityLabel]}
                    </Badge>
                    {row.partialRecords ? (
                      <p className="mt-1 text-xs text-amber-700">
                        Dữ liệu một phần
                      </p>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <p className="text-xs leading-5 text-slate-500">
        Nguồn “Đang dùng” chỉ phản ánh mapping hiện tại. Tất cả chỉ số lịch sử
        vẫn attribution theo ORIGINAL fulfillment, không chuyển đơn cũ sang
        nguồn mới.
      </p>
    </div>
  );
}
