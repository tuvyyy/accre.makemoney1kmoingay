"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { csrfHeader } from "@/lib/client/csrf";

export function ProviderHealthResetButton({
  providerCode,
  disabled = false,
}: {
  providerCode: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function handleReset() {
    if (busy || disabled) return;
    setBusy(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/admin/providers", {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          ...csrfHeader("admin_csrf"),
        },
        body: JSON.stringify({ provider_code: providerCode, action: "reset_health" }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) {
        throw new Error(payload.message ?? "Không thể reset trạng thái");
      }
      setFeedback("Đã reset");
      router.refresh();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Lỗi reset");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={busy || disabled}
        onClick={() => void handleReset()}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
        title="Đặt lại health_status về OK, xóa bộ đếm lỗi và mở lại circuit breaker"
      >
        <RotateCcw size={13} className={busy ? "animate-spin" : ""} />
        <span>{busy ? "Đang reset..." : "Reset lỗi"}</span>
      </button>
      {feedback ? <span className="text-xs text-slate-500">{feedback}</span> : null}
    </div>
  );
}
