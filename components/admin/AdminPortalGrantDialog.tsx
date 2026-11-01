"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { portalDate, portalDateTimeInput, portalExpiryError, portalRenewalExpiry } from "@/lib/otp/portal-policy";
import type { PortalGrant } from "@/types/otp-portal";

export type PortalGrantAction = "UPDATE" | "RENEW" | "REVOKE";

export function AdminPortalGrantDialog({ grant, action, busy, error, onClose, onConfirm }: {
  grant: PortalGrant; action: PortalGrantAction; busy: boolean; error: string;
  onClose: () => void; onConfirm: (expiresAt?: string) => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [expires, setExpires] = useState(portalDateTimeInput(grant.expires_at));
  const [renewal] = useState(() => portalRenewalExpiry(grant.expires_at));
  const [validation, setValidation] = useState("");
  const title = action === "RENEW" ? "Gia hạn thêm 1 tháng" : action === "UPDATE" ? "Sửa hạn sử dụng" : "Xóa gói OTP";
  useEffect(() => { dialogRef.current?.showModal(); }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    let expiresAt: string | undefined;
    if (action === "UPDATE") {
      const time = Date.parse(`${expires}+07:00`);
      if (!Number.isFinite(time)) { setValidation("Ngày giờ hết hạn chưa hợp lệ."); return; }
      expiresAt = new Date(time).toISOString();
      const issue = portalExpiryError(expiresAt);
      if (issue) { setValidation(issue); return; }
    }
    setValidation("");
    await onConfirm(expiresAt);
  }

  return <dialog ref={dialogRef} aria-labelledby="portal-grant-dialog-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
    className="m-auto max-h-[calc(100dvh-32px)] w-[calc(100%-24px)] max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl backdrop:bg-slate-950/50 sm:p-6">
    <form onSubmit={submit} className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h3 id="portal-grant-dialog-title" className="text-lg font-bold">{title}</h3>
        <button type="button" aria-label="Đóng cửa sổ gói OTP" disabled={busy} onClick={onClose} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-slate-200 disabled:opacity-40"><X size={21} /></button>
      </div>
      <p className="break-all font-mono text-sm">{grant.email}</p>
      <div className="rounded-lg bg-slate-50 p-3 text-sm">
        <p>Ngày bắt đầu: <strong>{portalDate(grant.assigned_at)}</strong></p>
        <p className="mt-2">Hạn hiện tại: <strong>{portalDate(grant.expires_at)}</strong></p>
      </div>
      {action === "RENEW" && <>
        <p className="text-sm text-slate-600">Gói còn hạn được cộng tiếp từ hạn cũ. Gói đã hết hạn bắt đầu lại từ thời điểm xác nhận. Một tháng tính theo lịch Việt Nam; ngày cuối tháng được điều chỉnh nếu cần.</p>
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">Hạn mới dự kiến (UTC+7): <strong className="mt-1 block">{portalDate(renewal)}</strong></p>
      </>}
      {action === "UPDATE" && <label className="block space-y-2 text-sm font-semibold">Ngày giờ hết hạn mới (UTC+7)
        <input type="datetime-local" step="1" required value={expires} disabled={busy} onChange={event => { setExpires(event.target.value); setValidation(""); }}
          className="block min-h-11 w-full rounded-lg border border-slate-300 bg-white p-2 text-base font-normal" />
      </label>}
      {action === "REVOKE" && <p className="text-sm text-slate-600">Khách sẽ mất quyền lấy OTP của acc này ngay khi xác nhận. Gói được đưa vào danh sách đã xóa; tài khoản khách, acc trong kho và nhật ký vẫn được giữ.</p>}
      {(validation || error) && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{validation || error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" disabled={busy} onClick={onClose} className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold disabled:opacity-40">Hủy</button>
        <button type="submit" disabled={busy} className={`min-h-11 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-40 ${action === "REVOKE" ? "bg-rose-700" : "bg-emerald-700"}`}>
          {busy ? "Đang lưu…" : action === "RENEW" ? "Xác nhận gia hạn" : action === "UPDATE" ? "Lưu hạn mới" : "Xóa gói"}
        </button>
      </div>
    </form>
  </dialog>;
}
