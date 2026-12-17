"use client";

import { AlertTriangle, LoaderCircle, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { csrfHeader, preauthCsrfHeader } from "@/lib/client/csrf";
import { eligibilityLabels, issueLabels } from "@/lib/support-cases/display";
import type { PublicSupportCase, SupportCaseIssueType, WarrantyEligibilityStatus } from "@/types";

export function SupportCreateForm({
  endpoint,
  orderCode,
  productName,
  eligibility,
  redirectBase,
  accessToken,
  guest = false,
}: {
  endpoint: string;
  orderCode: string;
  productName: string;
  eligibility: WarrantyEligibilityStatus;
  redirectBase: string;
  accessToken?: string | null;
  guest?: boolean;
}) {
  const router = useRouter();
  const [issueType, setIssueType] = useState<SupportCaseIssueType>("LOGIN_FAILED");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const protection = guest ? await preauthCsrfHeader() : csrfHeader("customer_csrf");
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json", ...protection },
        body: JSON.stringify({ order_code: orderCode, issue_type: issueType, description }),
      });
      const payload = await response.json().catch(() => ({})) as { data?: PublicSupportCase; message?: string };
      if (!response.ok || !payload.data) {
        throw new Error(payload.message ?? "Không thể gửi yêu cầu.");
      }
      const suffix = accessToken ? `?access=${encodeURIComponent(accessToken)}` : "";
      router.push(`${redirectBase}/${encodeURIComponent(payload.data.case_code)}${suffix}`);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể gửi yêu cầu.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-5" onSubmit={submit}>
      <div className="rounded-lg border border-white/10 bg-white/[0.04] p-4">
        <p className="text-xs uppercase text-white/45">Đơn hàng</p>
        <p className="mt-1 font-mono text-sm">{orderCode}</p>
        <p className="mt-2 font-bold">{productName}</p>
      </div>
      <div className="rounded-lg border border-[#caaa98]/30 bg-[#caaa98]/10 p-4">
        <p className="text-xs font-bold uppercase text-[#caaa98]">Tình trạng bảo hành</p>
        <p className="mt-1 font-semibold">{eligibilityLabels[eligibility]}</p>
        {eligibility !== "ELIGIBLE" ? (
          <p className="mt-1 text-sm text-white/60">Bạn vẫn có thể gửi yêu cầu để shop kiểm tra.</p>
        ) : null}
      </div>
      <label className="block">
        <span className="mb-2 block font-semibold">Bạn đang gặp vấn đề gì?</span>
        <select
          className="h-12 w-full rounded-md border border-[#a98755]/40 bg-[#1a140f] px-3 text-white"
          onChange={(event) => setIssueType(event.target.value as SupportCaseIssueType)}
          value={issueType}
        >
          {Object.entries(issueLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="mb-2 block font-semibold">Mô tả vấn đề</span>
        <textarea
          className="min-h-40 w-full rounded-md border border-[#a98755]/40 bg-[#1a140f] px-3 py-3 text-white outline-none focus:border-[#d0b17e]"
          maxLength={3000}
          minLength={10}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Mô tả thời điểm gặp lỗi và thông báo bạn nhìn thấy..."
          required
          value={description}
        />
      </label>
      <p className="flex gap-2 text-sm text-amber-200">
        <AlertTriangle className="mt-0.5 shrink-0" size={16} />
        Không gửi mật khẩu, mã OTP hoặc thông tin bí mật trong nội dung hỗ trợ.
      </p>
      {error ? <p className="rounded-md bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p> : null}
      <button className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#d8bf97] px-5 font-bold text-[#322419] hover:bg-[#ead1ab] disabled:opacity-50" disabled={busy} type="submit">
        {busy ? <LoaderCircle className="animate-spin" size={18} /> : <Send size={18} />}
        {busy ? "Đang gửi..." : "Gửi yêu cầu"}
      </button>
    </form>
  );
}
