"use client";

import { LoaderCircle, Send, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { csrfHeader, preauthCsrfHeader } from "@/lib/client/csrf";

export function SupportCaseInteraction({ endpoint, accessToken, canCancel, needsReply, guest = false }: {
  endpoint: string;
  accessToken?: string | null;
  canCancel: boolean;
  needsReply: boolean;
  guest?: boolean;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function protection() {
    return guest ? preauthCsrfHeader() : csrfHeader("customer_csrf");
  }

  function requestUrl(suffix = "") {
    const query = accessToken ? `?access=${encodeURIComponent(accessToken)}` : "";
    return `${endpoint}${suffix}${query}`;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(requestUrl("/messages"), {
        method: "POST",
        headers: { "content-type": "application/json", ...await protection() },
        body: JSON.stringify({ message }),
      });
      const body = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(body.message ?? "Không thể gửi bổ sung.");
      setMessage("");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể gửi bổ sung.");
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!window.confirm("Hủy yêu cầu hỗ trợ này?")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(requestUrl(), { method: "DELETE", headers: await protection() });
      const body = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(body.message ?? "Không thể hủy yêu cầu.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể hủy yêu cầu.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {needsReply ? (
        <form className="rounded-lg border border-amber-300/30 bg-amber-300/10 p-4" onSubmit={submit}>
          <h3 className="font-bold text-amber-100">Shop cần thêm thông tin</h3>
          <textarea className="mt-3 min-h-28 w-full rounded-md border border-[#a98755]/40 bg-[#1a140f] p-3 text-white" maxLength={3000} onChange={(event) => setMessage(event.target.value)} placeholder="Gửi thông tin bổ sung..." required value={message} />
          <button className="mt-3 inline-flex h-11 items-center gap-2 rounded-full bg-[#d8bf97] px-4 font-bold text-[#322419] hover:bg-[#ead1ab]" disabled={busy} type="submit">
            {busy ? <LoaderCircle className="animate-spin" size={16} /> : <Send size={16} />}
            Gửi bổ sung
          </button>
        </form>
      ) : null}
      {canCancel ? (
        <button className="inline-flex items-center gap-2 text-sm font-semibold text-red-300 hover:text-red-200" disabled={busy} onClick={() => void cancel()} type="button">
          <X size={16} />Hủy yêu cầu
        </button>
      ) : null}
      {error ? <p className="text-sm text-red-300">{error}</p> : null}
    </div>
  );
}
