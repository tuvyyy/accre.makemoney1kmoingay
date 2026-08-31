"use client";

import { CheckCircle2, LoaderCircle, RotateCcw, ShieldCheck, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { csrfHeader } from "@/lib/client/csrf";
import { formatCurrency } from "@/lib/utils";

export function AdminOrderRefundAction({ amount, orderCode }: { amount: number; orderCode: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [externalReference, setExternalReference] = useState("");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [needsReauth, setNeedsReauth] = useState(false);
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");

  async function recordRefund() {
    if (externalReference.trim().length < 3 || reason.trim().length < 5) {
      setMessage("Nhập mã giao dịch hoàn và lý do hoàn tiền.");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/orders/${encodeURIComponent(orderCode)}/refund`, {
        body: JSON.stringify({ external_reference: externalReference.trim(), reason: reason.trim() }),
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        method: "POST",
      });
      const payload = await response.json().catch(() => ({}));
      if (response.status === 403 && payload.code === "REAUTH_REQUIRED") {
        setNeedsReauth(true);
        setMessage("Xác thực lại admin để ghi nhận hoàn tiền.");
        return;
      }
      setMessage(payload.message ?? (response.ok ? "Đã ghi nhận hoàn tiền." : "Không thể ghi nhận hoàn tiền."));
      if (response.ok && payload.ok) router.refresh();
    } catch {
      setMessage("Mất kết nối. Hệ thống chưa ghi nhận hoàn tiền.");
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
    return <Button className="w-full" onClick={() => setOpen(true)} variant="secondary"><RotateCcw size={15} />Hoàn tiền đơn hàng</Button>;
  }

  return (
    <div className="grid gap-3 rounded-md border border-red-200 bg-red-50 p-3">
      <div className="flex items-start justify-between gap-3">
        <div><p className="font-bold text-red-950">Ghi nhận hoàn toàn bộ {formatCurrency(amount)}</p><p className="mt-1 text-xs leading-5 text-red-800">Thao tác này không tự chuyển tiền. Chỉ tiếp tục sau khi bạn đã hoàn thực tế cho khách.</p></div>
        <button aria-label="Đóng" className="text-red-700" disabled={saving} onClick={() => setOpen(false)} type="button"><X size={16} /></button>
      </div>
      <input className="h-10 rounded-md border border-red-200 bg-white px-3 text-sm" maxLength={200} onChange={(event) => setExternalReference(event.target.value)} placeholder="Mã giao dịch hoàn" value={externalReference} />
      <textarea className="min-h-20 rounded-md border border-red-200 bg-white p-3 text-sm" maxLength={500} onChange={(event) => setReason(event.target.value)} placeholder="Lý do và kênh đã hoàn tiền" value={reason} />
      {needsReauth ? (
        <div className="grid gap-2 border-t border-red-200 pt-3">
          <input autoComplete="current-password" className="h-10 rounded-md border border-red-200 bg-white px-3 text-sm" onChange={(event) => setPassword(event.target.value)} placeholder="Mật khẩu admin" type="password" value={password} />
          <input autoComplete="one-time-code" className="h-10 rounded-md border border-red-200 bg-white px-3 font-mono text-sm" inputMode="numeric" maxLength={6} onChange={(event) => setToken(event.target.value.replace(/\D/g, ""))} placeholder="Mã MFA" value={token} />
          <Button disabled={saving} onClick={reauthenticate}>{saving ? <LoaderCircle className="animate-spin" size={15} /> : <ShieldCheck size={15} />}Xác thực và ghi nhận</Button>
        </div>
      ) : <Button disabled={saving} onClick={recordRefund}>{saving ? <LoaderCircle className="animate-spin" size={15} /> : <CheckCircle2 size={15} />}Xác nhận đã hoàn tiền</Button>}
      {message ? <p className="text-xs font-semibold leading-5 text-red-800">{message}</p> : null}
    </div>
  );
}
