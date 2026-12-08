"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { Eye, EyeOff, ArrowLeft, ArrowRight, Check, LoaderCircle, ArrowUpRight, Mail, LockKeyhole } from "lucide-react";
import { AccReMark } from "@/components/brand/AccReLogo";
import { preauthCsrfHeader } from "@/lib/client/csrf";
import { authFeedback } from "@/lib/client/auth-feedback";
import { useRegistrationAvailability, type AvailabilityStatus } from "@/lib/client/use-registration-availability";
import { OtpPreviewBanner } from "@/components/otp/OtpMaintenance";
import { VintageFrame } from "@/components/vintage/VintageFrame";
import headerStyles from "@/components/vintage/vintage-header.module.css";
import { AuthErrorDialog } from "./AuthErrorDialog";
import { BotanicalMotion } from "./BotanicalMotion";
import styles from "./minimal-customer-auth.module.css";

type AuthConfig = {
  otpPortal: boolean;
  maintenancePreview?: boolean;
  emailPreview?: boolean;
  approvalRequired?: boolean;
};
type RegistrationStage = "contact" | "password" | "verify" | "success";
type FieldAvailabilityStatus = AvailabilityStatus | "invalid";
// Enable the form only after its client handlers attach. POST also keeps the
// browser's native fallback from placing credentials in the address bar.
const subscribeToHydration = () => () => undefined;
const clientReady = () => true;
const serverReady = () => false;

export function MinimalCustomerAuth(config: AuthConfig) {
  const register = usePathname() === "/register";
  const [entranceComplete, setEntranceComplete] = useState(false);
  const [motionPaused, setMotionPaused] = useState(false);

  useEffect(() => {
    const finish = () => setEntranceComplete(true);
    const restore = (event: PageTransitionEvent) => { if (event.persisted) finish(); };
    const timer = window.setTimeout(finish, 1500);
    const updateVisibility = () => setMotionPaused(document.hidden);
    updateVisibility();
    document.addEventListener("visibilitychange", updateVisibility);
    window.addEventListener("pageshow", restore);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", updateVisibility);
      window.removeEventListener("pageshow", restore);
    };
  }, []);

  return (
    <main className={styles.viewport} data-page={register ? "register" : "login"}
      data-entrance={entranceComplete ? "complete" : "running"} data-motion-paused={motionPaused}
      onFocusCapture={() => setEntranceComplete(true)} onPointerDown={() => setEntranceComplete(true)}>
      <VintageFrame className={styles.authFrame} />
      <BotanicalMotion paused={motionPaused} />
      <header className={styles.topbar}>
        <Link href="/" className={styles.brand} aria-label="AccRe — Trang chủ">
          <AccReMark className={styles.brandLogo} />
          <span className={styles.brandCopy}>
            <span className={headerStyles.mark}>acc re<span>.</span></span>
          </span>
        </Link>
        <div className={styles.headerActions}>
          <Link href="/" className={styles.homeLink}>Về trang chủ <ArrowUpRight size={16} /></Link>
        </div>
      </header>
      <div className={styles.editorial}>
        <aside className={styles.story}>
          <p className={styles.eyebrow}><span /> ACCRE <span /></p>
          <h2 className={styles.headline}>
            <span className={styles.headlineLine}>{register ? "Một khởi đầu," : "Chào bạn,"}</span>
            <em className={styles.headlineLine}>{register ? "nhiều trải nghiệm." : "mừng bạn trở lại."}</em>
          </h2>
          <p className={styles.storyDescription}>{register ? "Tạo tài khoản để bắt đầu khám phá những sản phẩm số được chọn lọc tại AccRe." : "Tiếp tục khám phá và sử dụng những sản phẩm số được chọn lọc tại AccRe."}</p>
        </aside>
        <div className={styles.cardEntrance}>
          <section className={styles.card} aria-label={register ? "Tạo tài khoản" : "Đăng nhập"}>
          <DocumentCorners />
          <div className={styles.cardTopline}><span aria-hidden="true">✦</span> {register ? "ACCRE" : "ĐĂNG NHẬP ACCRE"} <span aria-hidden="true">✦</span></div>
          <CustomerAuthForm key={register ? "register" : "login"} register={register} {...config} />
          <div className={styles.cardFootnote} aria-hidden="true" />
        </section></div>
      </div>
      <footer className={styles.pageNote}><span>© {new Date().getFullYear()} AccRe</span><span>Tài khoản số. Trải nghiệm thật.</span></footer>
    </main>
  );
}

function DocumentCorners() {
  return <div className={styles.documentCorners} aria-hidden="true">
    {["tl", "tr", "br", "bl"].map(corner => <Image key={corner}
      src={`/vintage-frame/corner-${corner}.png`} alt="" width={158} height={162} unoptimized />)}
  </div>;
}

function CustomerAuthForm({ register, otpPortal, maintenancePreview = false, emailPreview = false, approvalRequired = true }: AuthConfig & { register: boolean }) {
  const hydrated = useSyncExternalStore(subscribeToHydration, clientReady, serverReady);
  const [stage, setStage] = useState<RegistrationStage>("contact");
  const [draft, setDraft] = useState({ name: "", contact: "", email: "", password: "", confirm: "", agree: false, remember: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [awaitingApproval, setAwaitingApproval] = useState(approvalRequired);
  const [retryAfter, setRetryAfter] = useState(0);
  const [notice, setNotice] = useState("");
  const [contactTouched, setContactTouched] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);
  const [loginDestination, setLoginDestination] = useState<string | null>(null);
  const [credentialsRejected, setCredentialsRejected] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({ contact: "", password: "" });
  // React state updates can be batched: acquire synchronously before awaiting.
  const submissionLock = useRef(false);
  const requestController = useRef<AbortController | null>(null);
  const firstField = useRef<HTMLInputElement>(null);
  const previousRenderedStage = useRef<RegistrationStage>(stage);
  const pending = stage === "verify";
  const success = stage === "success";
  const availability = useRegistrationAvailability({
    active: register && stage === "contact", phone: otpPortal ? draft.contact : "", email: otpPortal ? draft.email : draft.contact,
  });
  const contactStatus = otpPortal ? availability.phoneStatus : availability.emailStatus;
  const contactInvalid = otpPortal ? !availability.validPhone : !availability.validEmail;
  const contactFeedback: FieldAvailabilityStatus = contactTouched && Boolean(draft.contact.trim()) && contactInvalid ? "invalid" : contactStatus;
  const emailFeedback: FieldAvailabilityStatus = emailTouched && Boolean(draft.email.trim()) && !availability.validEmail ? "invalid" : availability.emailStatus;
  const canContinue = availability.ready && availability.validEmail
    && (!otpPortal || availability.validPhone)
    && (otpPortal ? availability.phoneStatus === "available" && availability.emailStatus === "available" : availability.emailStatus === "available" && draft.name.trim().length >= 2);

  useEffect(() => () => requestController.current?.abort(), []);
  useEffect(() => {
    if (!loginDestination) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => window.location.replace(loginDestination), reduced ? 0 : 220);
    const cancel = () => window.clearTimeout(timer);
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setLoginDestination(null);
      setBusy(false);
      submissionLock.current = false;
    };
    window.addEventListener("pagehide", cancel);
    window.addEventListener("pageshow", restore);
    return () => {
      cancel();
      window.removeEventListener("pagehide", cancel);
      window.removeEventListener("pageshow", restore);
    };
  }, [loginDestination]);
  useEffect(() => {
    if (register && (stage !== "contact" || previousRenderedStage.current !== stage)) firstField.current?.focus({ preventScroll: true });
    previousRenderedStage.current = stage;
  }, [register, stage]);
  useEffect(() => {
    if (retryAfter <= 0) return;
    const timer = setTimeout(() => setRetryAfter(value => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [retryAfter]);

  function showError(error: unknown) {
    if (error instanceof Error && error.name === "AbortError") return;
    setCredentialsRejected(!register && error instanceof Error && "status" in error && error.status === 401);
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
      throw Object.assign(new Error(result.message || (response.status === 403 ? "Phiên thao tác đã hết hạn. Vui lòng tải lại trang rồi thử lại." : "Chưa thể xử lý. Vui lòng thử lại sau.")), { status: response.status });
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
    if (busy || submissionLock.current || loginDestination) return;
    // Password managers can update native inputs without React change events.
    // Capture the displayed login values before busy-state rendering or awaits.
    const values = new FormData(event.currentTarget);
    const contact = register ? draft.contact : String(values.get("contact") || "");
    const password = register ? draft.password : String(values.get("password") || "");
    const rememberMe = register ? draft.remember : values.get("remember") === "on";
    if (register && stage === "contact") {
      if (!canContinue) return;
      submissionLock.current = true;
      setBusy(true);
      try {
        const available = await availability.check();
        if (!available) { setError("Chưa kiểm tra được SĐT/email. Vui lòng thử lại trước khi tiếp tục."); return; }
        if (available.email !== true || (otpPortal && available.phone !== true)) return;
        setStage("password");
      } finally { submissionLock.current = false; setBusy(false); }
      return;
    }
    if (register && !pending && draft.password !== draft.confirm) {
      setError("Mật khẩu xác nhận chưa khớp. Vui lòng nhập lại cho giống mật khẩu ở trên.");
      return;
    }
    const code = pending ? String(values.get("code") || "") : "";
    submissionLock.current = true;
    let authenticated = false;
    setError("");
    setCredentialsRejected(false);
    if (!register) setFieldErrors({ contact: "", password: "" });
    setBusy(true);
    try {
      if (register && otpPortal && !pending) { await sendCode(); return; }
      const result = await post(`/api/auth/${register ? "register" : "login"}`, {
        ...(!otpPortal && register ? { name: draft.name } : {}),
        ...(otpPortal ? { phone: contact } : { email: contact }),
        ...(pending ? { email: draft.email.trim(), code } : {}),
        password, rememberMe,
      });
      if (register) { setAwaitingApproval(result.pendingApproval === true); setStage("success"); }
      else {
        if (result.ok !== true) throw new Error("Chưa thể xác nhận đăng nhập. Vui lòng thử lại.");
        authenticated = true;
        setLoginDestination(result.redirectTo === "/" ? "/" : otpPortal ? "/otp" : "/");
      }
    } catch (error) { showError(error); }
    finally { if (!authenticated) submissionLock.current = false; setBusy(false); }
  }

  async function resend() {
    if (busy || retryAfter > 0) return;
    setBusy(true);
    try { await sendCode(); } catch (error) { showError(error); }
    finally { setBusy(false); }
  }

  const activeStep = stage === "contact" ? 0 : stage === "password" ? 1 : 2;
  const title = success ? "Đăng ký thành công" : pending ? "Xác thực email" : register
    ? stage === "password" ? "Đặt mật khẩu" : "Tạo tài khoản"
    : "Đăng nhập";
  const description = success ? (awaitingApproval ? "Tài khoản đang chờ duyệt." : "")
    : pending ? `Mã xác thực gửi đến ${draft.email}`
    : register ? stage === "password" ? "Chọn mật khẩu riêng cho không gian của bạn." : "Thông tin của bạn, khởi đầu cùng AccRe." : "";
  const totalSteps = otpPortal ? 3 : 2;
  const requiredMark = <span className={styles.required} aria-hidden="true">{"\u00a0*"}</span>;

  return (
    <div className={styles.formSurface}>
      <div className={styles.flow} data-stage={register ? stage : "login"}>
        <header key={register ? `heading-${stage}` : "login-heading"} className={styles.header} data-register-stage={register ? stage : undefined}>
          <p className={styles.formEyebrow}>{register ? "CÙNG BẮT ĐẦU" : "CHÀO MỪNG TRỞ LẠI"}</p>
          <h1 className={styles.heading}>{title}</h1>
          <p className={styles.description}>{description || (register ? "Tạo không gian riêng của bạn cùng AccRe." : "Đăng nhập để tiếp tục trải nghiệm của bạn.")}</p>
        </header>
        {register && (
          <ol className={styles.steps} aria-label="Tiến trình đăng ký"
            style={{ "--step-progress": success ? 1 : Math.min(activeStep, totalSteps - 1) / (totalSteps - 1) } as React.CSSProperties}>
            {(otpPortal ? ["Liên hệ", "Mật khẩu", "Xác thực"] : ["Liên hệ", "Mật khẩu"]).map((label, index) => (
              <li key={label} aria-current={!success && activeStep === index ? "step" : undefined} data-complete={success || activeStep > index}>
                <span>{success || activeStep > index ? <Check size={12} /> : index + 1}</span>{label}
              </li>
            ))}
          </ol>
        )}
        {register && <span className={styles.srOnly} role="status">{success ? title : `Bước ${Math.min(activeStep + 1, totalSteps)}/${totalSteps}: ${title}`}</span>}
        {maintenancePreview && <OtpPreviewBanner />}
        {success ? (
          <div role="status" className={styles.successState}>
            <span className={styles.stateIcon} aria-hidden="true"><Check size={25} /></span>
            <p className={styles.success}>{awaitingApproval ? "Shop cần duyệt tài khoản trước khi bạn có thể đăng nhập."
              : "Bạn có thể đăng nhập ngay bằng tài khoản vừa tạo."}</p>
            <Link href="/login" scroll={false} className={styles.action}>Về đăng nhập <ArrowRight size={18} /></Link>
          </div>
        ) : (
          <form method="post" onSubmit={submit} className={styles.form} aria-busy={busy} key={stage}
            data-register-stage={register ? stage : undefined}
            data-login-state={loginDestination ? "success" : busy ? "loading" : "idle"}
            onInput={register ? undefined : () => { setError(""); setCredentialsRejected(false); setFieldErrors({ contact: "", password: "" }); }}>
            <fieldset disabled={busy || !hydrated || Boolean(loginDestination)} className={styles.fields}>
              {pending ? (
                <label className={styles.label}>Mã xác thực email{requiredMark}
                  <input ref={firstField} name="code" type="text" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6}
                    autoComplete="one-time-code" required className={`${styles.input} ${styles.codeInput}`} placeholder="000000" />
                </label>
              ) : register && stage === "password" ? (
                <>
                  <div className={styles.passwordRow}>
                    <PasswordField inputRef={firstField} value={draft.password} show={showPassword} onShow={() => setShowPassword(value => !value)}
                      onChange={password => setDraft(value => ({ ...value, password }))} register />
                    <label className={styles.label}>Xác nhận mật khẩu{requiredMark}
                      <input name="confirm" type="password" minLength={12} maxLength={128} required autoComplete="new-password"
                        className={styles.input} placeholder="Nhập lại" value={draft.confirm} onChange={event => setDraft(value => ({ ...value, confirm: event.target.value }))} />
                    </label>
                  </div>
                  <label className={styles.checkbox}>
                    <input type="checkbox" name="agree" required checked={draft.agree} onChange={event => setDraft(value => ({ ...value, agree: event.target.checked }))} />
                    <span>Tôi đồng ý với điều khoản sử dụng của shop.{requiredMark}</span>
                  </label>
                </>
              ) : (
                <>
                  {register && !otpPortal && <label className={styles.label}>Họ và tên{requiredMark}
                    <input name="name" required minLength={2} maxLength={100} autoComplete="name" className={styles.input} placeholder="Tên của bạn"
                      value={draft.name} onChange={event => setDraft(value => ({ ...value, name: event.target.value }))} />
                  </label>}
                  <div className={styles.fieldGroup}>
                  <label className={styles.label}>{otpPortal ? register ? "Số điện thoại Zalo" : "SĐT hoặc email" : "Email"}{register && otpPortal && <span className={styles.labelNote} aria-hidden="true"> (shop sẽ hỗ trợ qua số này)</span>}{requiredMark}
                    <span className={styles.validatedInput}>
                    {!register && <Mail size={18} className={styles.inputLeadingIcon} aria-hidden="true" />}
                    <input ref={register ? firstField : undefined} name="contact" type={otpPortal ? register ? "tel" : "text" : "email"} required maxLength={otpPortal && register ? 20 : 255}
                      autoComplete={register ? otpPortal ? "tel" : "email" : "username"} className={`${styles.input} ${register ? styles.checkedInput : styles.contactInput}`} placeholder={otpPortal ? register ? "Nhập SĐT Zalo" : "Nhập SĐT hoặc email" : "Nhập email"}
                      data-availability={register ? contactFeedback : undefined}
                      aria-invalid={register ? contactFeedback === "duplicate" || contactFeedback === "invalid" : credentialsRejected || Boolean(fieldErrors.contact)}
                      aria-describedby={register ? "contact-availability" : credentialsRejected ? "login-password-feedback" : "login-contact-feedback"}
                      onInvalid={register ? undefined : () => setFieldErrors(value => ({ ...value, contact: otpPortal ? "Vui lòng nhập SĐT hoặc email." : "Vui lòng nhập email hợp lệ." }))}
                      onBlur={() => { if (register) { setContactTouched(true); if (contactStatus === "error") void availability.check(); } }}
                      value={register ? draft.contact : undefined} defaultValue={register ? undefined : draft.contact}
                      onChange={register ? event => setDraft(value => ({ ...value, contact: event.target.value })) : undefined} />
                    {register && <AvailabilityIndicator status={contactFeedback} />}
                    </span>
                  </label>
                  {register && <AvailabilityFeedback id="contact-availability" status={contactFeedback} label={otpPortal ? "SĐT" : "Email"} />}
                  {!register && <span id="login-contact-feedback" className={styles.loginFeedback} aria-live="polite">{fieldErrors.contact}</span>}
                  </div>
                  {register && otpPortal && <div className={styles.fieldGroup}><label className={styles.label}>Email nhận mã xác thực{requiredMark}
                    <span className={styles.validatedInput}>
                    <input name="email" type="email" autoComplete="email" required maxLength={254} className={`${styles.input} ${styles.checkedInput}`} placeholder="Email của bạn"
                      data-availability={emailFeedback}
                      aria-invalid={emailFeedback === "duplicate" || emailFeedback === "invalid"} aria-describedby="email-availability"
                      onBlur={() => { setEmailTouched(true); if (availability.emailStatus === "error") void availability.check(); }}
                      value={draft.email} onChange={event => setDraft(value => ({ ...value, email: event.target.value }))} />
                    <AvailabilityIndicator status={emailFeedback} />
                    </span>
                  </label><AvailabilityFeedback id="email-availability" status={emailFeedback} label="Email" /></div>}
                  {register && <p className={styles.switch}>
                    Đã có tài khoản? <Link href="/login" scroll={false} className={styles.link}>Đăng nhập</Link>
                  </p>}
                  {!register && <>
                    <PasswordField value={draft.password} show={showPassword} onShow={() => setShowPassword(value => !value)}
                      rejected={credentialsRejected || Boolean(fieldErrors.password)} error={fieldErrors.password || (error ? authFeedback(error).message : "")}
                      onInvalid={() => setFieldErrors(value => ({ ...value, password: "Vui lòng nhập mật khẩu." }))}
                      onChange={password => setDraft(value => ({ ...value, password }))} />
                    <div className={styles.metaRow}>
                      <label className={styles.checkbox}>
                        <input type="checkbox" name="remember" defaultChecked={draft.remember} />
                        Ghi nhớ tôi trong 30 ngày
                      </label>
                    </div>
                  </>}
                </>
              )}
            </fieldset>
            {pending && <p role="status" className={styles.notice}>{notice}</p>}
            {emailPreview && register && stage === "password" && <p className={styles.notice}>Bản thử: mã gửi vào hộp thư giả.</p>}
            {register && stage === "contact" && availability.failed && <p role="alert" className={styles.availabilityError}>
              Chưa kiểm tra được thông tin. <button type="button" className={styles.link} onClick={() => { void availability.check(); }}>Thử lại</button>
            </p>}
            <button disabled={!hydrated || busy || Boolean(loginDestination) || (register && stage === "contact" && !canContinue)} className={styles.action}>
              <span>{loginDestination ? "Đăng nhập thành công" : busy ? "Đang xử lý…" : !register ? "Đăng nhập" : pending ? "Xác thực và đăng ký" : stage === "contact" ? "Tiếp tục" : otpPortal ? "Nhận mã xác thực" : "Tạo tài khoản"}</span>
              {loginDestination ? <Check size={18} aria-hidden="true" /> : busy ? <LoaderCircle size={18} className={styles.spinner} aria-hidden="true" /> : <ArrowRight size={18} aria-hidden="true" />}
            </button>
            {!register && <span className={styles.srOnly} role="status">{loginDestination ? "Đăng nhập thành công. Đang chuyển trang." : busy ? "Đang xác thực tài khoản." : ""}</span>}
            {!register && <p className={styles.registerPrompt}>Bạn mới đến AccRe? <Link href="/register" scroll={false} className={styles.link}>Tạo tài khoản <ArrowUpRight size={14} /></Link></p>}
            {register && stage !== "contact" && <div className={styles.codeActions}>
              <button type="button" disabled={busy} className={styles.textButton} onClick={() => { setStage("contact"); setNotice(""); }}><ArrowLeft size={15} /> Sửa thông tin</button>
              {pending && <button type="button" disabled={busy || retryAfter > 0} className={styles.textButton} onClick={resend}>
                {retryAfter > 0 ? `Gửi lại sau ${retryAfter}s` : "Gửi lại mã"}
              </button>}
            </div>}
          </form>
        )}
      </div>
      <AuthErrorDialog error={register ? error : ""} onClose={() => setError("")} />
    </div>
  );
}

function AvailabilityIndicator({ status }: { status: FieldAvailabilityStatus }) {
  return <span className={styles.availabilityIcon} data-status={status} aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
      <circle className={styles.availabilityRing} cx="12" cy="12" r="8.5" />
      <path className={styles.availabilityMark} pathLength="1" d={status === "available" ? "M5 12.5 9.5 17 19 7" : "M7 7 17 17 M17 7 7 17"} />
    </svg>
  </span>;
}

function AvailabilityFeedback({ id, status, label }: { id: string; status: FieldAvailabilityStatus; label: string }) {
  const visible = status === "invalid" || status === "duplicate" || status === "error";
  return <span id={id} className={visible ? styles.fieldFeedback : styles.srOnly} data-status={status} aria-live="polite">
    {status === "invalid" ? `${label} chưa đúng định dạng.` : status === "duplicate" ? <>{label} đã được đăng ký. <Link href="/login" scroll={false} className={styles.link}>Đăng nhập</Link></>
      : status === "checking" ? `Đang kiểm tra ${label}.`
      : status === "available" ? `${label} hợp lệ.`
      : status === "error" ? "Chưa kiểm tra được thông tin." : null}
  </span>;
}

function PasswordField({ value, onChange, show, onShow, register = false, inputRef, error = "", rejected = false, onInvalid }: {
  value: string; onChange: (value: string) => void; show: boolean; onShow: () => void; register?: boolean; inputRef?: React.Ref<HTMLInputElement>;
  error?: string; rejected?: boolean; onInvalid?: () => void;
}) {
  return <label className={styles.label}>Mật khẩu<span className={styles.required} aria-hidden="true"> *</span>
    <span className={styles.passwordWrapper}>
      <LockKeyhole size={18} className={styles.inputLeadingIcon} aria-hidden="true" />
      <input ref={inputRef} name="password" type={show ? "text" : "password"} minLength={register ? 12 : 1} maxLength={128} required
        autoComplete={register ? "new-password" : "current-password"} className={`${styles.input} ${styles.passwordInput}`}
        placeholder={register ? "12+ ký tự" : "Nhập mật khẩu"}
        aria-invalid={!register && rejected}
        aria-label="Mật khẩu"
        aria-describedby={register ? undefined : "login-password-feedback"} onInvalid={onInvalid}
        value={register ? value : undefined} defaultValue={register ? undefined : value}
        onChange={register ? event => onChange(event.target.value) : undefined} />
      <button type="button" className={styles.reveal} aria-label={show ? "Ẩn mật khẩu" : "Hiện mật khẩu"} aria-pressed={show}
        onMouseDown={event => event.preventDefault()} onClick={onShow}>
        <span className={styles.toggleIcons} aria-hidden="true" data-visible={show}>
          <Eye size={18} /><EyeOff size={18} />
        </span>
      </button>
    </span>
    {!register && <span id="login-password-feedback" className={styles.loginFeedback} aria-live="polite">{error}</span>}
  </label>;
}
