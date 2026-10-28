"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff, ArrowLeft, ArrowRight, ArrowUpRight, Check, LoaderCircle } from "lucide-react";
import { preauthCsrfHeader } from "@/lib/client/csrf";
import { useRegistrationAvailability, type AvailabilityStatus } from "@/lib/client/use-registration-availability";
import { OtpPreviewBanner } from "@/components/otp/OtpMaintenance";
import { VintageFrame } from "@/components/vintage/VintageFrame";
import { AuthErrorDialog } from "./AuthErrorDialog";
import styles from "./minimal-customer-auth.module.css";

type AuthConfig = {
  otpPortal: boolean;
  maintenancePreview?: boolean;
  emailPreview?: boolean;
  approvalRequired?: boolean;
};
type RegistrationStage = "contact" | "password" | "verify" | "success";

export function MinimalCustomerAuth(config: AuthConfig) {
  const register = usePathname() === "/register";

  return (
    <main className={styles.viewport}>
      <VintageFrame className={styles.authFrame} />
      <div className={styles.editorial}>
        <div className={styles.story}>
          <Link href="/login" className={styles.brand} aria-label="acc re · Đăng nhập">
            <span className={styles.brandMark} aria-hidden="true">ar<span>.</span></span>
            <span className={styles.brandName}>acc re<span>.</span></span>
          </Link>
          <div className={styles.storyCopy}>
            <p className={styles.eyebrow}><span /> KHÔNG GIAN KẾT NỐI CỦA BẠN</p>
            <h2 className={styles.headline}><span>Một tài khoản.</span><em>Mọi kết nối.</em></h2>
            <p className={styles.storyDescription}>
              Một nơi thân quen, cho mọi lần trở lại.<br />
              Truy cập tài khoản và nhận mã OTP của bạn.
            </p>
            <div className={styles.signature} aria-hidden="true"><span /><span>ar.</span><span /></div>
          </div>
          <a href="https://zalo.me/0368878419" target="_blank" rel="noopener noreferrer" className={styles.support} aria-label="Liên hệ shop qua Zalo">
            <span>Cần một chút trợ giúp?</span><span>Chat với shop <ArrowUpRight size={16} /></span>
          </a>
          <span className={styles.watermark} aria-hidden="true">ar.</span>
        </div>
        <section className={styles.card} aria-label={register ? "Tạo tài khoản" : "Đăng nhập"}>
          <nav className={styles.tabs} aria-label="Tài khoản">
            <span className={styles.tabIndicator} data-register={register} aria-hidden="true" />
            <Link href="/login" scroll={false} aria-current={!register ? "page" : undefined}>Đăng nhập</Link>
            <Link href="/register" scroll={false} aria-current={register ? "page" : undefined}>Tạo tài khoản</Link>
          </nav>
          <CustomerAuthForm key={register ? "register" : "login"} register={register} {...config} />
        </section>
      </div>
      <div className={styles.pageNote} aria-hidden="true"><span>ACC RE</span><span>CHĂM CHÚT TỪNG KẾT NỐI</span></div>
    </main>
  );
}

function CustomerAuthForm({ register, otpPortal, maintenancePreview = false, emailPreview = false, approvalRequired = true }: AuthConfig & { register: boolean }) {
  const [stage, setStage] = useState<RegistrationStage>("contact");
  const [draft, setDraft] = useState({ name: "", contact: "", email: "", password: "", confirm: "", agree: false, remember: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [awaitingApproval, setAwaitingApproval] = useState(approvalRequired);
  const [retryAfter, setRetryAfter] = useState(0);
  const [notice, setNotice] = useState("");
  const [contactTouched, setContactTouched] = useState(false);
  const requestController = useRef<AbortController | null>(null);
  const firstField = useRef<HTMLInputElement>(null);
  const pending = stage === "verify";
  const success = stage === "success";
  const availability = useRegistrationAvailability({
    active: register && stage === "contact", phone: otpPortal ? draft.contact : "", email: otpPortal ? draft.email : draft.contact,
  });
  const contactStatus = otpPortal ? availability.phoneStatus : availability.emailStatus;
  const contactInvalid = otpPortal ? !availability.validPhone : !availability.validEmail;
  const canContinue = availability.ready && availability.validEmail
    && (!otpPortal || availability.validPhone)
    && (otpPortal ? availability.phoneStatus === "available" && availability.emailStatus === "available" : availability.emailStatus === "available" && draft.name.trim().length >= 2);

  useEffect(() => () => requestController.current?.abort(), []);
  useEffect(() => {
    if (stage !== "contact") firstField.current?.focus({ preventScroll: true });
  }, [stage]);
  useEffect(() => {
    if (retryAfter <= 0) return;
    const timer = setTimeout(() => setRetryAfter(value => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [retryAfter]);

  function showError(error: unknown) {
    if (error instanceof Error && error.name === "AbortError") return;
    setError(error instanceof Error ? error.message : "Lỗi kết nối. Vui lòng thử lại.");
  }

  async function post(url: string, body: unknown) {
    requestController.current?.abort();
    const controller = new AbortController();
    requestController.current = controller;
    const payload = JSON.stringify(body);
    let response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...(await preauthCsrfHeader(controller.signal)) },
      body: payload, signal: controller.signal,
    });
    if (response.status === 403 && !controller.signal.aborted) {
      response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", ...(await preauthCsrfHeader(controller.signal, true)) },
        body: payload, signal: controller.signal,
      });
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 429) setRetryAfter(Number(response.headers.get("retry-after")) || 60);
      throw new Error(result.message || (response.status === 403 ? "Phiên thao tác đã hết hạn. Vui lòng tải lại trang rồi thử lại." : "Chưa thể xử lý. Vui lòng thử lại sau."));
    }
    return result;
  }

  async function sendCode() {
    const result = await post("/api/auth/register/email-code", { phone: draft.contact, email: draft.email.trim() });
    setRetryAfter(result.retryAfter || 60);
    setNotice("Mã có hiệu lực 10 phút. Kiểm tra cả thư rác nếu chưa thấy email.");
    setStage("verify");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (register && stage === "contact") {
      if (!canContinue) return;
      setBusy(true);
      try {
        const available = await availability.check();
        if (!available) { setError("Chưa kiểm tra được SĐT/email. Vui lòng thử lại trước khi tiếp tục."); return; }
        if (available.email !== true || (otpPortal && available.phone !== true)) return;
        setStage("password");
      } finally { setBusy(false); }
      return;
    }
    if (register && !pending && draft.password !== draft.confirm) {
      setError("Mật khẩu xác nhận chưa khớp. Vui lòng nhập lại cho giống mật khẩu ở trên.");
      return;
    }
    const code = pending ? String(new FormData(event.currentTarget).get("code") || "") : "";
    setBusy(true);
    try {
      if (register && otpPortal && !pending) { await sendCode(); return; }
      const result = await post(`/api/auth/${register ? "register" : "login"}`, {
        ...(!otpPortal && register ? { name: draft.name } : {}),
        ...(otpPortal ? { phone: draft.contact } : { email: draft.contact }),
        ...(pending ? { email: draft.email.trim(), code } : {}),
        password: draft.password, rememberMe: draft.remember,
      });
      if (register) { setAwaitingApproval(result.pendingApproval === true); setStage("success"); }
      else window.location.replace(otpPortal ? "/otp" : "/");
    } catch (error) { showError(error); }
    finally { setBusy(false); }
  }

  async function resend() {
    if (busy || retryAfter > 0) return;
    setBusy(true);
    try { await sendCode(); } catch (error) { showError(error); }
    finally { setBusy(false); }
  }

  const activeStep = stage === "contact" ? 0 : stage === "password" ? 1 : 2;
  const title = success ? "Đăng ký thành công." : pending ? "Kiểm tra email nhé." : register
    ? stage === "password" ? "Bảo vệ tài khoản." : "Tạo kết nối mới."
    : "Chào mừng trở lại.";
  const description = success ? awaitingApproval ? "Tài khoản đang chờ shop xác nhận." : "Tài khoản của bạn đã được tạo."
    : pending ? `Nhập mã 6 chữ số đã gửi đến ${draft.email}.`
    : register ? stage === "password" ? "Chọn mật khẩu từ 12 ký tự để tiếp tục." : "Bắt đầu bằng thông tin liên hệ của bạn."
    : "Đăng nhập để tiếp tục lấy OTP.";

  return (
    <div className={styles.formSurface}>
      <div className={styles.flow} data-stage={register ? stage : "login"}>
        <header className={styles.header}>
          <p className={styles.formEyebrow}>{register ? "MỘT KHỞI ĐẦU MỚI" : "RẤT VUI ĐƯỢC GẶP LẠI BẠN"}</p>
          <h1 className={styles.heading}>{title}</h1>
          <p className={styles.description}>{description}</p>
        </header>
        {register && (
          <ol className={styles.steps} aria-label="Tiến trình đăng ký">
            {(otpPortal ? ["Liên hệ", "Mật khẩu", "Xác thực"] : ["Liên hệ", "Mật khẩu"]).map((label, index) => (
              <li key={label} aria-current={!success && activeStep === index ? "step" : undefined} data-complete={success || activeStep > index}>
                <span>{success || activeStep > index ? <Check size={12} /> : index + 1}</span>{label}
              </li>
            ))}
          </ol>
        )}
        {maintenancePreview && <OtpPreviewBanner />}
        {success ? (
          <div role="status" className={styles.successState}>
            <span className={styles.stateIcon} aria-hidden="true"><Check size={25} /></span>
            <p className={styles.success}>{awaitingApproval ? "Shop cần duyệt tài khoản trước khi bạn có thể đăng nhập."
              : "Bạn có thể đăng nhập ngay bằng tài khoản vừa tạo."}</p>
            <Link href="/login" scroll={false} className={styles.action}>Về đăng nhập <ArrowRight size={18} /></Link>
          </div>
        ) : (
          <form onSubmit={submit} className={styles.form} aria-busy={busy} key={stage}>
            <fieldset disabled={busy} className={styles.fields}>
              {pending ? (
                <label className={styles.label}>Mã xác thực email
                  <input ref={firstField} name="code" type="text" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6}
                    autoComplete="one-time-code" required className={`${styles.input} ${styles.codeInput}`} placeholder="000000" />
                </label>
              ) : register && stage === "password" ? (
                <>
                  <div className={styles.passwordRow}>
                    <PasswordField inputRef={firstField} value={draft.password} show={showPassword} onShow={() => setShowPassword(value => !value)}
                      onChange={password => setDraft(value => ({ ...value, password }))} register />
                    <label className={styles.label}>Xác nhận mật khẩu
                      <input name="confirm" type="password" minLength={12} maxLength={128} required autoComplete="new-password"
                        className={styles.input} placeholder="Nhập lại" value={draft.confirm} onChange={event => setDraft(value => ({ ...value, confirm: event.target.value }))} />
                    </label>
                  </div>
                  <label className={styles.checkbox}>
                    <input type="checkbox" name="agree" required checked={draft.agree} onChange={event => setDraft(value => ({ ...value, agree: event.target.checked }))} />
                    Tôi đồng ý với điều khoản sử dụng của shop.
                  </label>
                </>
              ) : (
                <>
                  {register && !otpPortal && <label className={styles.label}>Họ và tên
                    <input name="name" required minLength={2} maxLength={100} autoComplete="name" className={styles.input} placeholder="Tên của bạn"
                      value={draft.name} onChange={event => setDraft(value => ({ ...value, name: event.target.value }))} />
                  </label>}
                  <div className={styles.fieldGroup}>
                  <label className={styles.label}>{otpPortal ? "Số điện thoại Zalo" : "Email"}
                    <input name="contact" type={otpPortal ? "tel" : "email"} required maxLength={otpPortal ? 20 : 255}
                      autoComplete={register ? otpPortal ? "tel" : "email" : "username"} className={styles.input} placeholder={otpPortal ? "Nhập SĐT Zalo" : "Nhập email"}
                      aria-invalid={register && (contactStatus === "duplicate" || (contactTouched && contactInvalid))}
                      aria-describedby={register ? "contact-availability" : undefined}
                      onBlur={() => { if (register) { setContactTouched(true); if (contactStatus === "error") void availability.check(); } }}
                      value={draft.contact} onChange={event => setDraft(value => ({ ...value, contact: event.target.value }))} />
                  </label>
                  {register && <AvailabilityFeedback id="contact-availability" status={contactStatus} label={otpPortal ? "SĐT" : "Email"}
                    invalid={contactTouched && Boolean(draft.contact.trim()) && contactInvalid} />}
                  </div>
                  {register && otpPortal && <div className={styles.fieldGroup}><label className={styles.label}>Email nhận mã xác thực
                    <input name="email" type="email" autoComplete="email" required maxLength={254} className={styles.input} placeholder="Email của bạn"
                      aria-invalid={availability.emailStatus === "duplicate"} aria-describedby="email-availability"
                      onBlur={() => { if (availability.emailStatus === "error") void availability.check(); }}
                      value={draft.email} onChange={event => setDraft(value => ({ ...value, email: event.target.value }))} />
                  </label><AvailabilityFeedback id="email-availability" status={availability.emailStatus} label="Email" /></div>}
                  {!register && <>
                    <PasswordField value={draft.password} show={showPassword} onShow={() => setShowPassword(value => !value)}
                      onChange={password => setDraft(value => ({ ...value, password }))} />
                    <label className={styles.checkbox}>
                      <input type="checkbox" name="remember" checked={draft.remember} onChange={event => setDraft(value => ({ ...value, remember: event.target.checked }))} />
                      Ghi nhớ đăng nhập trong 30 ngày
                    </label>
                  </>}
                </>
              )}
            </fieldset>
            {pending && <p role="status" className={styles.notice}>{notice}</p>}
            {emailPreview && register && stage === "password" && <p className={styles.notice}>Bản thử: mã gửi vào hộp thư giả.</p>}
            {register && stage === "contact" && availability.failed && <p role="alert" className={styles.availabilityError}>
              Chưa kiểm tra được thông tin. <button type="button" className={styles.link} onClick={() => { void availability.check(); }}>Thử lại</button>
            </p>}
            <button disabled={busy || (register && stage === "contact" && !canContinue)} className={styles.action}>
              <span>{busy ? "Đang xử lý…" : !register ? "Đăng nhập" : pending ? "Xác thực và đăng ký" : stage === "contact" ? "Tiếp tục" : otpPortal ? "Nhận mã xác thực" : "Tạo tài khoản"}</span>
              {busy ? <LoaderCircle size={18} className={styles.spinner} /> : <ArrowRight size={18} />}
            </button>
            {register && stage !== "contact" && <div className={styles.codeActions}>
              <button type="button" disabled={busy} className={styles.textButton} onClick={() => { setStage("contact"); setNotice(""); }}><ArrowLeft size={15} /> Sửa thông tin</button>
              {pending && <button type="button" disabled={busy || retryAfter > 0} className={styles.textButton} onClick={resend}>
                {retryAfter > 0 ? `Gửi lại sau ${retryAfter}s` : "Gửi lại mã"}
              </button>}
            </div>}
          </form>
        )}
      </div>
      <footer className={styles.footer}>
        <p className={styles.switch}>{register ? "Đã có tài khoản? " : "Chưa có tài khoản? "}
          <Link href={register ? "/login" : "/register"} scroll={false} className={styles.link}>{register ? "Đăng nhập" : "Đăng ký ngay"}</Link>
        </p>
        <a className={styles.mobileSupport} href="https://zalo.me/0368878419" target="_blank" rel="noopener noreferrer">Liên hệ shop <ArrowUpRight size={14} /></a>
      </footer>
      <AuthErrorDialog error={error} onClose={() => setError("")} />
    </div>
  );
}

function AvailabilityFeedback({ id, status, label, invalid = false }: { id: string; status: AvailabilityStatus; label: string; invalid?: boolean }) {
  return <span id={id} className={styles.fieldFeedback} data-status={invalid ? "duplicate" : status} aria-live="polite">
    {invalid ? `${label} chưa đúng định dạng.` : status === "duplicate" ? <>{label} đã được đăng ký. <Link href="/login" scroll={false} className={styles.link}>Đăng nhập</Link></>
      : status === "checking" ? <><LoaderCircle size={13} className={styles.spinner} /> Đang kiểm tra…</>
      : status === "available" ? <><Check size={13} /> Có thể sử dụng</>
      : status === "error" ? "Chưa kiểm tra được thông tin." : null}
  </span>;
}

function PasswordField({ value, onChange, show, onShow, register = false, inputRef }: {
  value: string; onChange: (value: string) => void; show: boolean; onShow: () => void; register?: boolean; inputRef?: React.Ref<HTMLInputElement>;
}) {
  return <label className={styles.label}>Mật khẩu
    <span className={styles.passwordWrapper}>
      <input ref={inputRef} name="password" type={show ? "text" : "password"} minLength={register ? 12 : 1} maxLength={128} required
        autoComplete={register ? "new-password" : "current-password"} className={`${styles.input} ${styles.passwordInput}`}
        placeholder={register ? "12+ ký tự" : "Nhập mật khẩu"} value={value} onChange={event => onChange(event.target.value)} />
      <button type="button" className={styles.reveal} aria-label={show ? "Ẩn mật khẩu" : "Hiện mật khẩu"} onClick={onShow}>
        {show ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </span>
  </label>;
}
