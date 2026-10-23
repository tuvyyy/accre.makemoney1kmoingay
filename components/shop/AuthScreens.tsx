"use client";

import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  MessageCircle,
  Phone,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useId, useState } from "react";
import {
  FigmaBrand,
  FigmaChrome,
  GRAIN,
  MONO,
  SANS,
  SERIF,
  SIG,
} from "@/components/shop/FigmaChrome";
import loginStyles from "@/components/shop/login-screen.module.css";
import { AccReMark } from "@/components/brand/AccReLogo";
import { VintageFrame } from "@/components/vintage/VintageFrame";
import { InlineLoader } from "@/components/loading/InlineLoader";
import { preauthCsrfHeader } from "@/lib/client/csrf";
import { cn } from "@/lib/utils";
import { normalizePhone } from "@/lib/otp/portal-policy";
import { OtpPreviewBanner } from "@/components/otp/OtpMaintenance";
import type { PaymentSettings } from "@/types";

type Errors = Record<string, string>;

const registerPerks = [
  { n: "Thanh toán", u: "chuyển khoản nhanh chóng" },
  { n: "Đơn hàng", u: "cập nhật trạng thái trực tiếp" },
  { n: "Bảo hành", u: "thông tin rõ ràng theo sản phẩm" },
  { n: "Hỗ trợ", u: "liên hệ khi cần trợ giúp" },
];

function useAuthViewportLock() {
  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;
    const previous = {
      rootHeight: root.style.height,
      rootOverflow: root.style.overflow,
      rootOverscroll: root.style.overscrollBehavior,
      rootWidth: root.style.width,
      bodyHeight: body.style.height,
      bodyOverflow: body.style.overflow,
      bodyOverscroll: body.style.overscrollBehavior,
      bodyWidth: body.style.width,
    };

    root.style.width = "100%";
    root.style.height = "100dvh";
    root.style.overflow = "hidden";
    root.style.overscrollBehavior = "none";
    body.style.width = "100%";
    body.style.height = "100dvh";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";

    return () => {
      root.style.width = previous.rootWidth;
      root.style.height = previous.rootHeight;
      root.style.overflow = previous.rootOverflow;
      root.style.overscrollBehavior = previous.rootOverscroll;
      body.style.width = previous.bodyWidth;
      body.style.height = previous.bodyHeight;
      body.style.overflow = previous.bodyOverflow;
      body.style.overscrollBehavior = previous.bodyOverscroll;
    };
  }, []);
}

function AuthHeader({ loginIsCurrent = false }: { loginIsCurrent?: boolean }) {
  return (
    <header className={loginStyles.authHeader}>
      <div className={loginStyles.authHeaderInner}>
        <Link className={loginStyles.brand} href="/">
          <AccReMark className={loginStyles.brandLogo} />
          <span>acc re</span>
        </Link>
        <nav aria-label="Điều hướng tài khoản" className={loginStyles.authNav}>
          <Link className={loginStyles.navLink} href="/#products">
            Sản phẩm
          </Link>
          <Link
            aria-current={loginIsCurrent ? "page" : undefined}
            className={cn(loginStyles.navLink, loginStyles.navLinkActive)}
            href="/login"
          >
            Đăng nhập
          </Link>
        </nav>
      </div>
    </header>
  );
}

function FieldError({
  id,
  message,
  vintage = false,
}: {
  id?: string;
  message?: string;
  vintage?: boolean;
}) {
  if (!message) {
    return null;
  }

  return (
    <div
      aria-live="polite"
      className={vintage ? loginStyles.fieldError : "mt-1.5 flex items-center gap-1.5 text-[11px] text-[#ff5c39]"
      }
      id={id}
      style={vintage ? undefined : { fontFamily: SANS }}
    >
      <AlertCircle size={11} />
      {message}
    </div>
  );
}

function TextInput({
  label,
  value,
  onChange,
  error,
  placeholder,
  type = "text",
  autoComplete,
  vintage = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  placeholder: string;
  type?: string;
  autoComplete?: string;
  vintage?: boolean;
}) {
  const inputId = useId();
  const errorId = `${inputId}-error`;

  return (
    <div className={vintage ? loginStyles.field : undefined}>
      {label ? (
        <label
          className={vintage ? loginStyles.fieldLabel : "mb-2 block text-sm font-medium tracking-wide text-[#f4ecdc]/75"}
          htmlFor={inputId}
          style={vintage ? undefined : { fontFamily: SANS }}
        >
          {label}
        </label>
      ) : null}
      <input
        aria-describedby={error ? errorId : undefined}
        aria-invalid={Boolean(error)}
        autoComplete={autoComplete}
        className={cn(
          vintage ? loginStyles.input : "h-12 w-full rounded-md border px-4 text-[15px] outline-none transition",
          vintage
            ? undefined
            : "bg-[#f4ecdc]/[0.07] text-[#f4ecdc] focus:border-[#ff5c39] focus:bg-[#f4ecdc]/[0.1] focus:ring-2 focus:ring-[#ff5c39]/15",
          error ? (vintage ? loginStyles.inputError : "border-[#ff5c39]") : vintage ? undefined : "border-[#f4ecdc]/15",
        )}
        id={inputId}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        style={vintage ? undefined : { caretColor: SIG, fontFamily: SANS }}
        type={type}
        value={value}
      />
      <FieldError id={errorId} message={error} vintage={vintage} />
    </div>
  );
}

function PasswordInput({
  label,
  value,
  onChange,
  error,
  placeholder = "••••••••",
  confirm,
  newPassword,
  vintage = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  placeholder?: string;
  confirm?: boolean;
  newPassword?: boolean;
  vintage?: boolean;
}) {
  const [show, setShow] = useState(false);
  const inputId = useId();
  const errorId = `${inputId}-error`;

  return (
    <div className={vintage ? loginStyles.field : undefined}>
      {label ? (
        <label
          className={vintage ? loginStyles.fieldLabel : "mb-2 block text-sm font-medium tracking-wide text-[#f4ecdc]/75"}
          htmlFor={inputId}
          style={vintage ? undefined : { fontFamily: SANS }}
        >
          {label}
        </label>
      ) : null}
      <div className={vintage ? loginStyles.passwordWrap : "relative"}>
        <input
          aria-describedby={error ? errorId : undefined}
          aria-invalid={Boolean(error)}
          autoComplete={confirm || newPassword ? "new-password" : "current-password"}
          className={cn(
            vintage ? loginStyles.passwordInput : "h-12 w-full rounded-md border px-4 pr-12 text-[15px] outline-none transition",
            vintage
              ? undefined
              : "bg-[#f4ecdc]/[0.07] text-[#f4ecdc] focus:border-[#ff5c39] focus:bg-[#f4ecdc]/[0.1] focus:ring-2 focus:ring-[#ff5c39]/15",
            error ? (vintage ? loginStyles.inputError : "border-[#ff5c39]") : vintage ? undefined : "border-[#f4ecdc]/15",
          )}
          id={inputId}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          style={vintage ? undefined : { caretColor: SIG, fontFamily: SANS }}
          type={show ? "text" : "password"}
          value={value}
        />
        <button
          aria-label={show ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
          aria-pressed={show}
          className={vintage ? loginStyles.passwordToggle : "absolute right-3 top-1/2 -translate-y-1/2 text-[#f4ecdc]/35 transition hover:text-[#f4ecdc]/80"}
          onClick={() => setShow((current) => !current)}
          type="button"
        >
          {show ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </div>
      <FieldError id={errorId} message={error} vintage={vintage} />
    </div>
  );
}

function SubmitButton({
  label,
  loadingLabel,
  successLabel,
  loading,
  success,
  vintage = false,
}: {
  label: string;
  loadingLabel: string;
  successLabel: string;
  loading: boolean;
  success: boolean;
  vintage?: boolean;
}) {
  return (
    <button
      aria-busy={loading}
      className={cn(
        vintage
          ? loginStyles.submitButton
          : "mt-2 flex h-12 w-full items-center justify-between rounded-md px-5 text-[15px] font-bold transition hover:brightness-[1.04] active:brightness-95 disabled:cursor-not-allowed disabled:opacity-70",
        success
          ? vintage
            ? loginStyles.submitSuccess
            : "rounded-[14px] bg-[#3f6b45] text-[#f0e6d6]"
          : vintage
            ? undefined
            : "bg-[#ff5c39] text-white",
      )}
      disabled={loading || success}
      style={vintage ? undefined : { fontFamily: SANS }}
      type="submit"
    >
      <span className={vintage ? loginStyles.submitContent : "inline-flex items-center gap-2"}>
        {success ? <Check size={18} /> : null}
        {success ? successLabel : loading ? loadingLabel : label}
      </span>
      {loading ? (
        <InlineLoader label={loadingLabel} size={vintage ? 18 : 17} />
      ) : success ? null : (
        <ArrowRight size={18} />
      )}
    </button>
  );
}

export function LoginScreen({ otpPortal = false, maintenancePreview = false }: { otpPortal?: boolean; maintenancePreview?: boolean }) {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [pass, setPass] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  useAuthViewportLock();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Errors = {};
    if (otpPortal ? !normalizePhone(identifier) : !identifier.trim() || !identifier.includes("@")) {
      next.contact = otpPortal ? "Số điện thoại không hợp lệ" : "Email không hợp lệ";
    }
    if (pass.length < 12) next.pass = "Mật khẩu tối thiểu 12 ký tự";
    setErrors(next);
    if (Object.keys(next).length) return;

    setLoading(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", ...await preauthCsrfHeader() },
        body: JSON.stringify({ ...(otpPortal ? { phone: identifier, rememberMe } : { email: identifier }), password: pass }),
      });
      const result = await response.json().catch(() => ({ message: "Đăng nhập thất bại" }));
      if (!response.ok) {
        setErrors({ pass: result.message ?? "Thông tin đăng nhập không đúng" });
        return;
      }
      setSuccess(true);
      // A full navigation avoids reusing /otp redirects prefetched before login.
      if (otpPortal) window.location.replace("/otp");
      else router.replace("/");
    } catch {
      setErrors({ pass: "Không thể kết nối. Vui lòng thử lại." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className={loginStyles.authViewport}>
      <VintageFrame className={loginStyles.authFrame} />

      <div className={loginStyles.authWindow}>
        <AuthHeader loginIsCurrent />

        <div className={loginStyles.authContentClip}>
          <div className={loginStyles.authContentScroller}>
            <div className={loginStyles.authContent}>
              <section className={loginStyles.authIntroduction}>
                <p className={loginStyles.eyebrow}>Tài khoản khách hàng</p>
                <h1 className={loginStyles.introHeading}>
                  Chào mừng
                  <span className={loginStyles.introHeadingAccent}>trở lại.</span>
                </h1>
                <div aria-hidden="true" className={loginStyles.introDivider}>
                  <span className={loginStyles.introDiamond} />
                </div>
                <p className={loginStyles.introBody}>
                  {otpPortal
                    ? "Đăng nhập để lấy OTP cho tài khoản được shop cấp."
                    : "Đăng nhập để xem lịch sử mua, theo dõi đơn hàng và quản lý tài khoản."}
                </p>
              </section>

              <section className={loginStyles.authFormArea}>
                <div className={loginStyles.authFormPanel}>
                  <div className={loginStyles.formHeader}>
                    <h2 className={loginStyles.formHeading}>Đăng nhập</h2>
                    <p className={loginStyles.formHelper}>
                      Chưa có tài khoản?{" "}
                      <Link className={loginStyles.registerLink} href="/register">
                        Đăng ký ngay
                      </Link>
                    </p>
                    {maintenancePreview && <OtpPreviewBanner />}
                  </div>

                  <form className={loginStyles.authForm} onSubmit={submit}>
                    <TextInput
                      autoComplete={otpPortal ? "username" : "email"}
                      error={errors.contact}
                      label={otpPortal ? "Số điện thoại Zalo" : "Email"}
                      onChange={(value) => {
                        setIdentifier(value);
                        setErrors((current) => ({ ...current, contact: "" }));
                      }}
                      placeholder={otpPortal ? "Nhập SĐT Zalo của bạn" : "Nhập email của bạn"}
                      type={otpPortal ? "tel" : "email"}
                      value={identifier}
                      vintage
                    />
                    <div>
                      <PasswordInput
                        error={errors.pass}
                        label="Mật khẩu"
                        onChange={(value) => {
                          setPass(value);
                          setErrors((current) => ({ ...current, pass: "" }));
                        }}
                        placeholder="Nhập mật khẩu của bạn"
                        value={pass}
                        vintage
                      />
                      <div className={loginStyles.forgotRow}>
                        {otpPortal ? <a className={loginStyles.forgotLink} href="https://zalo.me/0368878419" target="_blank" rel="noopener noreferrer">Quên mật khẩu?</a> : <Link className={loginStyles.forgotLink} href="/forgot-password">
                          Quên mật khẩu?
                        </Link>}
                      </div>
                    </div>
                    {otpPortal && (
                      <label className={loginStyles.termsLabel}>
                        <input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} className={loginStyles.termsCheckbox} />
                        <span className={loginStyles.termsCopy}>Ghi nhớ đăng nhập trong 30 ngày</span>
                      </label>
                    )}
                    <SubmitButton
                      label="Đăng nhập"
                      loading={loading}
                      loadingLabel="Đang xác thực..."
                      success={success}
                      successLabel="Đăng nhập thành công"
                      vintage
                    />
                  </form>

                  <div aria-hidden="true" className={loginStyles.divider}>
                    <span className={loginStyles.dividerLine} />
                    <span className={loginStyles.dividerDiamond} />
                    <span className={loginStyles.dividerText}>{otpPortal ? "Hỗ trợ" : "Hoặc"}</span>
                    <span className={loginStyles.dividerDiamond} />
                    <span className={loginStyles.dividerLine} />
                  </div>

                  {otpPortal ? (
                    <p className={loginStyles.comingSoon}>
                      <a className={loginStyles.registerLink} href="https://zalo.me/0368878419" target="_blank" rel="noopener noreferrer">Liên hệ shop qua Zalo</a>
                    </p>
                  ) : <p className={loginStyles.comingSoon}>
                    Đăng nhập bằng{" "}
                    <span className={loginStyles.comingSoonAccent}>Telegram</span> ·{" "}
                    <span className={loginStyles.comingSoonAccent}>Zalo</span> · Sắp ra mắt
                  </p>}
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

export function RegisterScreen({ otpPortal = false, maintenancePreview = false }: { otpPortal?: boolean; maintenancePreview?: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  useAuthViewportLock();

  function clear(key: string) {
    setErrors((current) => ({ ...current, [key]: "" }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Errors = {};
    if (!name.trim()) next.name = "Vui lòng nhập họ tên";
    if (otpPortal ? !normalizePhone(contact) : !contact.includes("@")) {
      next.contact = otpPortal ? "Số điện thoại không hợp lệ" : "Email không hợp lệ";
    }
    if (pass.length < 12) next.pass = "Tối thiểu 12 ký tự";
    if (confirm !== pass) next.confirm = "Mật khẩu không khớp";
    if (!agreed) next.agree = "Vui lòng đồng ý điều khoản";
    setErrors(next);
    if (Object.keys(next).length) return;

    setLoading(true);
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json", ...await preauthCsrfHeader() },
        body: JSON.stringify({ name, ...(otpPortal ? { phone: contact } : { email: contact }), password: pass }),
      });
      const result = await response.json().catch(() => ({ message: "Đăng ký thất bại" }));
      if (!response.ok) {
        setErrors({ contact: result.message ?? "Không thể đăng ký" });
        return;
      }
      setSuccess(true);
      if (!otpPortal) window.setTimeout(() => router.replace("/login"), 1200);
    } catch {
      setErrors({ contact: "Không thể kết nối. Vui lòng thử lại." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className={loginStyles.authViewport}>
      <VintageFrame className={loginStyles.authFrame} />

      <div className={loginStyles.authWindow}>
        <AuthHeader />

        <div className={loginStyles.authContentClip}>
          <div className={loginStyles.authContentScroller}>
            <div className={cn(loginStyles.authContent, loginStyles.authContentRegister)}>
              <section
                className={cn(
                  loginStyles.authIntroduction,
                  loginStyles.registerIntroduction,
                )}
              >
                <p className={loginStyles.eyebrow}>Tài khoản khách hàng</p>
                <h1 className={loginStyles.introHeading}>
                  Gia nhập
                  <span className={loginStyles.introHeadingAccent}>kho tài nguyên.</span>
                </h1>
                <div aria-hidden="true" className={loginStyles.introDivider}>
                  <span className={loginStyles.introDiamond} />
                </div>
                <p className={loginStyles.introBody}>
                  {otpPortal
                    ? "Đăng ký bằng SĐT Zalo. Shop duyệt tài khoản và cấp gói trước khi bạn đăng nhập lấy OTP."
                    : "Tạo tài khoản để mua sản phẩm, theo dõi đơn hàng và quản lý bảo hành tại một nơi."}
                </p>

                <div className={loginStyles.registerBenefits}>
                  {registerPerks.map((item) => (
                    <div className={loginStyles.registerBenefit} key={item.u}>
                      <span aria-hidden="true" className={loginStyles.benefitMark}>
                        <Check size={13} />
                      </span>
                      <p>
                        <strong>{item.n}</strong>
                        <span>{item.u}</span>
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              <section className={loginStyles.authFormArea}>
                <div
                  className={cn(
                    loginStyles.authFormPanel,
                    loginStyles.authFormPanelRegister,
                  )}
                >
                  <div className={loginStyles.formHeader}>
                    <h2 className={loginStyles.formHeading}>Tạo tài khoản</h2>
                    <p className={loginStyles.formHelper}>
                      Đã có tài khoản?{" "}
                      <Link className={loginStyles.registerLink} href="/login">
                        Đăng nhập
                      </Link>
                    </p>
                    {maintenancePreview && <OtpPreviewBanner />}
                  </div>

                  <form
                    className={cn(loginStyles.authForm, loginStyles.registerForm)}
                    onSubmit={submit}
                  >
                    <TextInput
                      autoComplete="name"
                      error={errors.name}
                      label="Họ và tên"
                      onChange={(value) => {
                        setName(value);
                        clear("name");
                      }}
                      placeholder="Nhập họ và tên của bạn"
                      value={name}
                      vintage
                    />
                    <TextInput
                      autoComplete={otpPortal ? "tel" : "email"}
                      error={errors.contact}
                      label={otpPortal ? "Số điện thoại Zalo" : "Email"}
                      onChange={(value) => {
                        setContact(value);
                        clear("contact");
                      }}
                      placeholder={otpPortal ? "Nhập SĐT Zalo của bạn" : "Nhập email của bạn"}
                      type={otpPortal ? "tel" : "email"}
                      value={contact}
                      vintage
                    />

                    <div className={loginStyles.registerPasswordGrid}>
                      <PasswordInput
                        error={errors.pass}
                        label="Mật khẩu"
                        newPassword
                        onChange={(value) => {
                          setPass(value);
                          clear("pass");
                        }}
                        placeholder="Tối thiểu 12 ký tự"
                        value={pass}
                        vintage
                      />
                      <PasswordInput
                        confirm
                        error={errors.confirm}
                        label="Xác nhận mật khẩu"
                        onChange={(value) => {
                          setConfirm(value);
                          clear("confirm");
                        }}
                        placeholder="Nhập lại mật khẩu"
                        value={confirm}
                        vintage
                      />
                    </div>

                    <div className={loginStyles.termsField}>
                      <label className={loginStyles.termsLabel}>
                        <input
                          aria-describedby={errors.agree ? "register-terms-error" : undefined}
                          aria-invalid={Boolean(errors.agree)}
                          checked={agreed}
                          className={loginStyles.termsCheckbox}
                          onChange={(event) => {
                            setAgreed(event.target.checked);
                            clear("agree");
                          }}
                          type="checkbox"
                        />
                        <span className={loginStyles.termsCopy}>
                          Tôi đồng ý với{" "}
                          <span className={loginStyles.termsLink}>Điều khoản dịch vụ</span>{" "}
                          và{" "}
                          <span className={loginStyles.termsLink}>
                            Chính sách bảo mật
                          </span>
                        </span>
                      </label>
                      <FieldError
                        id="register-terms-error"
                        message={errors.agree}
                        vintage
                      />
                    </div>

                    <SubmitButton
                      label="Tạo tài khoản"
                      loading={loading}
                      loadingLabel="Đang tạo tài khoản..."
                      success={success}
                      successLabel="Đã gửi, chờ admin duyệt"
                      vintage
                    />

                    {success ? (
                      <p aria-live="polite" className={loginStyles.registerSuccess}>
                        Admin cần duyệt tài khoản trước khi bạn có thể đăng nhập.
                        {otpPortal && <> <Link href="/login" className={loginStyles.registerLink}>Về đăng nhập</Link></>}
                      </p>
                    ) : null}
                    {otpPortal && <p className={loginStyles.comingSoon}>
                      <a className={loginStyles.registerLink} href="https://zalo.me/0368878419" target="_blank" rel="noopener noreferrer">Liên hệ shop qua Zalo</a>
                    </p>}
                  </form>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

export function ForgotPasswordScreen({ support }: { support: PaymentSettings }) {
  const [copied, setCopied] = useState(false);
  const phone = support.support_zalo_phone.trim();
  const rawPhone = phone.replace(/\s+/g, "");
  const zaloHref = support.support_zalo_url || support.support_zalo_qr_image;

  function copyPhone() {
    void navigator.clipboard?.writeText(rawPhone);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  }

  return (
    <FigmaChrome>
      <main className="relative flex min-h-[calc(100vh-30px)] flex-col items-center justify-center overflow-hidden px-6 py-20">
        <div className="absolute inset-0 opacity-[0.05]" style={{ backgroundImage: GRAIN }} />
        <Link className="absolute left-6 top-20 z-10 flex items-center gap-2 text-sm text-[#f4ecdc]/50 transition hover:text-[#f4ecdc] sm:left-14" href="/login">
          <ArrowLeft size={15} />
          Quay lại đăng nhập
        </Link>
        <div className="relative z-10 w-full max-w-[540px] text-center">
          <div className="mb-10 flex items-center justify-center gap-3 animate-[storeFadeUp_0.45s_ease-out]">
            <span className="text-lg font-light italic text-[#ff5c39]" style={{ fontFamily: SERIF }}>
              —
            </span>
            <span className="text-[10px] uppercase tracking-[0.35em] text-[#f4ecdc]/40" style={{ fontFamily: MONO }}>
              09 / Quên mật khẩu
            </span>
            <span className="text-lg font-light italic text-[#ff5c39]" style={{ fontFamily: SERIF }}>
              —
            </span>
          </div>
          <FigmaBrand className="mb-8 block animate-[storeFadeUp_0.5s_ease-out]" />
          <div className="animate-[storeFadeUp_0.6s_ease-out]">
            <h1 className="text-[clamp(44px,8vw,88px)] font-normal leading-[0.9] tracking-[-0.04em] text-[#f4ecdc]" style={{ fontFamily: SERIF }}>
              Quên
              <br />
              <span className="font-light italic text-[#ff5c39]">mật khẩu?</span>
            </h1>
            <p className="mx-auto mt-6 max-w-sm text-base italic leading-7 text-[#f4ecdc]/50" style={{ fontFamily: SERIF }}>
              Shop chưa bật reset qua email. Nhắn trực tiếp admin qua Zalo để xác minh và hỗ trợ trong vài phút.
            </p>
          </div>
          <div className="mt-12 animate-[storeFadeUp_0.75s_ease-out] overflow-hidden rounded-2xl">
            <div className="border-b border-[#f4ecdc]/10 bg-[#0d1424] px-8 pb-6 pt-8">
              <div className="relative mx-auto mb-5 grid h-20 w-20 place-items-center rounded-full bg-[linear-gradient(135deg,#0068FF_0%,#00C4FF_100%)] shadow-[0_0_40px_rgba(0,104,255,0.25)]">
                <MessageCircle className="text-white" size={36} strokeWidth={1.5} />
                <div className="absolute inset-0 animate-ping rounded-full border-2 border-[#0068FF]/60" />
              </div>
              <div className="text-[22px] font-normal text-[#f4ecdc]" style={{ fontFamily: SERIF }}>
                {support.support_zalo_name || "Zalo Admin"}
              </div>
              <div className="mt-1 text-[11px] uppercase tracking-[0.2em] text-[#f4ecdc]/40" style={{ fontFamily: MONO }}>
                Hỗ trợ quên mật khẩu
              </div>
            </div>
            <div className="bg-[#0d1424] px-8 py-6">
              {phone ? (
                <>
                  <div className="mb-3 text-left text-[10px] uppercase tracking-[0.3em] text-[#f4ecdc]/35" style={{ fontFamily: MONO }}>
                    Số điện thoại Zalo
                  </div>
                  <div className="mb-5 flex items-center justify-between rounded-2xl border border-[#f4ecdc]/12 bg-[#f4ecdc]/[0.08] p-5">
                    <div className="flex items-center gap-3">
                      <Phone className="text-[#ff5c39]" size={18} />
                      <span className="text-[22px] tracking-[0.08em] text-[#f4ecdc]" style={{ fontFamily: MONO }}>
                        {phone}
                      </span>
                    </div>
                    <button
                      className={cn("flex items-center gap-1.5 rounded-lg border px-3 py-2 text-[11px] uppercase tracking-[0.1em]", copied ? "border-[#ff5c39]/40 bg-[#ff5c39]/20 text-[#ff5c39]" : "border-[#f4ecdc]/15 bg-[#f4ecdc]/12 text-[#f4ecdc]/70")}
                      onClick={copyPhone}
                      style={{ fontFamily: MONO }}
                      type="button"
                    >
                      {copied ? <Check size={12} /> : <Copy size={12} />}
                      {copied ? "Đã sao chép" : "Sao chép"}
                    </button>
                  </div>
                </>
              ) : null}
              {zaloHref ? (
                <a className="mb-4 flex w-full items-center justify-center gap-3 rounded-xl bg-[#0068FF] py-4 text-[15px] font-bold text-white transition hover:scale-[1.02]" href={zaloHref} rel="noreferrer" target="_blank">
                  <MessageCircle size={18} />
                  {support.support_zalo_qr_image && !support.support_zalo_url ? "Mở mã QR Zalo" : "Mở Zalo nhắn ngay"}
                </a>
              ) : (
                <div className="mb-4 flex w-full items-center justify-center gap-3 rounded-xl border border-[#0068FF]/40 bg-[#0068FF]/15 py-4 text-[15px] font-bold text-[#75aaff]">
                  <MessageCircle size={18} />
                  Liên hệ bằng QR Zalo của shop
                </div>
              )}
              <div className="flex items-start gap-3 rounded-xl border border-[#ff5c39]/20 bg-[#ff5c39]/10 p-4 text-left">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#ff5c39]" />
                <p className="text-sm italic leading-6 text-[#f4ecdc]/70" style={{ fontFamily: SERIF }}>
                  Nhắn nội dung: <strong className="not-italic text-[#f4ecdc]">&quot;Quên mật khẩu — [email của bạn]&quot;</strong>. Admin sẽ xác minh và hỗ trợ trong vài phút.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-6 border-t border-[#f4ecdc]/8 bg-[#f4ecdc]/[0.05] px-8 py-4">
              {[
                ["Giờ hỗ trợ", "6:00 - 23:00"],
                ["Ngày hoạt động", "Tất cả các ngày"],
                ["Thời gian phản hồi", "< 5 phút"],
              ].map(([label, value]) => (
                <div className="text-center" key={label}>
                  <div className="mb-1 text-[9px] uppercase tracking-[0.15em] text-[#f4ecdc]/35" style={{ fontFamily: MONO }}>
                    {label}
                  </div>
                  <div className="text-[13px] text-[#f4ecdc]/75" style={{ fontFamily: SERIF }}>
                    {value}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-10 flex items-center justify-center gap-6 animate-[storeFadeUp_0.9s_ease-out]">
            <Link className="text-[11px] uppercase tracking-[0.15em] text-[#f4ecdc]/40 transition hover:text-[#f4ecdc]" href="/login" style={{ fontFamily: MONO }}>
              ← Đăng nhập
            </Link>
            <span className="text-[#f4ecdc]/20">·</span>
            <Link className="text-[11px] uppercase tracking-[0.15em] text-[#f4ecdc]/40 transition hover:text-[#f4ecdc]" href="/register" style={{ fontFamily: MONO }}>
              Đăng ký →
            </Link>
          </div>
        </div>
      </main>
    </FigmaChrome>
  );
}
