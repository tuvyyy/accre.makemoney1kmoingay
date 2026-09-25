"use client";

import { useState, useEffect, useCallback, Suspense } from "react";
import {
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { AdminOtpTabs } from "@/components/admin/AdminOtpTabs";

type AuditLogItem = {
  id: string;
  email: string | null;
  event_type: string;
  outcome: string;
  reason: string | null;
  created_at: string;
  ip_hash: string | null;
  user_agent_hash: string | null;
};

export default function AdminOtpLogsPageWrapper() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Đang tải lịch sử OTP...</div>}>
      <AdminOtpLogsPage />
    </Suspense>
  );
}

function AdminOtpLogsPage() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [search, setSearch] = useState("");
  const [resultFilter, setResultFilter] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [loading, setLoading] = useState(true);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        result: resultFilter,
        search,
      });
      if (fromDate) q.set("fromDate", fromDate);
      if (toDate) q.set("toDate", toDate);

      const res = await fetch(`/api/admin/otp/logs?${q.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setLogs(data.items || []);
        setTotal(data.total || 0);
      }
    } catch (err) {
      console.error("Failed to load logs:", err);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, search, resultFilter, fromDate, toDate]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const outcomeBadge = (log: AuditLogItem) => {
    if (log.event_type === "PUBLIC_OTP_SUCCESS") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/50">
          <CheckCircle2 className="w-3 h-3" />
          SUCCESS
        </span>
      );
    }
    if (log.event_type === "PUBLIC_OTP_RATE_LIMITED") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/50">
          <Clock className="w-3 h-3" />
          RATE_LIMITED
        </span>
      );
    }

    const reason = log.reason || "";
    if (reason === "ACCOUNT_NOT_FOUND" || reason === "LOOKUP_FAILED") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200/50">
          <XCircle className="w-3 h-3" />
          NOT_FOUND
        </span>
      );
    }

    if (reason === "ACCOUNT_DISABLED" || reason === "ACCOUNT_DEAD") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200/50">
          <AlertTriangle className="w-3 h-3" />
          {reason}
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
        {log.outcome || "FAILED"}
      </span>
    );
  };

  const totalPages = Math.ceil(total / pageSize) || 1;

  return (
    <div>
      <AdminOtpTabs />

      <div className="space-y-4">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Nhật Ký Cấp Phát Mã OTP</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Theo dõi lịch sử toàn bộ các lượt tra cứu mã xác thực 2FA từ trang web khách hàng
            </p>
          </div>
          <button
            onClick={() => fetchLogs()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition shadow-2xs cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Làm mới</span>
          </button>
        </div>

        {/* Filters */}
        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
            <div className="relative sm:col-span-2">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Tìm kiếm theo email..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900 focus:bg-white"
              />
            </div>

            <div>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900 focus:bg-white text-slate-600"
                placeholder="Từ ngày"
              />
            </div>

            <div>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900 focus:bg-white text-slate-600"
                placeholder="Đến ngày"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 text-xs">
            <span className="text-[11px] font-semibold text-slate-400 mr-1">Bộ lọc kết quả:</span>
            {[
              { id: "ALL", label: "Tất cả" },
              { id: "SUCCESS", label: "Thành công (SUCCESS)" },
              { id: "RATE_LIMITED", label: "Rate Limited" },
              { id: "NOT_FOUND", label: "Không tìm thấy (404)" },
              { id: "ACCOUNT_DISABLED", label: "Tài khoản bị khóa" },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => {
                  setResultFilter(f.id);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                  resultFilter === f.id
                    ? "bg-slate-900 text-white font-semibold"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Logs Table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-200 text-[11px] uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 px-4">Tài khoản (Email)</th>
                  <th className="py-2.5 px-4">Kết quả</th>
                  <th className="py-2.5 px-4">Lý do chi tiết</th>
                  <th className="py-2.5 px-4">IP Hash</th>
                  <th className="py-2.5 px-4">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-400">
                      <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-slate-400" />
                      <span>Đang tải nhật ký...</span>
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-400">
                      Không có nhật ký yêu cầu nào trong khoảng thời gian đã chọn
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/50">
                      <td className="py-3 px-4 font-mono font-medium text-slate-900">
                        {log.email || <span className="text-slate-400">—</span>}
                      </td>
                      <td className="py-3 px-4">
                        {outcomeBadge(log)}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                        {log.reason || "—"}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-400">
                        {log.ip_hash ? `${log.ip_hash.substring(0, 8)}...` : "—"}
                      </td>
                      <td className="py-3 px-4 text-slate-500 text-[11px]">
                        {new Date(log.created_at).toLocaleString("vi-VN")}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="p-3 border-t border-slate-200 bg-slate-50/50 flex items-center justify-between text-xs text-slate-500">
            <div>
              Tổng số <span className="font-semibold text-slate-900">{total.toLocaleString()}</span> lượt ghi nhận (Trang {page}/{totalPages})
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
