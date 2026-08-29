"use client";

import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Mail, ShieldCheck, TicketPercent, UserRound, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Product } from "@/types";
import { preauthCsrfHeader } from "@/lib/client/csrf";
import { displayWarrantyPolicy } from "@/lib/warranty";
import { formatCurrency } from "@/lib/utils";
import { InlineLoader } from "@/components/loading/InlineLoader";
import { trackActivity } from "@/lib/tracking/client";
import styles from "@/components/shop/checkout.module.css";

const SERIF = "var(--font-vintage-heading)";

type VoucherPreview = {
  code: string;
  subtotal: number;
  discount_amount: number;
  final_amount: number;
};

export function CheckoutForm({ product, disabledReason }: { product: Product; disabledReason?: string }) {
  const router = useRouter();
  const [step, setStep] = useState<"DETAILS" | "CONFIRM">("DETAILS");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [voucherCode, setVoucherCode] = useState("");
  const [voucherPreview, setVoucherPreview] = useState<VoucherPreview | null>(null);
  const [voucherState, setVoucherState] = useState<"idle" | "validating" | "applied" | "error">("idle");
  const [voucherMessage, setVoucherMessage] = useState("");
  const warranty = displayWarrantyPolicy(product.warranty_policy);

  async function applyVoucher() {
    const code = voucherCode.trim();
    if (!code) {
      setVoucherState("error");
      setVoucherMessage("Vui lòng nhập mã giảm giá.");
      return;
    }
    setVoucherState("validating");
    setVoucherMessage("");
    try {
      const response = await fetch("/api/vouchers/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...await preauthCsrfHeader() },
        body: JSON.stringify({ code, product_slug: product.slug }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.message ?? "Không thể kiểm tra mã giảm giá");
      setVoucherPreview(payload.data as VoucherPreview);
      setVoucherCode(String(payload.data.code));
      setVoucherState("applied");
      setVoucherMessage("Đã áp dụng mã giảm giá.");
    } catch (caughtError) {
      setVoucherPreview(null);
      setVoucherState("error");
      setVoucherMessage(caughtError instanceof Error ? caughtError.message : "Không thể kiểm tra mã giảm giá.");
    }
  }

  function removeVoucher() {
    setVoucherCode("");
    setVoucherPreview(null);
    setVoucherState("idle");
    setVoucherMessage("");
  }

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
        body: JSON.stringify({
          product_slug: product.slug,
          customer_name: name.trim(),
          customer_contact: email.trim().toLowerCase(),
          customer_note: note.trim() || null,
          voucher_code: voucherPreview?.code ?? null,
        }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) {
        if (payload.error_code) {
          setVoucherPreview(null);
          setVoucherState("error");
          setVoucherMessage(payload.message ?? "Mã giảm giá không còn hiệu lực.");
        }
        throw new Error(payload.message ?? "Không thể tạo đơn hàng");
      }
      router.push(payload.data.payment_url);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Không thể tạo đơn hàng, vui lòng thử lại.");
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.paper}>
      <div className={styles.paperContent}>
      <Link className={styles.backLink} href={`/product/${product.slug}`}><ArrowLeft size={16} /> Quay lại sản phẩm</Link>
      {disabledReason ? (
        <div className={styles.unavailable}><AlertCircle className={styles.unavailableIcon} size={42} /><h1 className={styles.title} style={{ fontFamily: SERIF }}>Chưa thể tạo đơn</h1><p className={styles.subtitle}>{disabledReason}</p></div>
      ) : (
        <div>
          <div className={styles.steps}>
            <span className={`${styles.stepNumber} ${step === "DETAILS" ? styles.stepNumberActive : styles.stepNumberDone}`}>{step === "DETAILS" ? "1" : <CheckCircle2 size={16} />}</span>
            <span className={`${styles.stepLabel} ${step === "DETAILS" ? styles.stepLabelActive : ""}`}>Thông tin nhận hàng</span><span className={styles.stepLine} />
            <span className={`${styles.stepNumber} ${step === "CONFIRM" ? styles.stepNumberActive : ""}`}>2</span><span className={`${styles.stepLabel} ${step === "CONFIRM" ? styles.stepLabelActive : ""}`}>Xác nhận</span>
          </div>
          {step === "DETAILS" ? (
            <div>
              <p className={styles.eyebrow}>Phiếu nhận hàng số</p><h1 className={styles.title} style={{ fontFamily: SERIF }}>Thông tin nhận hàng</h1><p className={styles.subtitle}>Nội dung số sẽ được gửi tới email này sau khi thanh toán thành công.</p>
              <div className={styles.fields}>
                <label><span className={styles.fieldLabel}><UserRound size={16} /> Tên người nhận</span><input autoComplete="name" className={styles.input} maxLength={100} onChange={(event) => setName(event.target.value)} value={name} /></label>
                <label><span className={styles.fieldLabel}><Mail size={16} /> Email nhận hàng</span><input autoComplete="email" className={styles.input} inputMode="email" maxLength={100} onChange={(event) => setEmail(event.target.value)} type="email" value={email} /></label>
                <label><span className={styles.fieldLabel}>Ghi chú <span className={styles.optional}>(không bắt buộc)</span></span><textarea className={styles.textarea} maxLength={500} onChange={(event) => setNote(event.target.value)} value={note} /></label>
                {error ? <p className={styles.error}><AlertCircle size={16} /> {error}</p> : null}
                <button className={styles.primaryButton} onClick={continueToConfirm} type="button">Tiếp tục xác nhận <ArrowRight size={17} /></button>
              </div>
            </div>
          ) : (
            <div>
              <p className={styles.eyebrow}>Xác nhận trước thanh toán</p><h1 className={styles.title} style={{ fontFamily: SERIF }}>Kiểm tra đơn hàng</h1><p className={styles.subtitle}>Hãy kiểm tra kỹ trước khi tạo mã QR thanh toán.</p>
              <dl className={styles.confirmList}>
                <div className={styles.definition}><dt className={styles.definitionLabel}>Sản phẩm</dt><dd className={styles.definitionValue}>{product.name}</dd></div>
                {warranty ? <div className={styles.definition}><dt className={styles.definitionLabel}><ShieldCheck size={14} /> Bảo hành</dt><dd className={styles.definitionValue}>{warranty}</dd></div> : null}
                <div className={styles.definition}><dt className={styles.definitionLabel}>Email nhận hàng</dt><dd className={styles.definitionValue}>{email}</dd></div>
                <div className={styles.definition}>
                  <dt className={styles.definitionLabel}>Giá sản phẩm</dt>
                  <dd className={styles.definitionValue}>{formatCurrency(voucherPreview?.subtotal ?? product.sell_price)}</dd>
                  {voucherPreview ? <div className={styles.discountRow}><span>{voucherPreview.code}</span><strong>-{formatCurrency(voucherPreview.discount_amount)}</strong></div> : null}
                  <div className={styles.totalRow}><span className={styles.totalLabel}>Thanh toán</span><strong className={styles.totalPrice}>{formatCurrency(voucherPreview?.final_amount ?? product.sell_price)}</strong></div>
                </div>
              </dl>
              <div className={styles.voucherBox}>
                <label className={styles.fieldLabel}><TicketPercent size={15} />Mã giảm giá</label>
                <div className={styles.voucherRow}>
                  <input
                    className={styles.voucherInput}
                    disabled={voucherState === "validating" || voucherState === "applied"}
                    maxLength={64}
                    onChange={(event) => { setVoucherCode(event.target.value); setVoucherState("idle"); setVoucherMessage(""); }}
                    placeholder="Nhập mã..."
                    value={voucherCode}
                  />
                  {voucherState === "applied" ? (
                    <button aria-label="Bỏ mã giảm giá" className={styles.iconButton} onClick={removeVoucher} type="button"><X size={17} /></button>
                  ) : (
                    <button className={styles.voucherButton} disabled={voucherState === "validating"} onClick={() => void applyVoucher()} type="button">{voucherState === "validating" ? "Đang kiểm tra..." : "Áp dụng"}</button>
                  )}
                </div>
                {voucherMessage ? <p className={voucherState === "applied" ? styles.successMessage : styles.error}>{voucherMessage}{voucherState === "applied" && voucherPreview ? ` Giảm ${formatCurrency(voucherPreview.discount_amount)}.` : ""}</p> : null}
              </div>
              {error ? <p className={styles.error}><AlertCircle size={16} /> {error}</p> : null}
              <div className={styles.actions}>
                <button className={styles.secondaryButton} disabled={submitting} onClick={() => setStep("DETAILS")} type="button">Sửa thông tin</button>
                <button aria-busy={submitting} className={styles.primaryButton} disabled={submitting} onClick={createOrder} type="button">{submitting ? <InlineLoader label="Đang tạo mã QR" /> : <CheckCircle2 size={18} />}{submitting ? "Đang tạo mã QR..." : "Xác nhận và tạo mã QR"}</button>
              </div>
            </div>
          )}
        </div>
      )}
      </div>
    </div>
  );
}
