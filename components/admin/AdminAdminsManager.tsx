"use client";

import { AlertTriangle, KeyRound, LoaderCircle, ShieldCheck, UserCheck, UserX, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ADMIN_ROLES, ADMIN_ROLE_LABELS, type AdminRole } from "@/lib/auth/rbac";
import { csrfHeader } from "@/lib/client/csrf";
import type { AdminUserListItem } from "@/lib/db/admin-users";

type PendingAction = {
  adminId: string;
  email: string;
  action: "SET_ROLE" | "SET_ACTIVE" | "REVOKE_SESSIONS";
  role?: AdminRole;
  isActive?: boolean;
};

const roleDescriptions: Record<AdminRole, string> = {
  OWNER: "Toàn quyền, gồm cài đặt và phân quyền.",
  OPS: "Đơn hàng, sản phẩm, kho, giao hàng và hỗ trợ.",
  FINANCE: "Doanh thu, thanh toán, hoàn tiền và nhật ký.",
  SUPPORT: "Đơn hàng chỉ xem, khách hàng và bảo hành.",
  MARKETING: "Sản phẩm chỉ xem, voucher và Telegram.",
  VIEWER: "Chỉ xem các module vận hành, không được thay đổi.",
};

function formatDate(value: string | null) {
  if (!value) return "Chưa có";
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

export function AdminAdminsManager({ initialUsers, currentAdminId }: {
  initialUsers: AdminUserListItem[];
  currentAdminId: string;
}) {
  const [users, setUsers] = useState(initialUsers);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [reason, setReason] = useState("");
  const [needsReauth, setNeedsReauth] = useState(false);
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function open(action: PendingAction) {
    setPending(action);
    setReason("");
    setNeedsReauth(false);
    setPassword("");
    setToken("");
    setError("");
  }

  function close() {
    if (busy) return;
    setPending(null);
    setError("");
  }

  async function applyChange() {
    if (!pending || reason.trim().length < 5) {
      setError("Nhập lý do thay đổi ít nhất 5 ký tự.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/admin-users", {
        method: "PATCH",
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify({
          admin_id: pending.adminId,
          action: pending.action,
          role: pending.role,
          is_active: pending.isActive,
          reason,
        }),
      });
      const payload = await response.json().catch(() => ({})) as {
        code?: string;
        message?: string;
        data?: AdminUserListItem[];
      };
      if (response.status === 403 && payload.code === "REAUTH_REQUIRED") {
        setNeedsReauth(true);
        setError("Cần xác thực lại trước khi thay đổi quyền.");
        return;
      }
      if (!response.ok) throw new Error(payload.message || "Không thể cập nhật quyền admin.");
      if (payload.data) setUsers(payload.data);
      setPending(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không thể cập nhật quyền admin.");
    } finally {
      setBusy(false);
    }
  }

  async function reauthenticate() {
    if (!password || !/^\d{6}$/.test(token)) {
      setError("Nhập mật khẩu và mã MFA 6 số hợp lệ.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/auth/reauth", {
        method: "POST",
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify({ password, token }),
      });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(payload.message || "Xác thực lại thất bại.");
      setNeedsReauth(false);
      setPassword("");
      setToken("");
      setBusy(false);
      await applyChange();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Xác thực lại thất bại.");
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">Bảo mật</p>
          <h1 className="mt-1 text-3xl font-bold text-slate-950">Admin & phân quyền</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">Cấp quyền tối thiểu cần thiết. Thay đổi quyền sẽ đăng xuất toàn bộ phiên của tài khoản đó.</p>
        </div>
        <div className="rounded-md border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
          Tạo tài khoản mới bằng <code className="font-semibold text-slate-900">npm run admin:create</code>
        </div>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {ADMIN_ROLES.map((role) => (
          <article className="rounded-lg border border-slate-200 bg-white p-4 shadow-soft" key={role}>
            <p className="font-bold text-slate-950">{ADMIN_ROLE_LABELS[role]}</p>
            <p className="mt-1 text-sm leading-5 text-slate-500">{roleDescriptions[role]}</p>
          </article>
        ))}
      </section>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="px-4 py-3">Tài khoản</th><th className="px-4 py-3">Vai trò</th><th className="px-4 py-3">Bảo mật</th><th className="px-4 py-3">Hoạt động</th><th className="px-4 py-3 text-right">Thao tác</th></tr>
            </thead>
            <tbody>
              {users.map((user) => {
                const self = user.id === currentAdminId;
                return (
                  <tr className="border-t border-slate-100 align-middle" key={user.id}>
                    <td className="px-4 py-4"><p className="font-semibold text-slate-900">{user.email}</p><p className="mt-1 text-xs text-slate-400">{self ? "Tài khoản của bạn" : `Tạo ${formatDate(user.created_at)}`}</p></td>
                    <td className="px-4 py-4">
                      <select
                        aria-label={`Vai trò của ${user.email}`}
                        className="h-10 rounded-md border border-slate-200 bg-white px-3 font-semibold text-slate-800 disabled:bg-slate-100"
                        disabled={self || busy}
                        onChange={(event) => open({ adminId: user.id, email: user.email, action: "SET_ROLE", role: event.target.value as AdminRole })}
                        value={user.role}
                      >
                        {ADMIN_ROLES.map((role) => <option key={role} value={role}>{ADMIN_ROLE_LABELS[role]}</option>)}
                      </select>
                    </td>
                    <td className="px-4 py-4"><p className={`font-semibold ${user.mfa_enabled ? "text-emerald-700" : "text-red-600"}`}>{user.mfa_enabled ? "MFA đã bật" : "MFA chưa bật"}</p><p className="mt-1 text-xs text-slate-500">{user.active_sessions} phiên đang hoạt động</p></td>
                    <td className="px-4 py-4"><p className={`font-semibold ${user.is_active ? "text-emerald-700" : "text-slate-400"}`}>{user.is_active ? "Đang hoạt động" : "Đã vô hiệu hóa"}</p><p className="mt-1 text-xs text-slate-500">Lần cuối: {formatDate(user.last_seen_at)}</p></td>
                    <td className="px-4 py-4"><div className="flex justify-end gap-2">
                      <Button disabled={self || busy || user.active_sessions === 0} onClick={() => open({ adminId: user.id, email: user.email, action: "REVOKE_SESSIONS" })} variant="secondary"><KeyRound size={15} />Thu hồi phiên</Button>
                      <Button disabled={self || busy} onClick={() => open({ adminId: user.id, email: user.email, action: "SET_ACTIVE", isActive: !user.is_active })} variant={user.is_active ? "danger" : "secondary"}>{user.is_active ? <UserX size={15} /> : <UserCheck size={15} />}{user.is_active ? "Tắt" : "Bật"}</Button>
                    </div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {pending ? (
        <div className="fixed inset-0 z-[160] grid place-items-center bg-slate-950/55 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold text-slate-950">Xác nhận thay đổi quyền</h2><p className="mt-1 text-sm text-slate-500">Tài khoản: {pending.email}</p></div><button aria-label="Đóng" className="rounded-md p-2 text-slate-500 hover:bg-slate-100" disabled={busy} onClick={close}><X size={18} /></button></div>
            <div className="mt-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900"><AlertTriangle className="mr-2 inline" size={16} />Thao tác sẽ thu hồi tất cả phiên đăng nhập hiện tại của tài khoản.</div>
            <label className="mt-4 grid gap-2 text-sm font-semibold text-slate-700">Lý do thay đổi<Input autoFocus maxLength={300} onChange={(event) => { setReason(event.target.value); setError(""); }} placeholder="Ít nhất 5 ký tự" value={reason} /></label>
            {needsReauth ? <div className="mt-4 grid gap-3 rounded-md border border-amber-300 bg-amber-50 p-4"><p className="font-bold text-amber-950">Xác thực lại admin</p><Input autoComplete="current-password" onChange={(event) => setPassword(event.target.value)} placeholder="Mật khẩu admin" type="password" value={password} /><Input autoComplete="one-time-code" className="font-mono" inputMode="numeric" maxLength={6} onChange={(event) => setToken(event.target.value.replace(/\D/g, ""))} placeholder="Mã MFA 6 số" value={token} /></div> : null}
            {error ? <p className="mt-3 text-sm font-semibold text-red-600">{error}</p> : null}
            <div className="mt-5 flex justify-end gap-2"><Button disabled={busy} onClick={close} variant="secondary">Hủy</Button><Button disabled={busy} onClick={() => void (needsReauth ? reauthenticate() : applyChange())}>{busy ? <LoaderCircle className="animate-spin" size={16} /> : <ShieldCheck size={16} />}{needsReauth ? "Xác thực và áp dụng" : "Áp dụng"}</Button></div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
