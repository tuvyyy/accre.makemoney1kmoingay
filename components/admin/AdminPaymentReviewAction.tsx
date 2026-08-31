"use client";

import { CheckCircle2, LoaderCircle, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { csrfHeader } from "@/lib/client/csrf";

export function AdminPaymentReviewAction({ eventId }: { eventId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [refundReference, setRefundReference] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [needsReauth, setNeedsReauth] = useState(false);
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");

  async function recordRefund() {
    if (refundReference.trim().length < 3 || note.trim().length < 5) {
      setMessage("Nhập mã giao dịch hoàn và ghi chú kiểm tra.");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/payments/${eventId}/resolve`, {
        body: JSON.stringify({ note: note.trim(), refund_reference: refundReference.trim() }),
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        method: "POST",
      });
      const payload = await response.json().catch(() => ({}));
      if (response.status === 403 && payload.code === "REAUTH_REQUIRED") {
        setNeedsReauth(true);
        setMessage("Cần xác thực lại admin để ghi nhận hoàn tiền.");
        return;
      }
      setMessage(payload.result?.message ?? payload.message ?? "Không thể lưu kết quả.");
      if (response.ok && payload.ok) router.refresh();
    } catch {
      setMessage("Mất kết nối. Chưa có thay đổi nào được tự động ghi nhận.");
    } finally {
      setSaving(false);
    }
  }

  async function reauthenticate() {
    if (!password || !/^\d{6}$/.test(token)) {
      setMessage("Nhập mật khẩu admin và đúng 6 số MFA.");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/auth/reauth", {
        body: JSON.stringify({ password, token }),
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        method: "POST",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) {
        setMessage(payload.message ?? "Mật khẩu hoặc mã MFA không đúng.");
        return;
      }
      setNeedsReauth(false);
      setPassword("");
      setToken("");
      await recordRefund();
    } catch {
      setMessage("Mất kết nối khi xác thực lại.");
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return <Button className="h-9 whitespace-nowrap" onClick={() => setOpen(true)} variant="secondary">Xử lý hoàn tiền</Button>;
  }

  return (
    <div className="grid min-w-72 gap-2 rounded-md border border-red-200 bg-red-50 p-3">
      <p className="text-xs font-bold text-red-950">Chỉ xác nhận sau khi đã chuyển hoàn thực tế</p>
      <input className="h-9 rounded-md border border-red-200 bg-white px-3 text-sm" maxLength={200} onChange={(event) => setRefundReference(event.target.value)} placeholder="Mã giao dịch hoàn" value={refundReference} />
      <textarea className="min-h-16 rounded-md border border-red-200 bg-white p-3 text-sm" maxLength={500} onChange={(event) => setNote(event.target.value)} placeholder="Đã kiểm tra và hoàn cho khách qua..." value={note} />
      {needsReauth ? (
        <div className="grid gap-2 border-t border-red-200 pt-2 sm:grid-cols-2">
          <input autoComplete="current-password" className="h-9 rounded-md border border-red-200 bg-white px-3 text-sm" onChange={(event) => setPassword(event.target.value)} placeholder="Mật khẩu admin" type="password" value={password} />
          <input autoComplete="one-time-code" className="h-9 rounded-md border border-red-200 bg-white px-3 font-mono text-sm" inputMode="numeric" maxLength={6} onChange={(event) => setToken(event.target.value.replace(/\D/g, ""))} placeholder="Mã MFA" value={token} />
          <Button className="sm:col-span-2" disabled={saving} onClick={reauthenticate}>{saving ? <LoaderCircle className="animate-spin" size={15} /> : <ShieldCheck size={15} />}Xác thực và lưu</Button>
        </div>
      ) : <Button disabled={saving} onClick={recordRefund}>{saving ? <LoaderCircle className="animate-spin" size={15} /> : <CheckCircle2 size={15} />}Đã hoàn tiền</Button>}
      <button className="text-xs font-semibold text-slate-500" disabled={saving} onClick={() => setOpen(false)} type="button">Đóng</button>
      {message ? <p className="text-xs font-semibold text-red-800">{message}</p> : null}
    </div>
  );
}
