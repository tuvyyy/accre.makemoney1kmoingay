import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Clock3,
  PackageCheck,
  RefreshCcw,
  ShieldAlert,
} from "lucide-react";
import Link from "next/link";
import { SupportModuleHeader } from "@/components/admin/support/SupportModuleHeader";
import { WarrantyAnalyticsFiltersForm } from "@/components/admin/support/WarrantyAnalyticsFilters";
import { WarrantyTrendChart } from "@/components/admin/support/WarrantyTrendChart";
import { Badge } from "@/components/ui/Badge";
import { getWarrantyAnalyticsDashboard } from "@/lib/services/support-analytics";
import { WAITING_PROVIDER_ALERT_HOURS } from "@/lib/services/provider-quality";
import { issueLabels } from "@/lib/support-cases/display";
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
import type { WarrantyAnalyticsFilters } from "@/types";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

function Kpi({
  icon: Icon,
  label,
  value,
  meta,
  tone,
}: {
  icon: typeof PackageCheck;
  label: string;
  value: string;
  meta: string;
  tone: "emerald" | "amber" | "blue" | "violet";
}) {
  const classes = {
    emerald: "bg-emerald-50 text-emerald-700",
    amber: "bg-amber-50 text-amber-700",
    blue: "bg-blue-50 text-blue-700",
    violet: "bg-violet-50 text-violet-700",
  };
  return (
    <article className="rounded-lg border border-slate-200 bg-white p-4 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-bold text-slate-950">{value}</p>
          <p className="mt-1 text-xs text-slate-500">{meta}</p>
        </div>
        <span
          className={`grid h-10 w-10 place-items-center rounded-md ${classes[tone]}`}
        >
          <Icon size={19} />
        </span>
      </div>
    </article>
  );
}

function supportCasesHref(
  filters: WarrantyAnalyticsFilters,
  extra: Record<string, string> = {},
) {
  const query = new URLSearchParams({
    view: "ALL",
    from: filters.from.slice(0, 10),
    to: new Date(new Date(filters.to).getTime() - 1).toISOString().slice(0, 10),
  });
  if (filters.providerCode) query.set("provider", filters.providerCode);
  Object.entries(extra).forEach(([key, value]) => query.set(key, value));
  return `/admin/support?${query}`;
}

export default async function WarrantyAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<AnalyticsSearchParams>;
}) {
  await requireAdminPagePermission("support.read");
  const params = await searchParams;
  const { period, filters } = resolveAnalyticsParams(params);
  const data = await getWarrantyAnalyticsDashboard(filters);
  const attention = data.providers.filter(
    (row) => row.qualityLabel === "WATCH" || row.qualityLabel === "HIGH_RISK",
  );
  const query = analyticsQuery(params);

  return (
    <div className="space-y-4">
      <SupportModuleHeader active="analytics" />
      <WarrantyAnalyticsFiltersForm
        filters={filters}
        period={period}
        products={data.options.products}
        providers={data.options.providers}
      />

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          icon={PackageCheck}
          label="Đơn đã giao"
          meta="ORIGINAL fulfillment trong kỳ"
          tone="emerald"
          value={data.overview.deliveredOriginals.toLocaleString("vi-VN")}
        />
        <Kpi
          icon={ShieldAlert}
          label="Yêu cầu bảo hành"
          meta={`${formatPercent(data.overview.warrantyRate)} trên đơn đã giao`}
          tone="amber"
          value={data.overview.warrantyAffectedOriginals.toLocaleString(
            "vi-VN",
          )}
        />
        <Kpi
          icon={RefreshCcw}
          label="Đã đổi hàng"
          meta={`${formatPercent(data.overview.replacementRate)} · ${data.overview.replacementRecords} lần đổi`}
          tone="blue"
          value={data.overview.replacementAffectedOriginals.toLocaleString(
            "vi-VN",
          )}
        />
        <Kpi
          icon={Banknote}
          label="Chi phí bảo hành"
          meta={`LN sau BH ${formatCurrency(data.overview.netAfterWarranty)}`}
          tone="violet"
          value={formatCurrency(data.overview.replacementCost)}
        />
      </section>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="font-bold text-slate-950">Đơn giao và bảo hành</h2>
            <p className="mt-1 text-xs text-slate-500">
              Đơn theo ngày giao ORIGINAL; case theo ngày khách tạo yêu cầu.
            </p>
          </div>
          <span className="text-xs text-slate-500">
            TG xử lý trung vị:{" "}
            {formatHours(data.overview.medianResolutionHours)}
          </span>
        </div>
        <WarrantyTrendChart rows={data.trend} />
      </section>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="font-bold text-slate-950">
              Chất lượng theo nguồn đã giao
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Attribution dùng snapshot fulfillment, kể cả nguồn đã lưu trữ.
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-500">
            {data.providers.length} nguồn
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1220px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Nguồn</th>
                <th className="px-4 py-3">Đơn giao</th>
                <th className="px-4 py-3">BH</th>
                <th className="px-4 py-3">Tỷ lệ BH</th>
                <th className="px-4 py-3">Đổi hàng</th>
                <th className="px-4 py-3">Chi phí BH</th>
                <th className="px-4 py-3">Chi phí thực tế/đơn</th>
                <th className="px-4 py-3">LN sau BH</th>
                <th className="px-4 py-3">TG xử lý</th>
                <th className="px-4 py-3">Đánh giá</th>
              </tr>
            </thead>
            <tbody>
              {data.providers.map((row) => (
                <tr
                  className="border-t border-slate-100 hover:bg-slate-50"
                  key={row.providerCode}
                >
                  <td className="px-4 py-3">
                    <Link
                      className="font-bold text-slate-900 hover:text-blue-700"
                      href={`/admin/support/analytics/providers/${encodeURIComponent(row.providerCode)}?${query}`}
                    >
                      {row.providerName}
                    </Link>
                    {row.archived ? (
                      <p className="mt-1 text-xs text-slate-400">
                        Đã ngừng sử dụng
                      </p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 font-semibold">
                    {row.deliveredOriginals}
                  </td>
                  <td className="px-4 py-3">{row.warrantyAffectedOriginals}</td>
                  <td className="px-4 py-3 font-semibold text-amber-700">
                    <Link
                      href={supportCasesHref(filters, {
                        provider: row.providerCode,
                        request_kind: "WARRANTY",
                      })}
                    >
                      {formatPercent(row.warrantyRate)}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    {row.replacementAffectedOriginals}{" "}
                    <span className="text-xs text-slate-400">
                      ({formatPercent(row.replacementRate)})
                    </span>
                  </td>
                  <td className="px-4 py-3 text-amber-700">
                    {formatCurrency(row.replacementCost)}
                  </td>
                  <td className="px-4 py-3">
                    {row.effectiveCostPerSale === null
                      ? "—"
                      : formatCurrency(row.effectiveCostPerSale)}
                  </td>
                  <td className="px-4 py-3 font-semibold text-blue-700">
                    {formatCurrency(row.netAfterWarranty)}
                  </td>
                  <td className="px-4 py-3">
                    {formatHours(row.medianResolutionHours)}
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
        {!data.providers.length ? (
          <p className="px-5 py-14 text-center text-sm text-slate-500">
            Chưa có dữ liệu nguồn trong khoảng thời gian này.
          </p>
        ) : null}
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <article className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="flex items-center gap-2 font-bold text-slate-950">
              <AlertTriangle className="text-amber-600" size={18} />
              Nguồn cần chú ý
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {attention.slice(0, 8).map((row) => (
              <Link
                className="flex items-start justify-between gap-4 px-5 py-4 hover:bg-slate-50"
                href={`/admin/support/analytics/providers/${encodeURIComponent(row.providerCode)}?${query}`}
                key={row.providerCode}
              >
                <div>
                  <p className="font-bold text-slate-900">{row.providerName}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {row.qualityReasons[0]}
                  </p>
                </div>
                <Badge tone={qualityTones[row.qualityLabel]}>
                  {qualityLabels[row.qualityLabel]}
                </Badge>
              </Link>
            ))}
            {!attention.length ? (
              <p className="px-5 py-10 text-center text-sm text-slate-500">
                Chưa có nguồn vượt ngưỡng theo dõi.
              </p>
            ) : null}
          </div>
        </article>
        <article className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="flex items-center gap-2 font-bold text-slate-950">
              <Clock3 className="text-amber-600" size={18} />
              Case đang chờ kho
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {data.waitingCases.map((item) => (
              <Link
                className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50"
                href={`/admin/support/${encodeURIComponent(item.caseCode)}`}
                key={item.caseCode}
              >
                <div>
                  <p className="font-mono text-xs font-bold text-slate-900">
                    {item.caseCode}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {item.providerName} ·{" "}
                    {issueLabels[item.issueType as keyof typeof issueLabels] ??
                      item.issueType}
                  </p>
                </div>
                <Badge
                  tone={
                    item.waitingHours >= WAITING_PROVIDER_ALERT_HOURS
                      ? "amber"
                      : "gray"
                  }
                >
                  {item.waitingHours >= WAITING_PROVIDER_ALERT_HOURS
                    ? "Chờ lâu"
                    : formatHours(item.waitingHours)}
                </Badge>
              </Link>
            ))}
            {!data.waitingCases.length ? (
              <p className="px-5 py-10 text-center text-sm text-slate-500">
                Không có case đang chờ kho.
              </p>
            ) : null}
          </div>
        </article>
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
        <article className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="font-bold text-slate-950">Sản phẩm cần chú ý</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Sản phẩm</th>
                  <th className="px-4 py-3">Đơn</th>
                  <th className="px-4 py-3">BH</th>
                  <th className="px-4 py-3">BH %</th>
                  <th className="px-4 py-3">Đổi %</th>
                  <th className="px-4 py-3">Nguồn lỗi nhiều</th>
                </tr>
              </thead>
              <tbody>
                {data.products.slice(0, 12).map((row) => (
                  <tr
                    className="border-t border-slate-100"
                    key={row.shopProductId ?? row.shopProductName}
                  >
                    <td className="px-4 py-3">
                      <Link
                        className="font-semibold text-slate-900 hover:text-blue-700"
                        href={
                          row.shopProductId
                            ? `/admin/support/analytics/products/${row.shopProductId}?${query}`
                            : "#"
                        }
                      >
                        {row.shopProductName}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{row.deliveredOriginals}</td>
                    <td className="px-4 py-3">
                      {row.warrantyAffectedOriginals}
                    </td>
                    <td className="px-4 py-3 text-amber-700">
                      {formatPercent(row.warrantyRate)}
                    </td>
                    <td className="px-4 py-3">
                      {formatPercent(row.replacementRate)}
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {row.highestIssueProviderName ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.products.length ? (
            <p className="py-10 text-center text-sm text-slate-500">
              Chưa có dữ liệu sản phẩm.
            </p>
          ) : null}
        </article>
        <article className="rounded-lg border border-slate-200 bg-white p-5 shadow-soft">
          <h2 className="font-bold text-slate-950">Chất lượng dữ liệu</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-500">Fulfillment đã phân tích</dt>
              <dd className="font-bold">
                {data.dataQuality.fulfillmentRecords}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Snapshot đầy đủ</dt>
              <dd className="font-bold text-emerald-700">
                {data.dataQuality.completeRecords}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Legacy một phần</dt>
              <dd className="font-bold text-amber-700">
                {data.dataQuality.partialLegacyRecords}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Replacement thiếu vốn</dt>
              <dd className="font-bold text-red-700">
                {data.dataQuality.replacementRecordsMissingCost}
              </dd>
            </div>
          </dl>
          <p className="mt-4 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">
            Chi phí không rõ không được thay bằng 0. Analytics chỉ dùng snapshot
            cục bộ, không gọi API kho.
          </p>
          <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">
            <CheckCircle2 className="text-emerald-600" size={15} />
            Support rate: {formatPercent(data.overview.supportRate)} · Provider
            response: {formatHours(data.overview.medianProviderResponseHours)}
          </div>
        </article>
      </section>
    </div>
  );
}
