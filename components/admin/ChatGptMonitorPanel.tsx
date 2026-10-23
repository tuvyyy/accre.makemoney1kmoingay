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
  VERIFICATION_REQUIRED: "Cần xác minh thêm (email/CAPTCHA)", LOGIN_FAILED: "Chưa hoàn tất đăng nhập; chưa có kết quả Plus",
  LOGIN_PAGE_UNAVAILABLE: "Không mở được màn hình đăng nhập ChatGPT; chưa kiểm tra mật khẩu/2FA",
  UNRECOGNIZED_PLAN: "Chưa đọc được gói từ trang tài khoản", ACCOUNT_MISMATCH: "Phiên đăng nhập không đúng tài khoản",
  TIMEOUT: "Kiểm tra quá thời gian", CHECK_FAILED: "Chưa kiểm tra được, sẽ thử lại",
  KEY_UNAVAILABLE: "Không giải mã được thông tin đăng nhập", BROWSER_UNAVAILABLE: "Bộ kiểm tra chưa sẵn sàng",
};

export function ChatGptSubscriptionCell({ item, unavailable, onChanged }: { item?: MonitorSummary; unavailable: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!item) return <span className="text-slate-400">{unavailable ? "Chưa tải được" : "Chưa nhập mật khẩu"}</span>;
  const stale = item.status === "AUTH_REQUIRED" || item.status === "ERROR" || item.status === "UNKNOWN";
  const plan = item.last_known_plan;
  const label = item.checking ? "Đang kiểm tra…" : !item.enabled ? "Đã tạm dừng" : item.status === "UNKNOWN" ? "Chờ kiểm tra"
    : stale ? "Cần kiểm tra lại" : plan === "FREE" ? item.lost_plus_at ? "Đã hết Plus" : "Gói Free" : `ChatGPT ${plan === "PLUS" ? "Plus" : "Pro"}`;
  const color = !stale && plan === "FREE" ? "bg-rose-50 text-rose-700" : !stale && plan ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700";
  const days = item.days_until_period_end;
  return <div className="min-w-48 space-y-1">
    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${color}`}>{label}</span>
    {stale && plan && <p className="text-[10px] text-slate-500">Kết quả gần nhất: {plan}</p>}
    {item.error_code && <p className="max-w-56 text-[10px] text-amber-700">{ERROR_LABELS[item.error_code]}</p>}
    {item.period_end && <p className="text-[10px] text-slate-600">{item.period_kind === "RENEWAL" ? "Gia hạn" : "Hết hạn"}: {new Date(item.period_end).toLocaleDateString("vi-VN")} · {days} ngày{stale ? " (kết quả cũ)" : ""}</p>}
    {!item.period_end && !stale && plan && plan !== "FREE" && <p className="text-[10px] text-slate-400">Chưa có ngày gia hạn/hết hạn</p>}
    {item.last_checked_at && <p className="text-[10px] text-slate-400">Đã đọc: {new Date(item.last_checked_at).toLocaleString("vi-VN")}</p>}
    <button type="button" disabled={busy} className="text-[10px] text-slate-500 underline decoration-slate-300 underline-offset-2 disabled:opacity-40" onClick={async () => {
      setBusy(true); setError("");
      try { await action({ action: "enabled", accountId: item.account_id, enabled: !item.enabled }); onChanged(); }
      catch (e) { setError(e instanceof Error ? e.message : "Chưa lưu được."); }
      finally { setBusy(false); }
    }}>{item.enabled ? "Tạm dừng theo dõi" : "Tiếp tục theo dõi"}</button>
    {error && <p role="alert" className="max-w-56 text-[10px] text-rose-600">{error}</p>}
  </div>;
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
      setMessage(importing ? `Đã nhập ${result.imported} tài khoản vào hàng đợi kiểm tra.` : `Đã xếp lịch kiểm tra ${result.queued} tài khoản. Mỗi acc cách lần thử trước ít nhất 5 phút.`);
      if (importing) { setCredentials(""); setOpen(false); onImported(); }
      await monitor.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Chưa lưu được danh sách."); }
    finally { setBusy(false); }
  }
  return <>
    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-sm font-semibold text-slate-900">Theo dõi Plus tự động</p>
          <p className="mt-1 text-xs text-slate-500">Nhập cả lô một lần · Tự dùng 2FA đã lưu · Kiểm tra lại mỗi 6 giờ</p></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setOpen(true); setError(""); }} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white"><Upload size={14} />Nhập lô kiểm tra Plus</button>
          <button type="button" disabled={busy || !monitor.data?.counts.monitored} onClick={() => void run(false)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold disabled:opacity-40"><RefreshCw size={14} />Kiểm tra tất cả</button>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
        <span className={online ? "text-emerald-700" : "text-amber-700"}>{online ? "● Bộ kiểm tra đang chạy" : "○ Bộ kiểm tra đang tắt/chưa kết nối"}</span>
        <span>{monitor.data?.counts.monitored ?? 0} acc theo dõi</span><span className="text-rose-700">{monitor.data?.counts.lost ?? 0} acc đã hết Plus</span><span>{monitor.data?.counts.needs_attention ?? 0} acc cần kiểm tra lại</span>
      </div>
      {!online && <p className="text-xs text-amber-700">Đơn kiểm tra sẽ chờ đến khi bộ kiểm tra kết nối. Nếu chạy trên máy, cần giữ máy bật và có mạng.</p>}
      {message && <p role="status" className="text-xs text-emerald-700">{message}</p>}
      {(monitor.error || (!open && error)) && <p role="alert" className="text-xs text-rose-600">{error || monitor.error}</p>}
    </div>
    {open && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="chatgpt-import-title">
      <form onSubmit={(event) => { event.preventDefault(); void run(true); }} className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between"><h3 id="chatgpt-import-title" className="font-bold">Nhập hàng loạt tài khoản ChatGPT</h3><button type="button" disabled={busy} aria-label="Đóng" onClick={() => { setOpen(false); setCredentials(""); }}><X size={20} /></button></div>
        <p className="text-sm text-slate-600">Mỗi dòng: <code>email|mật khẩu</code>. Hệ thống ghép theo email và dùng 2FA đang lưu. Với acc mới, dùng <code>email|mật khẩu|2FA</code>. Tối đa 500 acc/lần.</p>
        <p className="text-xs text-slate-500">Nếu mật khẩu chứa dấu |, hãy phân cách các cột bằng phím Tab. Mật khẩu và phiên đăng nhập được mã hóa, không hiện lại trong bảng.</p>
        <textarea autoComplete="off" spellCheck={false} aria-label="Danh sách email và mật khẩu" value={credentials} onChange={(event) => setCredentials(event.target.value)} rows={10} maxLength={262144} className="w-full resize-y rounded-lg border border-slate-300 p-3 font-mono text-xs outline-none focus:border-blue-500" placeholder={"email|mật khẩu\nemail|mật khẩu|2FA"} />
        <p className="text-xs text-slate-500">Acc bị yêu cầu CAPTCHA hoặc xác minh email sẽ được báo riêng. Ngày gia hạn/hết hạn chỉ hiển thị khi đọc được từ tài khoản.</p>
        {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
        <button disabled={busy || !credentials.trim()} type="submit" className="w-full rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Đang nhập…" : "Lưu lô và xếp lịch kiểm tra"}</button>
      </form>
    </div>}
  </>;
}
