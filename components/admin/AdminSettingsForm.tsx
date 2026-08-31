"use client";

import { AlertTriangle, CheckCircle2, LoaderCircle, Save, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { csrfHeader } from "@/lib/client/csrf";
import type { AppSettings } from "@/types";

type Feedback = { tone: "error" | "success"; message: string } | null;

function Toggle({
  checked, description, disabled, label, onChange,
}: {
  checked: boolean;
  description: string;
  disabled: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-5 rounded-lg border border-slate-200 p-4 transition hover:border-slate-300">
      <span>
        <span className="block font-semibold text-ink">{label}</span>
        <span className="mt-1 block text-sm leading-5 text-slate-500">{description}</span>
      </span>
      <input
        checked={checked}
        className="h-5 w-5 shrink-0 accent-emerald-600"
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        type="checkbox"
      />
    </label>
  );
}

export function AdminSettingsForm({ initialSettings }: { initialSettings: AppSettings }) {
  const router = useRouter();
  const [settings, setSettings] = useState(initialSettings);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [needsReauth, setNeedsReauth] = useState(false);
  const [reauthPassword, setReauthPassword] = useState("");
  const [reauthToken, setReauthToken] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);
  const dirty = useMemo(
    () => (Object.keys(initialSettings) as Array<keyof AppSettings>)
      .some((key) => settings[key] !== initialSettings[key]),
    [initialSettings, settings],
  );

  function update<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
    setSettings((current) => ({ ...current, [key]: value }));
    setFeedback(null);
  }

  async function save(skipConfirmation = false) {
    if (!dirty) return;
    if (reason.trim().length < 5) {
      setFeedback({ tone: "error", message: "Nhập lý do thay đổi ít nhất 5 ký tự." });
      return;
    }
    const restrictsShop = settings.maintenance_mode || !settings.allow_new_orders || !settings.allow_order_lookup;
    if (!skipConfirmation && restrictsShop && !window.confirm("Thay đổi này có thể hạn chế hoạt động của khách hàng. Bạn chắc chắn muốn tiếp tục?")) return;

    setSaving(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify({ ...settings, reason }),
      });
      const payload = await response.json().catch(() => ({})) as { code?: string; message?: string };
      if (response.status === 403 && payload.code === "REAUTH_REQUIRED") {
        setNeedsReauth(true);
        setFeedback({ tone: "error", message: "Cần xác thực lại để thay đổi cài đặt hệ thống." });
        return;
      }
      if (!response.ok) throw new Error(payload.message || "Không thể lưu cài đặt.");
      setNeedsReauth(false);
      setReason("");
      setFeedback({ tone: "success", message: "Đã lưu cài đặt và ghi nhật ký thay đổi." });
      router.refresh();
    } catch (error) {
      setFeedback({ tone: "error", message: error instanceof Error ? error.message : "Không thể lưu cài đặt." });
    } finally {
      setSaving(false);
    }
  }

  async function reauthenticateAndSave() {
    if (!reauthPassword || !/^\d{6}$/.test(reauthToken)) {
      setFeedback({ tone: "error", message: "Nhập mật khẩu và mã MFA 6 số hợp lệ." });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/admin/auth/reauth", {
        method: "POST",
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify({ password: reauthPassword, token: reauthToken }),
      });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(payload.message || "Xác thực lại thất bại.");
      setNeedsReauth(false);
      setReauthPassword("");
      setReauthToken("");
      setSaving(false);
      await save(true);
    } catch (error) {
      setFeedback({ tone: "error", message: error instanceof Error ? error.message : "Xác thực lại thất bại." });
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <header className="border-b border-slate-200 pb-4">
        <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">Hệ thống</p>
        <h1 className="mt-1 text-3xl font-bold text-slate-950">Cài đặt vận hành</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500">Kiểm soát trạng thái shop. Mọi thay đổi đều cần xác thực lại và được lưu vào nhật ký.</p>
      </header>

      <Card className="space-y-5">
        <div>
          <h2 className="font-bold text-slate-950">Trạng thái dịch vụ</h2>
          <p className="mt-1 text-sm text-slate-500">Chỉ bật giới hạn khi thực sự cần thiết.</p>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          <Toggle
            checked={settings.maintenance_mode}
            description="Hiển thị thông báo bảo trì trên toàn shop."
            disabled={saving}
            label="Chế độ bảo trì"
            onChange={(checked) => update("maintenance_mode", checked)}
          />
          <Toggle
            checked={settings.allow_new_orders}
            description="Cho phép khách tạo và thanh toán đơn mới."
            disabled={saving}
            label="Nhận đơn hàng mới"
            onChange={(checked) => update("allow_new_orders", checked)}
          />
          <Toggle
            checked={settings.allow_order_lookup}
            description="Cho phép khách tra cứu trạng thái và kết quả đơn."
            disabled={saving}
            label="Tra cứu đơn hàng"
            onChange={(checked) => update("allow_order_lookup", checked)}
          />
        </div>

        <label className="grid gap-2">
          <span className="text-sm font-semibold text-slate-700">Thông báo bảo trì</span>
          <textarea
            className="min-h-24 w-full resize-y rounded-md border border-slate-200 bg-white px-3 py-2.5 text-sm text-ink outline-none focus:border-mint focus:ring-2 focus:ring-mint/20"
            disabled={saving}
            maxLength={200}
            onChange={(event) => update("maintenance_message", event.target.value)}
            value={settings.maintenance_message}
          />
          <span className="text-right text-xs text-slate-400">{settings.maintenance_message.length}/200</span>
        </label>

        <label className="grid gap-2">
          <span className="text-sm font-semibold text-slate-700">Lý do thay đổi <span className="text-red-600">*</span></span>
          <Input
            disabled={saving}
            maxLength={300}
            onChange={(event) => { setReason(event.target.value); setFeedback(null); }}
            placeholder="Ví dụ: Bảo trì nhà cung cấp lúc 23:00"
            value={reason}
          />
          <span className="text-xs text-slate-500">Lý do sẽ xuất hiện trong nhật ký kiểm toán.</span>
        </label>

        {needsReauth ? (
          <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4">
            <div className="flex gap-3">
              <ShieldCheck className="mt-0.5 shrink-0 text-amber-700" size={20} />
              <div><p className="font-bold text-amber-950">Xác thực lại admin</p><p className="mt-1 text-sm text-amber-800">Nhập mật khẩu và mã MFA hiện tại để tiếp tục.</p></div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input autoComplete="current-password" onChange={(event) => setReauthPassword(event.target.value)} placeholder="Mật khẩu admin" type="password" value={reauthPassword} />
              <Input autoComplete="one-time-code" className="font-mono" inputMode="numeric" maxLength={6} onChange={(event) => setReauthToken(event.target.value.replace(/\D/g, ""))} placeholder="Mã MFA 6 số" value={reauthToken} />
            </div>
            <Button disabled={saving} onClick={() => void reauthenticateAndSave()}>
              {saving ? <LoaderCircle className="animate-spin" size={16} /> : <ShieldCheck size={16} />}
              Xác thực và lưu
            </Button>
          </div>
        ) : null}

        {feedback ? (
          <div aria-live="polite" className={`flex items-center gap-2 rounded-md px-4 py-3 text-sm font-semibold ${feedback.tone === "success" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
            {feedback.tone === "success" ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />}
            {feedback.message}
          </div>
        ) : null}

        <div className="flex justify-end border-t border-slate-100 pt-4">
          <Button disabled={saving || !dirty || needsReauth} onClick={() => void save()}>
            {saving ? <LoaderCircle className="animate-spin" size={16} /> : <Save size={16} />}
            {saving ? "Đang lưu..." : "Lưu thay đổi"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
