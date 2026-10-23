"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import {
  Mail,
  Copy,
  Check,
  RefreshCw,
  AlertCircle,
  Clock,
  LogOut,
} from "lucide-react";
import { AccReMark } from "@/components/brand/AccReLogo";
import { VintageFrame } from "@/components/vintage/VintageFrame";
import { OtpPreviewBanner } from "@/components/otp/OtpMaintenance";
import loginStyles from "@/components/shop/login-screen.module.css";
import { csrfHeader } from "@/lib/client/csrf";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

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
    <div
      className="relative min-h-[100dvh] w-full flex flex-col items-center justify-center p-4 sm:p-6 select-none overflow-x-hidden"
      style={{
        backgroundColor: "#17130f",
        backgroundImage: `
          radial-gradient(circle at 50% 20%, rgba(184, 149, 91, 0.12), transparent 45%),
          linear-gradient(180deg, #201a15 0%, #17130f 100%)
        `,
        fontFamily: 'var(--font-vintage-body), "Be Vietnam Pro", sans-serif',
      }}
    >
      {/* 4 Vintage Corners & Framing Lines (System Signature) */}
      <VintageFrame className={loginStyles.authFrame} />

      {/* Subtle Grain Overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 opacity-[0.035]"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.88' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.7'/%3E%3C/svg%3E")`,
        }}
      />

      {/* Foreground Content Container */}
      <div className="relative z-10 flex w-full max-w-[660px] flex-col items-center">
        {/* Maintenance Banner */}
        {maintenancePreview && (
          <div className="mb-3 w-full">
            <OtpPreviewBanner />
          </div>
        )}

        {/* Top Control Bar: Logout (if authenticated) */}
        {authenticated && (
          <div className="mb-3 flex w-full justify-end px-1">
            <button
              type="button"
              onClick={logout}
              disabled={loggingOut || loading}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[rgba(184,149,91,0.4)] bg-[#211a14]/90 px-3.5 text-xs font-semibold text-[#f1e5cf] shadow-sm backdrop-blur-sm transition hover:border-[#d0ae72] hover:bg-[#292017] disabled:opacity-50"
            >
              <LogOut size={13} className="text-[#d0ae72]" />
              <span>{loggingOut ? "Đang đăng xuất…" : "Đăng xuất"}</span>
            </button>
          </div>
        )}

        {/* Main 2-Column Floating Card */}
        <div
          className="relative w-full overflow-hidden rounded-2xl sm:rounded-3xl border shadow-2xl transition-all duration-200"
          style={{
            borderColor: "rgba(184, 149, 91, 0.48)",
            backgroundColor: "rgba(33, 26, 20, 0.92)",
            boxShadow: "0 24px 60px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.06)",
          }}
        >
          {/* Decorative Vintage Corner Brackets on Card */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 border-t-2 border-l-2 border-[#d0ae72]/45 rounded-tl-sm z-20"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 right-2.5 h-3.5 w-3.5 border-t-2 border-r-2 border-[#d0ae72]/45 rounded-tr-sm z-20"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-2.5 left-2.5 h-3.5 w-3.5 border-b-2 border-l-2 border-[#d0ae72]/45 rounded-bl-sm z-20"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-2.5 right-2.5 h-3.5 w-3.5 border-b-2 border-r-2 border-[#d0ae72]/45 rounded-br-sm z-20"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[rgba(184,149,91,0.22)] items-stretch">
            {/* Left Column: Brand Header, Email Input & "Lấy mã" Button */}
            <div className="flex flex-col justify-between p-4 sm:p-7 space-y-4 sm:space-y-6">
              <div className="space-y-4">
                {/* Brand Header */}
                <div className="flex items-center gap-2.5 sm:gap-3">
                  <AccReMark className="h-9 w-9 sm:h-11 sm:w-11 rounded-full shrink-0 shadow-md ring-1 ring-[#b8955b]/40" />
                  <h1
                    className="text-base sm:text-xl font-bold tracking-tight text-[#f1e5cf] truncate"
                    style={{ fontFamily: 'var(--font-vintage-heading), Georgia, serif' }}
                  >
                    Mã OTP
                  </h1>
                </div>

                {/* Inline Error Banner */}
                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-[rgba(167,92,81,0.65)] bg-[rgba(167,92,81,0.2)] p-2.5 sm:p-3 text-[11px] sm:text-xs text-[#f7b4a8]"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#e58778]" />
                    <span className="flex-1 leading-snug break-words">{error}</span>
                  </div>
                )}

                {/* Email Input Field */}
                <div className="relative">
                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 sm:pl-3.5 text-[#b8955b]">
                    <Mail className="h-4 w-4" />
                  </div>
                  <input
                    ref={inputRef}
                    id="account-email"
                    name="Email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        fetchOtp();
                      }
                    }}
                    placeholder="Nhập email..."
                    autoComplete="email"
                    spellCheck="false"
                    disabled={loading}
                    aria-label="Email"
                    className="h-11 sm:h-12 w-full rounded-xl border pl-9 sm:pl-10 pr-3 text-xs sm:text-sm text-[#f1e5cf] placeholder-[#96856e] outline-none transition-colors"
                    style={{
                      backgroundColor: "rgba(23, 19, 15, 0.85)",
                      borderColor: "rgba(184, 149, 91, 0.4)",
                    }}
                  />
                </div>
              </div>

              {/* Action Button: "Lấy mã" */}
              <div className="pt-2 sm:pt-4 mt-auto">
                <button
                  type="button"
                  onClick={() => fetchOtp()}
                  disabled={loading || !email.trim() || cooldownRemaining > 0}
                  className="flex h-11 sm:h-12 w-full items-center justify-center gap-2 rounded-xl text-xs sm:text-sm font-bold shadow-md transition-all active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
                  style={{
                    color: "#21180f",
                    background: "linear-gradient(180deg, #e7c890 0%, #d5ad6d 100%)",
                    border: "1px solid rgba(120, 79, 30, 0.85)",
                  }}
                >
                  {cooldownRemaining > 0 ? (
                    <>
                      <Clock className="h-4 w-4 text-[#21180f]" />
                      <span>Đợi ({cooldownRemaining}s)</span>
                    </>
                  ) : loading ? (
                    <>
                      <RefreshCw className="h-4 w-4 animate-spin text-[#21180f]" />
                      <span>Đang lấy...</span>
                    </>
                  ) : (
                    <span>Lấy mã</span>
                  )}
                </button>
              </div>
            </div>

            {/* Right Column: Account Status, OTP Display & "Sao chép" Button */}
            <div
              className="flex flex-col justify-between p-4 sm:p-7 space-y-4 sm:space-y-6"
              style={{ backgroundColor: "rgba(23, 19, 15, 0.55)" }}
            >
              <div className="space-y-3">
                {/* Account identifier / Waiting status */}
                <div
                  className="flex h-5 items-center justify-center truncate text-center font-mono text-[11px] sm:text-xs font-semibold text-[#d0ae72]/85"
                  title={lastRequestedEmail || "Chưa có mã"}
                >
                  {lastRequestedEmail || "Chưa có mã"}
                </div>

                {/* Digits Display Panel */}
                <div
                  className="rounded-xl sm:rounded-2xl border px-3 py-3 sm:py-4 text-center select-all shadow-inner"
                  style={{
                    backgroundColor: "rgba(18, 14, 11, 0.95)",
                    borderColor: "rgba(184, 149, 91, 0.38)",
                  }}
                >
                  {code ? (
                    <>
                      {/* 6-Digit Display */}
                      <div className="flex items-center justify-center gap-1.5 sm:gap-2.5 font-mono">
                        <span
                          className={cn(
                            "text-2xl sm:text-3xl font-bold tracking-wider transition-colors duration-300",
                            secondsRemaining > 0 ? "text-[#f5dfb8]" : "text-[#e58778]",
                          )}
                          style={{
                            textShadow: secondsRemaining > 0
                              ? "0 0 16px rgba(208, 174, 114, 0.35)"
                              : "0 0 12px rgba(229, 135, 120, 0.35)",
                          }}
                        >
                          {code.slice(0, 3)}
                        </span>
                        <span className="text-xl sm:text-2xl font-bold text-[#b8955b]">·</span>
                        <span
                          className={cn(
                            "text-2xl sm:text-3xl font-bold tracking-wider transition-colors duration-300",
                            secondsRemaining > 0 ? "text-[#f5dfb8]" : "text-[#e58778]",
                          )}
                          style={{
                            textShadow: secondsRemaining > 0
                              ? "0 0 16px rgba(208, 174, 114, 0.35)"
                              : "0 0 12px rgba(229, 135, 120, 0.35)",
                          }}
                        >
                          {code.slice(3, 6)}
                        </span>
                      </div>

                      {/* Mini Countdown Progress Bar */}
                      <div className="mt-2.5 sm:mt-3 px-1 space-y-1">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[rgba(184,149,91,0.18)]">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all duration-1000 ease-linear",
                              secondsRemaining > 10
                                ? "bg-gradient-to-r from-[#536952] to-[#7a9c78]"
                                : secondsRemaining > 5
                                ? "bg-gradient-to-r from-[#b8955b] to-[#e7c890]"
                                : "bg-gradient-to-r from-[#875039] to-[#c45b4c]",
                            )}
                            style={{ width: `${progressPercent}%` }}
                          />
                        </div>
                        <div
                          className={cn(
                            "flex items-center justify-center gap-1 font-mono text-[11px] sm:text-xs",
                            secondsRemaining > 0 ? "text-[#d4bd98]" : "text-[#e58778] font-bold",
                          )}
                        >
                          <Clock className="h-3 w-3 text-[#b8955b]" />
                          <span>{secondsRemaining > 0 ? `${secondsRemaining}s` : "Hết hạn"}</span>
                        </div>
                      </div>
                    </>
                  ) : (
                    /* Initial Placeholder */
                    <div className="py-2.5 sm:py-3.5">
                      <div className="font-mono text-xl sm:text-2xl font-semibold tracking-[0.25em] text-[#d0ae72]/30">
                        ··· ···
                      </div>
                      <div className="mt-1 font-mono text-[11px] sm:text-xs text-[#96856e]">
                        Chờ lấy mã
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Action Button: "Sao chép" (Matches Height of "Lấy mã") */}
              <div className="pt-2 sm:pt-4 mt-auto">
                <button
                  type="button"
                  onClick={copyCode}
                  disabled={!code || secondsRemaining <= 0}
                  className={cn(
                    "flex h-11 sm:h-12 w-full items-center justify-center gap-2 rounded-xl text-xs sm:text-sm font-bold shadow-md transition-all active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40",
                    !code
                      ? "border border-[rgba(184,149,91,0.2)] bg-[#1e1712] text-[#96856e]"
                      : copied
                      ? "border border-[rgba(100,119,91,0.8)] bg-[#536952] text-[#f1e5cf]"
                      : "border border-[rgba(184,149,91,0.5)] bg-[#2a2118] hover:bg-[#34291e] text-[#f1e5cf]",
                  )}
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4 text-white" />
                      <span>Đã chép</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 text-[#d0ae72]" />
                      <span>Sao chép</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Support Pill: Zalo 0368878419 */}
        <footer className="mt-5 sm:mt-6 text-center">
          <a
            href="https://zalo.me/0368878419"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-full border border-[rgba(184,149,91,0.45)] bg-[#211a14]/80 px-4 py-2 text-xs sm:text-sm font-semibold text-[#d0ae72] shadow-sm backdrop-blur-sm transition hover:border-[#d0ae72] hover:bg-[#292017] hover:text-[#f1e5cf]"
          >
            <span className="h-2 w-2 rounded-full bg-[#d0ae72] animate-pulse" />
            <span>Support:</span>
            <strong className="font-mono tracking-wide underline">0368878419</strong>
          </a>
        </footer>
      </div>
    </div>
  );
}
