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
  UploadCloud,
  PlusCircle,
  ArrowRight,
  ShieldCheck,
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
      subtext: "Toàn bộ tài khoản trong hệ thống",
      icon: KeyRound,
      color: "text-slate-900",
      bg: "bg-white",
    },
    {
      title: "Đang hoạt động",
      value: metrics.activeAccounts.toLocaleString(),
      subtext: "Sẵn sàng sinh mã OTP",
      icon: CheckCircle2,
      color: "text-emerald-700",
      bg: "bg-white",
    },
    {
      title: "Tạm dừng (Disabled)",
      value: metrics.disabledAccounts.toLocaleString(),
      subtext: "Chặn yêu cầu mã",
      icon: AlertCircle,
      color: "text-amber-700",
      bg: "bg-white",
    },
    {
      title: "Đã chết (Dead)",
      value: metrics.deadAccounts.toLocaleString(),
      subtext: "Tài khoản hỏng / die",
      icon: XCircle,
      color: "text-rose-700",
      bg: "bg-white",
    },
    {
      title: "Yêu cầu OTP hôm nay",
      value: metrics.otpRequestsToday.toLocaleString(),
      subtext: "Tính từ 00:00 hôm nay",
      icon: Activity,
      color: "text-blue-700",
      bg: "bg-white",
    },
    {
      title: "Yêu cầu lỗi hôm nay",
      value: metrics.failedRequestsToday.toLocaleString(),
      subtext: "Rate limit & lookup thất bại",
      icon: AlertTriangle,
      color: "text-orange-700",
      bg: "bg-white",
    },
  ];

  return (
    <div>
      <AdminOtpTabs />

      <div className="space-y-6">
        {/* Actions bar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Tổng quan chỉ số OTP</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Thống kê trực quan số lượng tài khoản và lưu lượng yêu cầu mã xác thực 2FA.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/admin/otp/import"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 rounded-lg transition shadow-2xs"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Import CSV</span>
            </Link>
            <Link
              href="/admin/otp/accounts?action=add"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition shadow-2xs"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Thêm tài khoản</span>
            </Link>
          </div>
        </div>

        {/* Metrics Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {statCards.map((card, i) => {
            const Icon = card.icon;
            return (
              <div
                key={i}
                className={`${card.bg} p-4 rounded-xl border border-slate-200/80 shadow-2xs flex flex-col justify-between`}
              >
                <div className="flex items-center justify-between text-slate-400 mb-2">
                  <span className="text-[11px] font-medium text-slate-500">{card.title}</span>
                  <Icon className={`w-4 h-4 ${card.color}`} />
                </div>
                <div>
                  <div className={`text-2xl font-bold tracking-tight ${card.color}`}>
                    {card.value}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1 truncate">
                    {card.subtext}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Empty State Banner if 0 accounts */}
        {metrics.totalAccounts === 0 && (
          <div className="bg-white border border-dashed border-slate-300 rounded-xl p-8 text-center">
            <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-3 text-slate-400">
              <KeyRound className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-slate-900">Chưa có tài khoản nào</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Hệ thống hiện tại chưa có tài khoản nào trong cơ sở dữ liệu. Hãy nạp file CSV hoặc thêm tài khoản đầu tiên để khách hàng có thể lấy mã OTP.
            </p>
            <div className="flex items-center justify-center gap-3 mt-4">
              <Link
                href="/admin/otp/import"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition"
              >
                <UploadCloud className="w-4 h-4" />
                <span>Import CSV ngay</span>
              </Link>
              <Link
                href="/admin/otp/accounts?action=add"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Thêm tài khoản lẻ</span>
              </Link>
            </div>
          </div>
        )}

        {/* Recent OTP Requests Table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Yêu cầu cấp mã gần nhất</h3>
              <p className="text-[11px] text-slate-500">10 lượt tra cứu OTP mới nhất</p>
            </div>
            <Link
              href="/admin/otp/logs"
              className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 inline-flex items-center gap-1"
            >
              <span>Xem toàn bộ logs</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-200 text-[11px] uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 px-4">Tài khoản (Email)</th>
                  <th className="py-2.5 px-4">Trạng thái</th>
                  <th className="py-2.5 px-4">Chi tiết / Lý do</th>
                  <th className="py-2.5 px-4">IP Hash</th>
                  <th className="py-2.5 px-4">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {metrics.recentRequests.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400 text-xs">
                      Chưa có yêu cầu OTP nào được ghi nhận
                    </td>
                  </tr>
                ) : (
                  metrics.recentRequests.map((req) => {
                    const isSuccess = req.outcome === "SUCCESS" || req.eventType === "PUBLIC_OTP_SUCCESS";
                    const isRateLimit = req.eventType === "PUBLIC_OTP_RATE_LIMITED";
                    return (
                      <tr key={req.id} className="hover:bg-slate-50/50">
                        <td className="py-3 px-4 font-mono font-medium text-slate-900">
                          {req.email}
                        </td>
                        <td className="py-3 px-4">
                          {isSuccess ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/50">
                              <CheckCircle2 className="w-3 h-3" />
                              SUCCESS
                            </span>
                          ) : isRateLimit ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/50">
                              <AlertTriangle className="w-3 h-3" />
                              RATE_LIMITED
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200/50">
                              <XCircle className="w-3 h-3" />
                              FAILED
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                          {req.reason || "—"}
                        </td>
                        <td className="py-3 px-4 text-slate-400 font-mono text-[11px]">
                          {req.ipHash}
                        </td>
                        <td className="py-3 px-4 text-slate-500 text-[11px]">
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

        {/* Security & System Info Card */}
        <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 flex items-center justify-between text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Mã hóa bảo vệ: <strong>AES-256-GCM</strong> (Enforced Server-side)</span>
          </div>
          <span className="text-slate-400 font-mono text-[11px]">Schema: otp.*</span>
        </div>
      </div>
    </div>
  );
}
