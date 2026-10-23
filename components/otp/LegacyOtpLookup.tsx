"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Clock,
  Copy,
  KeyRound,
  RefreshCw,
} from "lucide-react";
import { AccReMark } from "@/components/brand/AccReLogo";
import { VintageFrame } from "@/components/vintage/VintageFrame";
import { OtpPreviewBanner } from "@/components/otp/OtpMaintenance";
import loginStyles from "@/components/shop/login-screen.module.css";
import { csrfHeader } from "@/lib/client/csrf";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const otpBenefits = [
  { title: "Tự động 24/7", desc: "Cập nhật mã OTP thời gian thực" },
  { title: "Bảo mật cao", desc: "Chuẩn xác thực TOTP an toàn" },
  { title: "Chính xác", desc: "Đồng bộ máy chủ từng giây" },
  { title: "Hỗ trợ nhanh", desc: "Liên hệ Zalo khi cần trợ giúp" },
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

export default function PublicOtpLookupPage({
  authenticated = false,
  maintenancePreview = false,
}: {
  authenticated?: boolean;
  maintenancePreview?: boolean;
}) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(0);
  const [codeTimestamp, setCodeTimestamp] = useState<number>(0);
  const [cooldownRemaining, setCooldownRemaining] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [lastRequestedEmail, setLastRequestedEmail] = useState<string>("");
  const inputRef = useRef<HTMLInputElement>(null);

  useAuthViewportLock();

  // Respect the current TOTP time window returned by the server.
  useEffect(() => {
    if (codeTimestamp === 0) return;

    const calculateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((codeTimestamp - Date.now()) / 1000));
      setSecondsRemaining(remaining);
      return remaining;
    };

    if (codeTimestamp <= Date.now()) return;

    const timer = setInterval(() => {
      const remaining = calculateRemaining();
      if (remaining <= 0) {
        clearInterval(timer);
      }
    }, 500);

    return () => clearInterval(timer);
  }, [codeTimestamp]);

  // Anti-spam button cooldown timer
  useEffect(() => {
    if (cooldownRemaining <= 0) return;

    const timer = setInterval(() => {
      setCooldownRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [cooldownRemaining]);

  const fetchOtp = async (targetEmail?: string) => {
    if (cooldownRemaining > 0) return;
    const emailToUse = (targetEmail ?? email).trim();
    if (!emailToUse) {
      setError("Vui lòng nhập email.");
      inputRef.current?.focus();
      return;
    }

    setLoading(true);
    setError(null);
    setCopied(false);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20_000);

    try {
      const res = await fetch("/api/otp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(authenticated ? csrfHeader("customer_csrf") : {}),
        },
        body: JSON.stringify({ email: emailToUse }),
        signal: controller.signal,
      });

      const data = await res.json();
      if (!res.ok) {
        setCode(null);
        setSecondsRemaining(0);
        setCodeTimestamp(0);
        if (authenticated && res.status === 401) {
          window.location.assign("/login");
          return;
        }
        if (res.status === 429) {
          const waitSec = Number(data.retryAfter) || 5;
          if (waitSec <= 10) {
            setCooldownRemaining(waitSec);
          }
          setError(data.message || `Vui lòng đợi ${waitSec} giây trước khi yêu cầu mã tiếp.`);
        } else {
          setError(data.message || "Không tìm thấy mã cho email này.");
        }
        return;
      }

      setCode(data.code);
      const remaining = Math.max(0, Math.min(300, Number(data.secondsRemaining) || 0));
      setSecondsRemaining(remaining);
      setCodeTimestamp(Date.now() + remaining * 1000);
      setLastRequestedEmail(emailToUse);
      setCooldownRemaining(5);
    } catch (requestError) {
      setCode(null);
      setSecondsRemaining(0);
      setCodeTimestamp(0);
      setError(
        requestError instanceof DOMException && requestError.name === "AbortError"
          ? "Hệ thống phản hồi chậm. Vui lòng thử lại."
          : "Lỗi kết nối máy chủ.",
      );
    } finally {
      window.clearTimeout(timeout);
      setLoading(false);
    }
  };

  const copyCode = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const logout = async () => {
    setLoggingOut(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        headers: csrfHeader("customer_csrf"),
      });
      if (!response.ok && response.status !== 401) throw new Error("logout");
      window.location.assign("/login");
    } catch {
      setError("Chưa thể đăng xuất. Vui lòng thử lại.");
      setLoggingOut(false);
    }
  };

  const progressPercent = Math.max(0, Math.min(100, (secondsRemaining / 30) * 100));

  return (
    <main className={loginStyles.authViewport}>
      <VintageFrame className={loginStyles.authFrame} />

      <div className={loginStyles.authWindow}>
        <header className={loginStyles.authHeader}>
          <div className={loginStyles.authHeaderInner}>
            <Link className={loginStyles.brand} href="/">
              <AccReMark className={loginStyles.brandLogo} />
              <span>acc re</span>
            </Link>
            <nav aria-label="Điều hướng" className={loginStyles.authNav}>
              <Link className={loginStyles.navLink} href="/#products">
                Sản phẩm
              </Link>
              {authenticated ? (
                <button
                  type="button"
                  onClick={logout}
                  disabled={loggingOut || loading}
                  className={loginStyles.navLink}
                >
                  {loggingOut ? "Đang đăng xuất…" : "Đăng xuất"}
                </button>
              ) : (
                <Link className={loginStyles.navLink} href="/login">
                  Đăng nhập
                </Link>
              )}
            </nav>
          </div>
        </header>

        <div className={loginStyles.authContentClip}>
          <div className={loginStyles.authContentScroller}>
            <div className={cn(loginStyles.authContent, loginStyles.authContentRegister)}>
              {/* Left Column: Editorial Introduction */}
              <section
                className={cn(
                  loginStyles.authIntroduction,
                  loginStyles.registerIntroduction,
                )}
              >
                <p className={loginStyles.eyebrow}>Hệ thống xác thực</p>
                <h1 className={loginStyles.introHeading}>
                  Nhận mã
                  <span className={loginStyles.introHeadingAccent}>nhanh chóng.</span>
                </h1>
                <div aria-hidden="true" className={loginStyles.introDivider}>
                  <span className={loginStyles.introDiamond} />
                </div>
                <p className={loginStyles.introBody}>
                  Tra cứu mã xác thực 2FA OTP tức thì cho các tài khoản số được shop cấp quyền.
                  Mã được tạo tự động và làm mới theo chu kỳ 30 giây.
                </p>

                <div className={loginStyles.registerBenefits}>
                  {otpBenefits.map((item) => (
                    <div className={loginStyles.registerBenefit} key={item.title}>
                      <span aria-hidden="true" className={loginStyles.benefitMark}>
                        <Check size={13} />
                      </span>
                      <p>
                        <strong>{item.title}</strong>
                        <span>{item.desc}</span>
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              {/* Right Column: Lookup Form & OTP Code Box */}
              <section className={loginStyles.authFormArea}>
                <div
                  className={cn(
                    loginStyles.authFormPanel,
                    loginStyles.authFormPanelRegister,
                  )}
                >
                  <div className={loginStyles.formHeader}>
                    <h2 className={loginStyles.formHeading}>Mã OTP</h2>
                    <p className={loginStyles.formHelper}>
                      Nhập email tài khoản để nhận mã xác thực 2FA
                    </p>
                    {maintenancePreview && <OtpPreviewBanner />}
                  </div>

                  <form
                    className={cn(loginStyles.authForm, loginStyles.registerForm)}
                    onSubmit={(e) => {
                      e.preventDefault();
                      fetchOtp();
                    }}
                  >
                    <div className={loginStyles.field}>
                      <label className={loginStyles.fieldLabel} htmlFor="account-email">
                        Email
                      </label>
                      <input
                        ref={inputRef}
                        id="account-email"
                        name="Email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Nhập email tài khoản..."
                        autoComplete="email"
                        spellCheck="false"
                        disabled={loading}
                        aria-label="Email"
                        className={cn(loginStyles.input, error && loginStyles.inputError)}
                      />
                    </div>

                    {error && (
                      <div role="alert" className={loginStyles.otpAlert}>
                        <AlertCircle size={15} className="shrink-0 text-[#e58778]" />
                        <span className="flex-1 leading-snug">{error}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loading || !email.trim() || cooldownRemaining > 0}
                      className={loginStyles.submitButton}
                    >
                      <span className={loginStyles.submitContent}>
                        {loading ? (
                          <RefreshCw size={17} className="animate-spin text-[#292017]" />
                        ) : cooldownRemaining > 0 ? (
                          <Clock size={17} />
                        ) : (
                          <KeyRound size={17} />
                        )}
                        <span>
                          {cooldownRemaining > 0
                            ? `Đợi (${cooldownRemaining}s)`
                            : loading
                            ? "Đang lấy..."
                            : "Lấy mã"}
                        </span>
                      </span>
                      <ArrowRight size={18} />
                    </button>

                    {/* Digits Display Panel */}
                    <div className={loginStyles.otpDisplayBox}>
                      <div className={loginStyles.otpAccountRow}>
                        <span className={loginStyles.otpAccountLabel}>Tài khoản</span>
                        <span
                          className={loginStyles.otpAccountEmail}
                          title={lastRequestedEmail || "Chưa có mã"}
                        >
                          {lastRequestedEmail || "Chưa có mã"}
                        </span>
                      </div>

                      <div className={loginStyles.otpDigitsBox}>
                        {code ? (
                          <>
                            <div className={loginStyles.otpDigitsRow}>
                              <span
                                className={cn(
                                  loginStyles.otpDigitPart,
                                  secondsRemaining <= 0 && loginStyles.otpExpired,
                                )}
                              >
                                {code.slice(0, 3)}
                              </span>
                              <span className={loginStyles.otpDigitDivider}>·</span>
                              <span
                                className={cn(
                                  loginStyles.otpDigitPart,
                                  secondsRemaining <= 0 && loginStyles.otpExpired,
                                )}
                              >
                                {code.slice(3, 6)}
                              </span>
                            </div>

                            <div className={loginStyles.otpTimerRow}>
                              <div className={loginStyles.otpProgressTrack}>
                                <div
                                  className={cn(
                                    loginStyles.otpProgressFill,
                                    secondsRemaining > 10
                                      ? loginStyles.otpProgressHealthy
                                      : secondsRemaining > 5
                                      ? loginStyles.otpProgressWarning
                                      : loginStyles.otpProgressDanger,
                                  )}
                                  style={{ width: `${progressPercent}%` }}
                                />
                              </div>
                              <div
                                className={cn(
                                  loginStyles.otpTimeText,
                                  secondsRemaining <= 0 && loginStyles.otpTimeExpired,
                                )}
                              >
                                <Clock size={12} />
                                <span>{secondsRemaining > 0 ? `${secondsRemaining}s` : "Hết hạn"}</span>
                              </div>
                            </div>
                          </>
                        ) : (
                          <div className={loginStyles.otpEmptyState}>
                            <span className={loginStyles.otpEmptyDots}>··· ···</span>
                            <span className={loginStyles.otpEmptyHelper}>
                              Chờ lấy mã
                            </span>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={copyCode}
                        disabled={!code || secondsRemaining <= 0}
                        className={cn(
                          loginStyles.otpCopyButton,
                          copied && loginStyles.otpCopied,
                        )}
                      >
                        <span className={loginStyles.submitContent}>
                          {copied ? <Check size={16} /> : <Copy size={16} />}
                          <span>{copied ? "Đã chép" : "Sao chép"}</span>
                        </span>
                      </button>
                    </div>

                    <div aria-hidden="true" className={loginStyles.divider}>
                      <span className={loginStyles.dividerLine} />
                      <span className={loginStyles.dividerDiamond} />
                      <span className={loginStyles.dividerText}>Hỗ trợ</span>
                      <span className={loginStyles.dividerDiamond} />
                      <span className={loginStyles.dividerLine} />
                    </div>

                    <p className={loginStyles.comingSoon}>
                      <a
                        className={loginStyles.registerLink}
                        href="https://zalo.me/0368878419"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Liên hệ shop qua Zalo
                      </a>
                    </p>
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
