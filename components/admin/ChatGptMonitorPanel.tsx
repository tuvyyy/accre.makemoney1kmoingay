"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Upload, X } from "lucide-react";
import { getAdminCsrfToken } from "@/lib/client/csrf";
import type { MonitorSummary } from "@/lib/chatgpt-monitor/types";

type MonitorData = {
  items: MonitorSummary[];
  worker: { online: boolean; status: string; last_seen_at: string } | null;
  counts: { monitored: number; lost: number; needs_attention: number; queued: number };
};
const ENDPOINT = "/api/admin/otp/chatgpt-monitor";
export function useChatGptMonitors(ids: string[]) {
  const key = ids.join(",");
  const [data, setData] = useState<MonitorData | null>(null);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`${ENDPOINT}?ids=${encodeURIComponent(key)}`, { cache: "no-store", signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error();
      setData(await response.json());
      setError("");
    } catch { setError("Chưa tải được trạng thái kiểm tra."); }
  }, [key]);
  useEffect(() => {
    const initial = setTimeout(() => void refresh(), 0);
    const timer = setInterval(() => { if (!document.hidden) void refresh(); }, 30000);
    return () => { clearTimeout(initial); clearInterval(timer); };
  }, [refresh]);
  return { data, error, refresh };
}

const ERROR_LABELS: Record<string, string> = {
  VERIFICATION_REQUIRED: "Cần xác minh email/CAPTCHA",
  LOGIN_FAILED: "Đăng nhập thất bại",
  LOGIN_PAGE_UNAVAILABLE: "Không mở được trang đăng nhập",
  UNRECOGNIZED_PLAN: "Chưa đọc được gói",
  ACCOUNT_MISMATCH: "Lệch tài khoản",
  TIMEOUT: "Quá thời gian",
  CHECK_FAILED: "Lỗi kiểm tra",
  KEY_UNAVAILABLE: "Lỗi giải mã",
  BROWSER_UNAVAILABLE: "Worker chưa sẵn sàng",
};

export function ChatGptSubscriptionCell({ item, unavailable, onChanged }: { item?: MonitorSummary; unavailable: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!item) return <span className="text-slate-300">{unavailable ? "—" : "—"}</span>;
  const stale = item.status === "AUTH_REQUIRED" || item.status === "ERROR" || item.status === "UNKNOWN";
  const plan = item.last_known_plan;
  const label = item.checking
    ? "Đang KT…"
    : !item.enabled
      ? "Tạm dừng"
      : item.status === "UNKNOWN"
        ? "Chờ KT"
        : stale
          ? "Cần KT lại"
          : plan === "FREE"
            ? item.lost_plus_at
              ? "Hết Plus"
              : "Free"
            : plan === "PLUS"
              ? "Plus"
              : "Pro";
  const color = !stale && plan === "FREE"
    ? "bg-rose-50 text-rose-700 border-rose-200/60"
    : !stale && plan
      ? "bg-emerald-50 text-emerald-700 border-emerald-200/60"
      : "bg-amber-50 text-amber-700 border-amber-200/60";
  const days = item.days_until_period_end;
  const detailTooltip = [
    item.period_end
      ? `${item.period_kind === "RENEWAL" ? "Gia hạn" : "Hết hạn"}: ${new Date(item.period_end).toLocaleDateString("vi-VN")}`
      : "",
    item.last_checked_at
      ? `Kiểm tra lúc: ${new Date(item.last_checked_at).toLocaleString("vi-VN")}`
      : "",
  ]
    .filter(Boolean)
    .join(" • ");

  return (
    <div className="space-y-1" title={detailTooltip || undefined}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${color}`}>
          {label}
        </span>
        {item.period_end && days !== null && (
          <span className="text-[11px] font-medium tabular-nums text-slate-500">
            {days} ngày
          </span>
        )}
        <button
          type="button"
          disabled={busy}
          className="text-[10px] text-slate-400 hover:text-slate-700 underline decoration-slate-300 underline-offset-2 disabled:opacity-40 cursor-pointer"
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await action({ action: "enabled", accountId: item.account_id, enabled: !item.enabled });
              onChanged();
            } catch (e) {
              setError(e instanceof Error ? e.message : "Chưa lưu được.");
            } finally {
              setBusy(false);
            }
          }}
        >
          {item.enabled ? "Dừng" : "Bật"}
        </button>
      </div>
      {item.error_code && (
        <p className="truncate max-w-44 text-[10px] text-amber-700" title={ERROR_LABELS[item.error_code]}>
          {ERROR_LABELS[item.error_code]}
        </p>
      )}
      {error && (
        <p role="alert" className="truncate max-w-44 text-[10px] text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}

async function action(body: Record<string, unknown>) {
  const response = await fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json", "x-csrf-token": getAdminCsrfToken() }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "Chưa thực hiện được thao tác.");
  return data;
}

export function ChatGptMonitorPanel({ monitor, onImported }: { monitor: ReturnType<typeof useChatGptMonitors>; onImported: () => void }) {
  const [open, setOpen] = useState(false);
  const [credentials, setCredentials] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const online = monitor.data?.worker?.online && monitor.data.worker.status !== "BROWSER_UNAVAILABLE";
  async function run(importing: boolean) {
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await action(importing ? { action: "import", credentials } : { action: "check" });
      setMessage(importing ? `Đã nhập ${result.imported} acc.` : `Đã xếp lịch kiểm tra ${result.queued} acc.`);
      if (importing) { setCredentials(""); setOpen(false); onImported(); }
      await monitor.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Chưa lưu được danh sách."); }
    finally { setBusy(false); }
  }
  return <>
    <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-2xs space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold ${online ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${online ? "bg-emerald-500" : "bg-amber-500"}`} />
            {online ? "Auto Plus: Online" : "Auto Plus: Offline"}
          </span>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-600 font-medium tabular-nums">
            Theo dõi: <strong className="text-slate-900">{monitor.data?.counts.monitored ?? 0}</strong>
          </span>
          <span className={`rounded-lg px-2.5 py-1 font-medium tabular-nums ${(monitor.data?.counts.lost ?? 0) > 0 ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-600"}`}>
            Hết Plus: <strong>{monitor.data?.counts.lost ?? 0}</strong>
          </span>
          <span className={`rounded-lg px-2.5 py-1 font-medium tabular-nums ${(monitor.data?.counts.needs_attention ?? 0) > 0 ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-600"}`}>
            Cần KT: <strong>{monitor.data?.counts.needs_attention ?? 0}</strong>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => { setOpen(true); setError(""); }} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition cursor-pointer"><Upload size={13} />Nhập lô kiểm tra Plus</button>
          <button type="button" disabled={busy || !monitor.data?.counts.monitored} onClick={() => void run(false)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer"><RefreshCw size={13} className={busy ? "animate-spin" : ""} />Kiểm tra tất cả</button>
        </div>
      </div>
      {message && <p role="status" className="text-xs text-emerald-700">{message}</p>}
      {(monitor.error || (!open && error)) && <p role="alert" className="text-xs text-rose-600">{error || monitor.error}</p>}
    </div>
    {open && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="chatgpt-import-title">
      <form onSubmit={(event) => { event.preventDefault(); void run(true); }} className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-xl space-y-3">
        <div className="flex items-center justify-between"><h3 id="chatgpt-import-title" className="text-sm font-bold text-slate-900">Nhập hàng loạt tài khoản ChatGPT</h3><button type="button" disabled={busy} aria-label="Đóng" onClick={() => { setOpen(false); setCredentials(""); }} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X size={18} /></button></div>
        <p className="text-xs text-slate-500">Mỗi dòng: <code>email|mật khẩu</code> hoặc <code>email|mật khẩu|2FA</code> (tối đa 500 acc/lần).</p>
        <textarea autoComplete="off" spellCheck={false} aria-label="Danh sách email và mật khẩu" value={credentials} onChange={(event) => setCredentials(event.target.value)} rows={8} maxLength={262144} className="w-full resize-y rounded-lg border border-slate-200 p-3 font-mono text-xs outline-none focus:border-slate-900" placeholder={"email|mật khẩu\nemail|mật khẩu|2FA"} />
        {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
        <button disabled={busy || !credentials.trim()} type="submit" className="w-full rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer">{busy ? "Đang nhập…" : "Lưu lô và xếp lịch kiểm tra"}</button>
      </form>
    </div>}
  </>;
}
