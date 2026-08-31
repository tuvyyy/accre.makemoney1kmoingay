import { ArrowLeft, Boxes, Clock3, Database, ServerCog } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { WarrantyTrendChart } from "@/components/admin/support/WarrantyTrendChart";
import { Badge } from "@/components/ui/Badge";
import { getAdminProviders } from "@/lib/db/providers";
import { getWarrantyProviderAnalytics } from "@/lib/services/support-analytics";
import { issueLabels } from "@/lib/support-cases/display";
import {
  formatHours,
  formatPercent,
  qualityLabels,
  qualityTones,
  resolutionLabels,
} from "@/lib/support-analytics/display";
import {
  analyticsQuery,
  resolveAnalyticsParams,
  type AnalyticsSearchParams,
} from "@/lib/support-analytics/params";
import { formatCurrency } from "@/lib/utils";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

function Metric({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-soft">
      <p className="text-xs font-bold uppercase text-slate-400">{label}</p>
      <p className="mt-2 text-xl font-bold text-slate-950">{value}</p>
      {note ? <p className="mt-1 text-xs text-slate-500">{note}</p> : null}
    </div>
  );
}

export default async function ProviderWarrantyAnalyticsPage({
  params,
  searchParams,
}: {
  params: Promise<{ providerCode: string }>;
  searchParams: Promise<AnalyticsSearchParams>;
}) {
  await requireAdminPagePermission("support.read");
  const [{ providerCode }, raw, providers] = await Promise.all([
    params,
    searchParams,
    getAdminProviders(),
  ]);
  const decodedCode = decodeURIComponent(providerCode).slice(0, 80);
  const { filters } = resolveAnalyticsParams(raw, {
    providerCode: decodedCode,
  });
  const data = await getWarrantyProviderAnalytics(filters);
  if (!data.provider) notFound();
  const providerRuntime = providers.find((item) => item.code === decodedCode);
  const query = analyticsQuery(raw, { provider: null });
  const supportRange = {
    from: filters.from.slice(0, 10),
    to: new Date(new Date(filters.to).getTime() - 1).toISOString().slice(0, 10),
  };
  const supportCasesHref = (extra: Record<string, string>) => {
    const supportQuery = new URLSearchParams({
      view: "ALL",
      provider: decodedCode,
      ...supportRange,
      ...extra,
    });
    return `/admin/support?${supportQuery}`;
  };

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
        <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-3xl font-bold text-slate-950">
                {data.provider.providerName}
              </h1>
              {data.provider.archived ? (
                <Badge tone="gray">Đã lưu trữ</Badge>
              ) : null}
            </div>
            <p className="mt-1 text-sm text-slate-500">
              Chất lượng dựa trên nguồn snapshot thực tế từng giao.
            </p>
          </div>
          <Badge tone={qualityTones[data.provider.qualityLabel]}>
            {qualityLabels[data.provider.qualityLabel]}
          </Badge>
        </div>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          label="Đơn đã giao"
          value={String(data.provider.deliveredOriginals)}
        />
        <Metric
          label="Tỷ lệ bảo hành"
          note={`${data.provider.warrantyAffectedOriginals} fulfillment bị ảnh hưởng`}
          value={formatPercent(data.provider.warrantyRate)}
        />
        <Metric
          label="Tỷ lệ đổi hàng"
          note={`${data.provider.replacementRecords} lần đổi thực tế`}
          value={formatPercent(data.provider.replacementRate)}
        />
        <Metric
          label="Chi phí bảo hành"
          note={`Chi phí thực tế/đơn ${data.provider.effectiveCostPerSale === null ? "—" : formatCurrency(data.provider.effectiveCostPerSale)}`}
          value={formatCurrency(data.provider.replacementCost)}
        />
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
        <article className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="font-bold text-slate-950">
              Đơn giao và case bảo hành
            </h2>
          </div>
          <WarrantyTrendChart rows={data.trend} />
        </article>
        <article className="rounded-lg border border-slate-200 bg-white p-5 shadow-soft">
          <h2 className="font-bold text-slate-950">Đánh giá nhanh</h2>
          <div className="mt-4 space-y-3">
            {data.provider.qualityReasons.map((reason) => (
              <p
                className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-700"
                key={reason}
              >
                {reason}
              </p>
            ))}
          </div>
          <dl className="mt-5 space-y-3 border-t border-slate-100 pt-4 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-500">Lợi nhuận gộp</dt>
              <dd className="font-bold">
                {formatCurrency(data.provider.grossProfit)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">LN sau bảo hành</dt>
              <dd className="font-bold text-blue-700">
                {formatCurrency(data.provider.netAfterWarranty)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">TG xử lý trung vị</dt>
              <dd className="font-bold">
                {formatHours(data.provider.medianResolutionHours)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Phản hồi từ kho</dt>
              <dd className="font-bold">
                {formatHours(data.provider.medianProviderResponseHours)}
              </dd>
            </div>
          </dl>
        </article>
      </section>

      <section className="grid gap-3 md:grid-cols-3">
        <article className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-bold uppercase text-slate-400">
            Chất lượng hàng
          </p>
          <p className="mt-2 font-bold text-slate-950">
            {formatPercent(data.provider.warrantyRate)} bảo hành
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {data.provider.warrantyAffectedOriginals} ORIGINAL fulfillment bị
            ảnh hưởng.
          </p>
        </article>
        <article className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-bold uppercase text-slate-400">
            Độ tin cậy giao hàng
          </p>
          <p className="mt-2 font-bold text-slate-950">
            {data.provider.failedSafeJobs + data.provider.unknownJobs} job cần
            kiểm tra
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {data.provider.failedSafeJobs} lỗi an toàn ·{" "}
            {data.provider.unknownJobs} chưa rõ kết quả.
          </p>
        </article>
        <article className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-bold uppercase text-slate-400">
            Chi phí hậu mãi
          </p>
          <p className="mt-2 font-bold text-slate-950">
            {formatCurrency(data.provider.replacementCost)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {data.provider.replacementRecords} replacement · LN sau BH{" "}
            {formatCurrency(data.provider.netAfterWarranty)}.
          </p>
        </article>
      </section>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 font-bold text-slate-950">
              <Boxes size={18} />
              Sản phẩm nguồn
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Tên và external ID lấy từ snapshot lịch sử.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Sản phẩm nguồn</th>
                <th className="px-4 py-3">Đơn</th>
                <th className="px-4 py-3">BH</th>
                <th className="px-4 py-3">Tỷ lệ</th>
                <th className="px-4 py-3">Đổi hàng</th>
                <th className="px-4 py-3">Chi phí BH</th>
                <th className="px-4 py-3">Chi phí thực tế/đơn</th>
              </tr>
            </thead>
            <tbody>
              {data.products.map((row) => (
                <tr
                  className="border-t border-slate-100"
                  key={`${row.shopProductId}-${row.externalProductId}-${row.providerProductName}`}
                >
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">
                      {row.providerProductName}
                    </p>
                    <p className="mt-1 font-mono text-xs text-slate-400">
                      {row.externalProductId ?? "Không có external ID"}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Shop: {row.shopProductName}
                    </p>
                  </td>
                  <td className="px-4 py-3">{row.deliveredOriginals}</td>
                  <td className="px-4 py-3">{row.warrantyAffectedOriginals}</td>
                  <td className="px-4 py-3 text-amber-700">
                    {formatPercent(row.warrantyRate)}
                  </td>
                  <td className="px-4 py-3">
                    {row.replacementAffectedOriginals} (
                    {formatPercent(row.replacementRate)})
                  </td>
                  <td className="px-4 py-3">
                    {formatCurrency(row.replacementCost)}
                  </td>
                  <td className="px-4 py-3">
                    {row.effectiveCostPerSale === null
                      ? "—"
                      : formatCurrency(row.effectiveCostPerSale)}
                    {row.partialRecords ? (
                      <p className="text-xs text-amber-700">Dữ liệu một phần</p>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!data.products.length ? (
          <p className="py-12 text-center text-sm text-slate-500">
            Chưa có sản phẩm trong kỳ.
          </p>
        ) : null}
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <article className="rounded-lg border border-slate-200 bg-white p-5 shadow-soft">
          <h2 className="font-bold text-slate-950">Loại lỗi</h2>
          <div className="mt-4 space-y-3">
            {data.breakdowns.issues.map((item) => (
              <Link
                className="flex justify-between text-sm"
                href={supportCasesHref({ issue_type: item.issueType })}
                key={item.issueType}
              >
                <span className="text-slate-600">
                  {issueLabels[item.issueType as keyof typeof issueLabels] ??
                    item.issueType}
                </span>
                <b>{item.count}</b>
              </Link>
            ))}
            {!data.breakdowns.issues.length ? (
              <p className="text-sm text-slate-500">Chưa có dữ liệu.</p>
            ) : null}
          </div>
        </article>
        <article className="rounded-lg border border-slate-200 bg-white p-5 shadow-soft">
          <h2 className="font-bold text-slate-950">Kết quả xử lý</h2>
          <div className="mt-4 space-y-3">
            {data.breakdowns.resolutions.map((item) => (
              <Link
                className="flex justify-between text-sm"
                href={supportCasesHref({ resolution: item.resolutionType })}
                key={item.resolutionType}
              >
                <span className="text-slate-600">
                  {resolutionLabels[item.resolutionType] ?? item.resolutionType}
                </span>
                <b>{item.count}</b>
              </Link>
            ))}
            {!data.breakdowns.resolutions.length ? (
              <p className="text-sm text-slate-500">Chưa có dữ liệu.</p>
            ) : null}
          </div>
        </article>
        <article className="rounded-lg border border-slate-200 bg-white p-5 shadow-soft">
          <h2 className="font-bold text-slate-950">Vận hành hiện tại</h2>
          <div className="mt-4 space-y-3 text-sm">
            <p className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-500">
                <ServerCog size={15} />
                API
              </span>
              <b>
                {providerRuntime?.last_sync_status === "FAILED"
                  ? "Đang lỗi"
                  : providerRuntime?.last_sync_status === "RUNNING"
                    ? "Đang đồng bộ"
                    : "Ổn định"}
              </b>
            </p>
            <p className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-500">
                <Clock3 size={15} />
                Case chờ kho
              </span>
              <b>{data.waitingCases.length}</b>
            </p>
            <p className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-500">
                <Database size={15} />
                Legacy một phần
              </span>
              <b>{data.dataQuality.partialLegacyRecords}</b>
            </p>
          </div>
          <p className="mt-4 text-xs leading-5 text-slate-500">
            API health là trạng thái vận hành hiện tại, không được dùng để đánh
            giá chất lượng hàng.
          </p>
          <Link
            className="mt-4 inline-flex rounded-md border border-slate-200 px-3 py-2 text-sm font-semibold"
            href="/admin/providers"
          >
            Xem nguồn
          </Link>
        </article>
      </section>
    </div>
  );
}
