"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { LogIn, ShieldCheck } from "lucide-react";
import { csrfHeader } from "@/lib/client/csrf";

export function AdminSessionDialog({ reason, onClose, onVerified, onExpired }: {
  reason: "reauth" | "expired";
  onClose: () => void;
  onVerified: () => Promise<void>;
  onExpired: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);

  async function verify(event: FormEvent) {
    event.preventDefault();
    setError(""); setBusy(true);
    try {
      const response = await fetch("/api/admin/auth/reauth", {
        method: "POST", headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify({ password, token }),
      });
      const result = await response.json().catch(() => null);
      setPassword(""); setToken("");
      if (result?.code === "ADMIN_SESSION_EXPIRED") { onExpired(); return; }
      if (!response.ok) {
        setError(result?.code === "REAUTH_FAILED" ? "Mật khẩu admin hoặc mã xác thực chưa đúng. Nhập lại mật khẩu và mã 6 số mới nhất trong ứng dụng xác thực."
          : response.status === 403 ? "Yêu cầu xác thực không còn hợp lệ. Vui lòng tải lại trang rồi thử lại."
          : "Chưa xác thực được tài khoản. Vui lòng thử lại.");
        return;
      }
      await onVerified();
    } catch { setPassword(""); setToken(""); setError("Không kết nối được máy chủ. Vui lòng kiểm tra mạng và thử lại."); }
    finally { setBusy(false); }
  }

  return <dialog ref={dialog} aria-labelledby="admin-session-title" aria-describedby="admin-session-description"
    onCancel={event => { if (busy) event.preventDefault(); else onClose(); }}
    className="m-auto max-h-[calc(100dvh-32px)] w-[min(460px,calc(100vw-32px))] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-800 shadow-2xl backdrop:bg-slate-950/50">
    <ShieldCheck size={28} className="mb-4 text-emerald-700" aria-hidden="true" />
    <h2 id="admin-session-title" className="text-lg font-bold">{reason === "reauth" ? "Xác thực lại để xem Pass / 2FA" : "Phiên đăng nhập admin đã hết hạn"}</h2>
    <div id="admin-session-description" className="mt-3 space-y-2 leading-relaxed text-slate-600">
      {reason === "reauth" ? <>
        <p>Phiên đăng nhập của bạn vẫn còn hiệu lực. Sau 10 phút, hệ thống yêu cầu xác nhận lại danh tính trước khi xem hoặc sao chép mật khẩu và khóa 2FA của tài khoản.</p>
        <p>Nhập mật khẩu admin và mã 6 chữ số từ ứng dụng xác thực dùng để đăng nhập admin. Bạn có thể xác thực ngay tại đây.</p>
      </> : <p>Phiên đăng nhập không còn hiệu lực: có thể đã hết hạn, bị thu hồi hoặc bạn đã đăng xuất ở nơi khác. Vui lòng đăng nhập lại để tiếp tục quản lý và xem Pass / 2FA.</p>}
    </div>
    {reason === "reauth" ? <form onSubmit={event => { void verify(event); }} className="mt-5 space-y-4">
      <label className="grid gap-2 font-semibold">Mật khẩu admin
        <input autoFocus required type="password" autoComplete="current-password" maxLength={1024} value={password} disabled={busy} onChange={event => setPassword(event.target.value)} className="h-11 min-w-0 rounded-lg border border-slate-300 px-3 font-normal outline-none focus:border-emerald-600" />
      </label>
      <label className="grid gap-2 font-semibold">Mã xác thực admin (6 chữ số)
        <input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={token} disabled={busy} onChange={event => setToken(event.target.value.replace(/\D/g, ""))} className="h-11 min-w-0 rounded-lg border border-slate-300 px-3 font-mono font-normal outline-none focus:border-emerald-600" />
      </label>
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 leading-relaxed text-rose-700">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2 pt-2">
        <button type="button" disabled={busy} onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2">Để sau</button>
        <button type="submit" disabled={busy || !password || token.length !== 6} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50"><ShieldCheck size={16} />{busy ? "Đang xác thực…" : "Xác thực và tiếp tục"}</button>
      </div>
    </form> : <div className="mt-6 flex flex-wrap justify-end gap-2">
      <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2">Đóng</button>
      <a href="/admin-login" className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white"><LogIn size={16} />Đăng nhập lại</a>
    </div>}
  </dialog>;
}
