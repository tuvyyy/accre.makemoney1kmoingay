import Link from "next/link";
import { getDashboardMetrics, type DashboardMetrics } from "@/lib/otp/dashboard-service";
import { AdminOtpTabs } from "@/components/admin/AdminOtpTabs";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";
import {
  KeyRound,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Activity,
  AlertTriangle,
  PlusCircle,
  ArrowRight,
} from "lucide-react";

export const dynamic = "force-dynamic";

export default async function AdminOtpDashboardPage() {
  await requireAdminPagePermission("dashboard.read");

  let metrics: DashboardMetrics;
  try {
    metrics = await getDashboardMetrics();
  } catch (error) {
    console.error("Failed to load OTP dashboard metrics:", error);
    metrics = {
      totalAccounts: 0,
      activeAccounts: 0,
      disabledAccounts: 0,
      deadAccounts: 0,
      otpRequestsToday: 0,
      failedRequestsToday: 0,
      recentRequests: [],
    };
  }

  const statCards = [
    {
      title: "Tổng tài khoản",
      value: metrics.totalAccounts.toLocaleString(),
      icon: KeyRound,
      color: "text-slate-900",
      iconBg: "bg-slate-100 text-slate-700",
    },
    {
      title: "Hoạt động",
      value: metrics.activeAccounts.toLocaleString(),
      icon: CheckCircle2,
      color: "text-emerald-700",
      iconBg: "bg-emerald-50 text-emerald-600",
    },
    {
      title: "Tạm dừng",
      value: metrics.disabledAccounts.toLocaleString(),
      icon: AlertCircle,
      color: "text-amber-700",
      iconBg: "bg-amber-50 text-amber-600",
    },
    {
      title: "Die / Lỗi",
      value: metrics.deadAccounts.toLocaleString(),
      icon: XCircle,
      color: "text-rose-700",
      iconBg: "bg-rose-50 text-rose-600",
    },
    {
      title: "OTP hôm nay",
      value: metrics.otpRequestsToday.toLocaleString(),
      icon: Activity,
      color: "text-blue-700",
      iconBg: "bg-blue-50 text-blue-600",
    },
    {
      title: "Lỗi hôm nay",
      value: metrics.failedRequestsToday.toLocaleString(),
      icon: AlertTriangle,
      color: "text-orange-700",
      iconBg: "bg-orange-50 text-orange-600",
    },
  ];

  return (
    <div>
      <AdminOtpTabs
        actions={
          <Link
            href="/admin/otp/accounts?action=add"
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition shadow-2xs"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            <span>Thêm tài khoản</span>
          </Link>
        }
      />

      <div className="space-y-4">
        {/* Metrics Grid */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {statCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-3.5 shadow-2xs"
              >
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-medium text-slate-500">{card.title}</div>
                  <div className={`mt-1 text-2xl font-bold tracking-tight tabular-nums ${card.color}`}>
                    {card.value}
                  </div>
                </div>
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${card.iconBg}`}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
            );
          })}
        </div>

        {/* Recent OTP Requests Table */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h2 className="text-sm font-bold text-slate-900">Yêu cầu gần đây</h2>
            <Link
              href="/admin/otp/logs"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:text-emerald-700"
            >
              <span>Tất cả nhật ký</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/70 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Email</th>
                  <th className="px-4 py-2.5">Trạng thái</th>
                  <th className="px-4 py-2.5">Chi tiết</th>
                  <th className="px-4 py-2.5 text-right">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {metrics.recentRequests.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-xs text-slate-400">
                      Chưa có lượt lấy mã nào
                    </td>
                  </tr>
                ) : (
                  metrics.recentRequests.map((req) => {
                    const isSuccess = req.outcome === "SUCCESS" || req.eventType === "PUBLIC_OTP_SUCCESS";
                    const isRateLimit = req.eventType === "PUBLIC_OTP_RATE_LIMITED";
                    return (
                      <tr key={req.id} className="hover:bg-slate-50/50">
                        <td className="px-4 py-2.5 font-mono font-medium text-slate-900">
                          {req.email}
                        </td>
                        <td className="px-4 py-2.5">
                          {isSuccess ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200/50 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />
                              Thành công
                            </span>
                          ) : isRateLimit ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200/50 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                              <AlertTriangle className="h-3 w-3" />
                              Giới hạn
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-rose-200/50 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                              <XCircle className="h-3 w-3" />
                              Thất bại
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                          {req.reason || "—"}
                        </td>
                        <td className="px-4 py-2.5 text-right text-[11px] tabular-nums text-slate-500">
                          {new Date(req.createdAt).toLocaleString("vi-VN")}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
