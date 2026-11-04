"use client";

import { useState, useEffect, useCallback, useRef, Suspense } from "react";
import { portalDate } from "@/lib/otp/portal-policy";
import type { OtpLogSummary } from "@/lib/otp/request-log-service";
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
  source: "PORTAL" | "LEGACY";
  customer_id: string | null;
  customer_name: string | null;
  customer_contact: string | null;
  browser: string | null;
  os: string | null;
  device_type: string | null;
  web_login_at: string | null;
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
  const pageSize = 50;
  const [summary, setSummary] = useState<OtpLogSummary>({ requests: 0, successes: 0, successfulCustomers: 0, successfulAccounts: 0 });
  const [error, setError] = useState("");
  const requestVersion = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const [search, setSearch] = useState("");
  const [resultFilter, setResultFilter] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [loading, setLoading] = useState(true);

  const fetchLogs = useCallback(async () => {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const version = ++requestVersion.current;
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

      const res = await fetch(`/api/admin/otp/logs?${q.toString()}`, { cache: "no-store", signal: abort.signal });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Chưa tải được nhật ký OTP.");
      if (version === requestVersion.current) {
        setLogs(data.items || []);
        setTotal(data.total || 0);
        setSummary(data.summary);
        setError("");
      }
    } catch (err) {
      if (!abort.signal.aborted && version === requestVersion.current) setError(err instanceof Error ? err.message : "Chưa tải được nhật ký OTP.");
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [page, pageSize, search, resultFilter, fromDate, toDate]);

  useEffect(() => {
    let disposed = false;
    queueMicrotask(() => { if (!disposed) void fetchLogs(); });
    const refresh = () => { if (document.visibilityState === "visible") void fetchLogs(); };
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => { disposed = true; window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); controller.current?.abort(); };
  }, [fetchLogs]);

  const outcomeBadge = (log: AuditLogItem) => {
    if (log.event_type === "PUBLIC_OTP_SUCCESS") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/60">
          <CheckCircle2 className="w-3 h-3" />
          Thành công
        </span>
      );
    }
    if (log.event_type === "PUBLIC_OTP_RATE_LIMITED") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/60">
          <Clock className="w-3 h-3" />
          Giới hạn
        </span>
      );
    }

    const reason = log.reason || "";
    if (reason === "ACCOUNT_NOT_FOUND" || reason === "LOOKUP_FAILED") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200/60">
          <XCircle className="w-3 h-3" />
          Không tìm thấy
        </span>
      );
    }

    if (reason === "ACCOUNT_DISABLED" || reason === "ACCOUNT_DEAD") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200/60">
          <AlertTriangle className="w-3 h-3" />
          Bị khóa
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
        {log.outcome || "Từ chối"}
      </span>
    );
  };

  const totalPages = Math.ceil(total / pageSize) || 1;

  return (
    <div>
      <AdminOtpTabs
        actions={
          <button
            onClick={() => fetchLogs()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition shadow-2xs cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Làm mới</span>
          </button>
        }
      />

      <div className="space-y-3">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

        {/* Compact Toolbar: KPI Summary + Search & Filters */}
        <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Inline Summary Pills */}
            <section aria-label="Tổng hợp lấy OTP" className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/80 text-slate-600">
                <span>Yêu cầu:</span>
                <strong className="font-bold text-slate-900">{Number(summary.requests).toLocaleString("vi-VN")}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50/70 border border-emerald-200/60 text-emerald-700">
                <span>Thành công:</span>
                <strong className="font-bold text-emerald-800">{Number(summary.successes).toLocaleString("vi-VN")}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50/70 border border-indigo-200/60 text-indigo-700">
                <span>Khách:</span>
                <strong className="font-bold text-indigo-800">{Number(summary.successfulCustomers).toLocaleString("vi-VN")}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50/70 border border-amber-200/60 text-amber-700">
                <span>Acc:</span>
                <strong className="font-bold text-amber-800">{Number(summary.successfulAccounts).toLocaleString("vi-VN")}</strong>
              </span>
            </section>

            {/* Status Filter Pills */}
            <div className="flex flex-wrap items-center gap-1 text-xs">
              {[
                { id: "ALL", label: "Tất cả" },
                { id: "SUCCESS", label: "Thành công" },
                { id: "RATE_LIMITED", label: "Giới hạn" },
                { id: "NOT_FOUND", label: "404" },
                { id: "ACCOUNT_DISABLED", label: "Bị khóa" },
                { id: "DENIED", label: "Từ chối" },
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

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
            <div className="relative sm:col-span-2">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                aria-label="Tìm khách hoặc email acc OTP"
                placeholder="Tìm khách, SĐT hoặc email acc OTP…"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900 focus:bg-white"
              />
            </div>

            <div>
              <input
                type="date"
                aria-label="Từ ngày"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900 focus:bg-white text-slate-600"
              />
            </div>

            <div>
              <input
                type="date"
                aria-label="Đến ngày"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900 focus:bg-white text-slate-600"
              />
            </div>
          </div>
        </div>

        {/* Logs Table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-200 text-[11px] uppercase tracking-wider">
                <tr>
                  <th className="py-2 px-3.5">Khách hàng</th>
                  <th className="py-2 px-3.5">Tài khoản (Email)</th>
                  <th className="py-2 px-3.5">Kết quả</th>
                  <th className="py-2 px-3.5">Thiết bị</th>
                  <th className="py-2 px-3.5 text-right">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      <RefreshCw className="w-4 h-4 animate-spin mx-auto mb-1.5 text-slate-400" />
                      <span>Đang tải...</span>
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      Không có dữ liệu
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/60">
                      <td className="py-2 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-indigo-700">
                            {log.customer_name || (log.source === "LEGACY" ? "Lượt cũ" : "—")}
                          </span>
                          {log.customer_contact && (
                            <span className="font-mono text-[11px] font-medium text-emerald-700 bg-emerald-50/80 px-1.5 py-0.5 rounded border border-emerald-200/60">
                              {log.customer_contact}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-3.5 font-mono font-medium text-slate-900 whitespace-nowrap">
                        {log.email || <span className="text-slate-400">—</span>}
                      </td>
                      <td className="py-2 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {outcomeBadge(log)}
                          {log.reason && log.event_type !== "PUBLIC_OTP_SUCCESS" && (
                            <span className="font-mono text-[10px] text-slate-400">{log.reason}</span>
                          )}
                        </div>
                      </td>
                      <td
                        className="py-2 px-3.5 text-[11px] text-slate-500 whitespace-nowrap"
                        title={[
                          log.web_login_at ? `Đăng nhập: ${portalDate(log.web_login_at)}` : "",
                          log.ip_hash ? `IP: ${log.ip_hash.substring(0, 8)}` : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      >
                        {log.device_type ? (
                          <span>
                            <span className="font-medium text-slate-700">{log.browser || "Web"}</span>
                            <span className="text-slate-400"> / {log.os || log.device_type}</span>
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="py-2 px-3.5 text-right font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {portalDate(log.created_at)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="px-3.5 py-2 border-t border-slate-200 bg-slate-50/50 flex items-center justify-between text-xs text-slate-500">
            <div>
              Tổng <span className="font-semibold text-slate-900">{total.toLocaleString()}</span> · Trang {page}/{totalPages}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
