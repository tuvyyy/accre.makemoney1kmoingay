"use client";

import { AlertCircle, ArrowLeft, ArrowRight, ArrowUpRight, CheckCircle2, ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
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

type CheckoutCustomer = { name: string | null; email: string | null };

export function CheckoutForm({
  product,
  disabledReason,
  customer = null,
  supportHref,
}: {
  product: Product;
  disabledReason?: string;
  /** Signed-in customer: their account fills in the recipient fields. */
  customer?: CheckoutCustomer | null;
  /** Zalo link for the "P.S." help line at the foot of the form. */
  supportHref?: string;
}) {
  const router = useRouter();
  const [step, setStep] = useState<"DETAILS" | "CONFIRM">("DETAILS");
  const [name, setName] = useState(customer?.name?.trim() ?? "");
  const [email, setEmail] = useState(customer?.email?.trim() ?? "");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [touched, setTouched] = useState({ name: false, email: false });
  const nameInput = useRef<HTMLInputElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const nameValid = name.trim().length >= 2;
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const nameState = touched.name ? nameValid ? "valid" : "invalid" : undefined;
  const emailState = touched.email ? emailValid ? "valid" : "invalid" : undefined;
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
    setTouched({ name: true, email: true });
    if (!nameValid) { nameInput.current?.focus(); return; }
    if (!emailValid) { emailInput.current?.focus(); return; }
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
      <div className={styles.formTop}>
        <Link className={styles.backLink} href={`/product/${product.slug}`}><ArrowLeft size={16} /> Quay lại sản phẩm</Link>
        {disabledReason ? null : (
          <div className={styles.steps}>
            <span className={`${styles.stepNumber} ${step === "DETAILS" ? styles.stepNumberActive : styles.stepNumberDone}`}>{step === "DETAILS" ? "I" : <CheckCircle2 size={15} />}</span>
            <span className={`${styles.stepLabel} ${step === "DETAILS" ? styles.stepLabelActive : ""}`}>Thông tin</span><span className={styles.stepLine} />
            <span className={`${styles.stepNumber} ${step === "CONFIRM" ? styles.stepNumberActive : ""}`}>II</span><span className={`${styles.stepLabel} ${step === "CONFIRM" ? styles.stepLabelActive : ""}`}>Xác nhận</span>
          </div>
        )}
      </div>
      {disabledReason ? (
        <div className={styles.unavailable}><AlertCircle className={styles.unavailableIcon} size={42} /><h1 className={styles.title} style={{ fontFamily: SERIF }}>Chưa thể tạo đơn</h1><p className={styles.subtitle}>{disabledReason}</p></div>
      ) : (
        <div>
          {step === "DETAILS" ? (
            <div>
              <h1 className={styles.title} style={{ fontFamily: SERIF }}>Thông tin nhận hàng</h1>
              <span aria-hidden="true" className={styles.flourish}><i /><b>✦</b><i /></span>
              <div className={styles.fields}>
                <div>
                  <label htmlFor="checkout-name" className={styles.fieldLabel}>Tên hoặc SĐT người nhận</label>
                  <div className={styles.validatedField} data-state={nameState}>
                    <input ref={nameInput} id="checkout-name" autoComplete="name" placeholder="Nguyễn Văn A hoặc 09xx xxx xxx" className={styles.input} maxLength={100} aria-invalid={nameState === "invalid"} aria-describedby={nameState === "invalid" ? "checkout-name-error" : undefined} onBlur={() => setTouched(value => ({ ...value, name: true }))} onChange={(event) => setName(event.target.value)} value={name} />
                    {nameState && (nameValid ? <CheckCircle2 className={styles.fieldCheck} size={18} aria-hidden="true" /> : <AlertCircle className={styles.fieldAlert} size={18} aria-hidden="true" />)}
                  </div>
                  {nameState === "invalid" && <p id="checkout-name-error" className={styles.fieldError} role="alert">Nhập tên hoặc số điện thoại người nhận.</p>}
                </div>
                <div>
                  <label htmlFor="checkout-email" className={styles.fieldLabel}>Email nhận hàng</label>
                  <div className={styles.validatedField} data-state={emailState}>
                    <input ref={emailInput} id="checkout-email" autoComplete="email" placeholder="ten@gmail.com" className={styles.input} inputMode="email" maxLength={100} aria-invalid={emailState === "invalid"} aria-describedby={`checkout-email-help${emailState === "invalid" ? " checkout-email-error" : ""}`} onBlur={() => setTouched(value => ({ ...value, email: true }))} onChange={(event) => setEmail(event.target.value)} type="email" value={email} />
                    {emailState && (emailValid ? <CheckCircle2 className={styles.fieldCheck} size={18} aria-hidden="true" /> : <AlertCircle className={styles.fieldAlert} size={18} aria-hidden="true" />)}
                  </div>
                  {emailState === "invalid" && <p id="checkout-email-error" className={styles.fieldError} role="alert">{email.trim() ? "Email chưa đúng định dạng, ví dụ ten@gmail.com." : "Vui lòng nhập email nhận hàng."}</p>}
                  <p id="checkout-email-help" className={styles.fieldHelp}>Shop cấp quyền vào đúng email này, kiểm tra kỹ nhé.</p>
                </div>
                <label><span className={styles.fieldLabel}>Ghi chú <span className={styles.optional}>(không bắt buộc)</span></span><textarea className={styles.textarea} maxLength={500} placeholder="Lời nhắn cho shop, nếu có..." onChange={(event) => setNote(event.target.value)} value={note} /></label>
                {error ? <p className={styles.error}><AlertCircle size={16} /> {error}</p> : null}
                <button className={styles.primaryButton} onClick={continueToConfirm} type="button">Tiếp tục xác nhận <ArrowRight size={17} /></button>
              </div>
            </div>
          ) : (
            <div>
              <h1 className={styles.title} style={{ fontFamily: SERIF }}>Kiểm tra đơn hàng</h1>
              <span aria-hidden="true" className={styles.flourish}><i /><b>✦</b><i /></span>
              <dl className={styles.confirmList}>
                <div className={styles.definition}><dt className={styles.definitionLabel}>Sản phẩm</dt><dd className={styles.definitionValue}>{product.name}</dd></div>
                {warranty ? <div className={styles.definition}><dt className={styles.definitionLabel}><ShieldCheck size={14} /> Bảo hành</dt><dd className={styles.definitionValue}>{warranty}</dd></div> : null}
                <div className={styles.definition}><dt className={styles.definitionLabel}>Email được cấp quyền</dt><dd className={styles.definitionValue}>{email}</dd></div>
                <div className={styles.definition}>
                  <dt className={styles.definitionLabel}>Giá sản phẩm</dt>
                  <dd className={styles.definitionValue}>{formatCurrency(voucherPreview?.subtotal ?? product.sell_price)}</dd>
                  {voucherPreview ? <div className={styles.discountRow}><span>{voucherPreview.code}</span><strong>-{formatCurrency(voucherPreview.discount_amount)}</strong></div> : null}
                  <div className={styles.totalRow}><span className={styles.totalLabel}>Thanh toán</span><strong className={styles.totalPrice}>{formatCurrency(voucherPreview?.final_amount ?? product.sell_price)}</strong></div>
                </div>
              </dl>
              <div className={styles.voucherBox}>
                <label className={styles.fieldLabel}>Mã giảm giá</label>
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
      {supportHref ? (
        <p className={styles.postscript}>
          <b>P.S.</b>
          Cần giúp đỡ?
          <span className={styles.postscriptLinks}>
            <a className={styles.postscriptLink} href={supportHref} rel="noopener noreferrer" target="_blank">Nhắn Zalo Admin <ArrowUpRight aria-hidden="true" size={13} /></a>
            <Link className={styles.postscriptLink} href="/#lookup">Tra cứu đơn hàng</Link>
          </span>
        </p>
      ) : null}
      </div>
    </div>
  );
}
