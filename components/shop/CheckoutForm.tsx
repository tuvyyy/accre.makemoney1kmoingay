"use client";

import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Mail, ShieldCheck, UserRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Product } from "@/types";
import { preauthCsrfHeader } from "@/lib/client/csrf";
import { displayWarrantyPolicy } from "@/lib/warranty";
import { formatCurrency } from "@/lib/utils";
import { InlineLoader } from "@/components/loading/InlineLoader";
import { trackActivity } from "@/lib/tracking/client";

const SERIF = "var(--font-store-serif)";

export function CheckoutForm({ product, disabledReason }: { product: Product; disabledReason?: string }) {
  const router = useRouter();
  const [step, setStep] = useState<"DETAILS" | "CONFIRM">("DETAILS");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const warranty = displayWarrantyPolicy(product.warranty_policy);

  function continueToConfirm() {
    setError("");
    if (name.trim().length < 2) return setError("Vui lòng nhập tên người nhận.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Email nhận hàng chưa hợp lệ.");
    trackActivity("CHECKOUT_STARTED", {
      path: window.location.pathname,
      productSlug: product.slug,
      source: "checkout_form",
    });
    setStep("CONFIRM");
  }

  async function createOrder() {
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...await preauthCsrfHeader() },
        body: JSON.stringify({ product_slug: product.slug, customer_name: name.trim(), customer_contact: email.trim().toLowerCase(), customer_note: note.trim() || null }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.message ?? "Không thể tạo đơn hàng");
      router.push(payload.data.payment_url);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Không thể tạo đơn hàng, vui lòng thử lại.");
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-lg border border-[#f4ecdc]/15 bg-[#0a0f1c] p-6 text-[#f4ecdc] shadow-[0_28px_80px_rgba(10,15,28,0.24)] sm:p-8">
      <Link className="mb-8 inline-flex items-center gap-2 text-sm font-semibold text-[#f4ecdc]/60 transition hover:text-[#ff5c39]" href={`/product/${product.slug}`}><ArrowLeft size={16} /> Quay lại sản phẩm</Link>
      {disabledReason ? (
        <div className="py-10"><AlertCircle className="text-[#ff5c39]" size={42} /><h1 className="mt-5 text-5xl leading-none" style={{ fontFamily: SERIF }}>Chưa thể tạo đơn</h1><p className="mt-5 text-[#f4ecdc]/65">{disabledReason}</p></div>
      ) : (
        <div>
          <div className="mb-8 flex items-center gap-3 text-sm font-semibold">
            <span className={`grid h-8 w-8 place-items-center rounded-full ${step === "DETAILS" ? "bg-[#ff5c39] text-white" : "bg-emerald-500 text-white"}`}>{step === "DETAILS" ? "1" : <CheckCircle2 size={17} />}</span>
            <span className={step === "DETAILS" ? "text-white" : "text-[#f4ecdc]/55"}>Thông tin nhận hàng</span><span className="h-px flex-1 bg-white/15" />
            <span className={`grid h-8 w-8 place-items-center rounded-full ${step === "CONFIRM" ? "bg-[#ff5c39] text-white" : "bg-white/10 text-white/45"}`}>2</span><span className={step === "CONFIRM" ? "text-white" : "text-[#f4ecdc]/45"}>Xác nhận</span>
          </div>
          {step === "DETAILS" ? (
            <div className="space-y-5">
              <div><h1 className="text-4xl leading-tight sm:text-5xl" style={{ fontFamily: SERIF }}>Thông tin nhận hàng</h1><p className="mt-2 text-sm text-[#f4ecdc]/55">Nội dung số sẽ được gửi tới email này sau khi thanh toán thành công.</p></div>
              <label className="block"><span className="mb-2 flex items-center gap-2 text-sm font-semibold"><UserRound size={16} /> Tên người nhận</span><input className="h-12 w-full rounded-md border border-white/15 bg-white/10 px-4 outline-none focus:border-[#ff5c39]" maxLength={100} onChange={(event) => setName(event.target.value)} value={name} /></label>
              <label className="block"><span className="mb-2 flex items-center gap-2 text-sm font-semibold"><Mail size={16} /> Email nhận hàng</span><input autoComplete="email" className="h-12 w-full rounded-md border border-white/15 bg-white/10 px-4 outline-none focus:border-[#ff5c39]" inputMode="email" maxLength={100} onChange={(event) => setEmail(event.target.value)} type="email" value={email} /></label>
              <label className="block"><span className="mb-2 block text-sm font-semibold">Ghi chú <span className="font-normal text-white/40">(không bắt buộc)</span></span><textarea className="min-h-24 w-full rounded-md border border-white/15 bg-white/10 px-4 py-3 outline-none focus:border-[#ff5c39]" maxLength={500} onChange={(event) => setNote(event.target.value)} value={note} /></label>
              {error ? <p className="flex items-center gap-2 text-sm font-semibold text-[#ff8f78]"><AlertCircle size={16} /> {error}</p> : null}
              <button className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-[#ff5c39] font-bold text-white transition hover:bg-[#ff7659]" onClick={continueToConfirm} type="button">Tiếp tục xác nhận <ArrowRight size={17} /></button>
            </div>
          ) : (
            <div className="space-y-6">
              <div><h1 className="text-4xl leading-tight sm:text-5xl" style={{ fontFamily: SERIF }}>Kiểm tra đơn hàng</h1><p className="mt-2 text-sm text-[#f4ecdc]/55">Hãy kiểm tra kỹ trước khi tạo mã QR thanh toán.</p></div>
              <dl className="divide-y divide-white/10 rounded-lg border border-white/15 bg-white/[0.06] px-5">
                <div className="py-4"><dt className="text-xs uppercase text-white/45">Sản phẩm</dt><dd className="mt-1 text-lg font-semibold">{product.name}</dd></div>
                {warranty ? <div className="py-4"><dt className="flex items-center gap-2 text-xs uppercase text-white/45"><ShieldCheck size={14} /> Bảo hành</dt><dd className="mt-1 font-semibold">{warranty}</dd></div> : null}
                <div className="py-4"><dt className="text-xs uppercase text-white/45">Email nhận hàng</dt><dd className="mt-1 font-semibold">{email}</dd></div>
                <div className="py-4"><dt className="text-xs uppercase text-white/45">Số tiền thanh toán</dt><dd className="mt-1 text-3xl font-bold text-[#ff8a70]">{formatCurrency(product.sell_price)}</dd></div>
              </dl>
              {error ? <p className="flex items-center gap-2 text-sm font-semibold text-[#ff8f78]"><AlertCircle size={16} /> {error}</p> : null}
              <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
                <button className="h-12 rounded-md border border-white/20 px-5 font-semibold hover:bg-white/10" disabled={submitting} onClick={() => setStep("DETAILS")} type="button">Sửa thông tin</button>
                <button aria-busy={submitting} className="flex h-12 items-center justify-center gap-2 rounded-md bg-[#ff5c39] px-6 font-bold text-white transition hover:bg-[#ff7659] disabled:opacity-60" disabled={submitting} onClick={createOrder} type="button">{submitting ? <InlineLoader label="Đang tạo mã QR" /> : <CheckCircle2 size={18} />}{submitting ? "Đang tạo mã QR..." : "Xác nhận và tạo mã QR"}</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
