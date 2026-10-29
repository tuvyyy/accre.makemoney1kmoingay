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
        backgroundColor: "#110e0b",
        backgroundImage: `
          radial-gradient(circle at 50% 50%, rgba(230, 185, 105, 0.14), transparent 55%),
          radial-gradient(circle at 50% 15%, rgba(230, 185, 105, 0.08), transparent 45%),
          linear-gradient(180deg, #18130e 0%, #100d0a 100%)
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

      {/* Discrete Top-Right Logout Button for authenticated session */}
      {authenticated && (
        <div className="fixed top-4 right-4 z-40">
          <button
            type="button"
            onClick={logout}
            disabled={loggingOut || loading}
            aria-label="Đăng xuất"
            className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(230,185,105,0.3)] bg-[#1a140f]/80 backdrop-blur-md px-3.5 py-1.5 text-xs font-medium text-[#d4b075] transition-all hover:border-[#e5be7a] hover:bg-[#251d16] hover:text-[#f7eedf] disabled:opacity-50"
          >
            <LogOut size={13} className="text-[#e5be7a]" />
            <span>{loggingOut ? "Đang đăng xuất…" : "Đăng xuất"}</span>
          </button>
        </div>
      )}

      {/* Foreground Content Container */}
      <div className="relative z-10 flex w-full max-w-[680px] flex-col items-center">
        {/* Maintenance Banner */}
        {maintenancePreview && (
          <div className="mb-3 w-full">
            <OtpPreviewBanner />
          </div>
        )}

        {/* Main Glowing Floating Card Container */}
        <div className="relative w-full">
          {/* Top Center Vintage Filigree Crest */}
          <div className="absolute -top-[13px] sm:-top-[15px] left-1/2 -translate-x-1/2 z-20 pointer-events-none select-none">
            <Image
              src="/vintage-frame/ornament-top.png"
              alt=""
              width={96}
              height={23}
              className="w-[84px] sm:w-[98px] h-auto object-contain drop-shadow-[0_0_10px_rgba(235,192,115,0.7)]"
              priority
              unoptimized
            />
          </div>

          {/* Main Card with Radiant Golden Border & Glow */}
          <div
            className="relative w-full rounded-2xl sm:rounded-3xl border transition-all duration-300"
            style={{
              borderColor: "rgba(235, 192, 115, 0.85)",
              backgroundColor: "rgba(20, 15, 12, 0.96)",
              boxShadow: `
                0 0 24px rgba(235, 192, 115, 0.4),
                0 0 50px rgba(215, 160, 75, 0.2),
                0 24px 60px rgba(0, 0, 0, 0.75),
                inset 0 0 16px rgba(235, 192, 115, 0.05)
              `,
            }}
          >
            {/* Center Vertical Divider with Diamond Glyph (Desktop) */}
            <div className="hidden sm:flex absolute inset-y-6 left-1/2 -translate-x-1/2 flex-col items-center pointer-events-none z-10">
              <div className="flex-1 w-[1px] bg-gradient-to-b from-transparent via-[rgba(235,192,115,0.45)] to-[rgba(235,192,115,0.45)]" />
              <div className="my-1 flex items-center justify-center">
                <svg
                  width="16"
                  height="26"
                  viewBox="0 0 16 26"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="text-[#e5be7a] drop-shadow-[0_0_8px_rgba(235,192,115,0.65)]"
                >
                  <path d="M8 0L8 4M8 22L8 26" stroke="currentColor" strokeWidth="1" strokeOpacity="0.7" />
                  <path d="M8 4L15 13L8 22L1 13Z" stroke="currentColor" strokeWidth="1.2" fill="#18130e" />
                  <path d="M8 8L12 13L8 18L4 13Z" stroke="currentColor" strokeWidth="0.9" fill="none" strokeOpacity="0.8" />
                  <circle cx="8" cy="13" r="1.2" fill="currentColor" />
                </svg>
              </div>
              <div className="flex-1 w-[1px] bg-gradient-to-t from-transparent via-[rgba(235,192,115,0.45)] to-[rgba(235,192,115,0.45)]" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 items-stretch">
              {/* Left Column: Brand Header, Email Input & "Lấy mã" Button */}
              <div className="flex flex-col justify-between p-5 sm:p-7 space-y-4 sm:space-y-6">
                <div className="space-y-4">
                  {/* Brand Header */}
                  <div className="flex items-center gap-3">
                    <AccReMark className="h-10 w-10 sm:h-11 sm:w-11 rounded-full shrink-0 shadow-md ring-1 ring-[#e5be7a]/60 shadow-[0_0_12px_rgba(235,192,115,0.3)]" />
                    <h1
                      className="text-lg sm:text-2xl font-bold tracking-tight text-[#f7eedf] drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]"
                      style={{ fontFamily: 'var(--font-vintage-heading), "Cinzel", "Playfair Display", Georgia, serif' }}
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
                    <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 sm:pl-3.5 text-[#e5be7a]">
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
                      className="h-11 sm:h-12 w-full rounded-xl sm:rounded-2xl border pl-10 pr-3 text-xs sm:text-sm text-[#f7eedf] placeholder-[#8f7d6a] outline-none transition-all focus:border-[#e5be7a] focus:ring-2 focus:ring-[#e5be7a]/20"
                      style={{
                        backgroundColor: "rgba(18, 14, 11, 0.95)",
                        borderColor: "rgba(215, 175, 100, 0.35)",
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
                    className="flex h-11 sm:h-12 w-full items-center justify-center gap-2 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-bold tracking-wide transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
                    style={{
                      color: "#181208",
                      background: "linear-gradient(135deg, #fce0a2 0%, #e8be74 50%, #c99645 100%)",
                      boxShadow: loading || !email.trim() || cooldownRemaining > 0
                        ? "none"
                        : "0 0 20px rgba(232, 190, 116, 0.42), 0 4px 10px rgba(0, 0, 0, 0.35)",
                      border: "1px solid rgba(255, 235, 185, 0.4)",
                    }}
                  >
                    {cooldownRemaining > 0 ? (
                      <>
                        <Clock className="h-4 w-4 text-[#181208]" />
                        <span>Đợi ({cooldownRemaining}s)</span>
                      </>
                    ) : loading ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin text-[#181208]" />
                        <span>Đang lấy...</span>
                      </>
                    ) : (
                      <span>Lấy mã</span>
                    )}
                  </button>
                </div>
              </div>

              {/* Center Divider for Mobile (Stacked) */}
              <div className="sm:hidden flex items-center justify-center my-1 relative px-8 pointer-events-none">
                <div className="flex-1 h-[1px] bg-gradient-to-r from-transparent via-[rgba(235,192,115,0.45)] to-[rgba(235,192,115,0.45)]" />
                <div className="mx-2 flex items-center justify-center">
                  <svg
                    width="26"
                    height="16"
                    viewBox="0 0 26 16"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    className="text-[#e5be7a] drop-shadow-[0_0_8px_rgba(235,192,115,0.65)]"
                  >
                    <path d="M0 8L4 8M22 8L26 8" stroke="currentColor" strokeWidth="1" strokeOpacity="0.7" />
                    <path d="M4 8L13 1L22 8L13 15Z" stroke="currentColor" strokeWidth="1.2" fill="#18130e" />
                    <path d="M8 8L13 4L18 8L13 12Z" stroke="currentColor" strokeWidth="0.9" fill="none" strokeOpacity="0.8" />
                    <circle cx="13" cy="8" r="1.2" fill="currentColor" />
                  </svg>
                </div>
                <div className="flex-1 h-[1px] bg-gradient-to-l from-transparent via-[rgba(235,192,115,0.45)] to-[rgba(235,192,115,0.45)]" />
              </div>

              {/* Right Column: OTP Display Box & "Sao chép" Button */}
              <div
                className="flex flex-col justify-between p-5 sm:p-7 space-y-4 sm:space-y-6 rounded-b-2xl sm:rounded-b-none sm:rounded-r-3xl"
                style={{ backgroundColor: "rgba(18, 14, 11, 0.45)" }}
              >
                <div className="space-y-3">
                  {/* Account identifier (if available) */}
                  {lastRequestedEmail ? (
                    <div
                      className="flex h-5 items-center justify-center truncate text-center font-mono text-[11px] sm:text-xs font-semibold text-[#d0ae72]/85"
                      title={lastRequestedEmail}
                    >
                      {lastRequestedEmail}
                    </div>
                  ) : (
                    <div className="h-5" />
                  )}

                  {/* Digits Display Panel */}
                  <div
                    className="rounded-xl sm:rounded-2xl border px-4 py-4 sm:py-5 text-center select-all shadow-inner"
                    style={{
                      backgroundColor: "rgba(14, 11, 9, 0.96)",
                      borderColor: "rgba(215, 175, 100, 0.25)",
                    }}
                  >
                    {code ? (
                      <>
                        {/* 6-Digit Display */}
                        <div className="flex items-center justify-center gap-1.5 sm:gap-2.5 font-mono">
                          <span
                            className={cn(
                              "text-2xl sm:text-3xl font-bold tracking-wider transition-colors duration-300",
                              secondsRemaining > 0 ? "text-[#fce9c4]" : "text-[#e58778]",
                            )}
                            style={{
                              textShadow: secondsRemaining > 0
                                ? "0 0 16px rgba(230, 185, 105, 0.5)"
                                : "0 0 12px rgba(229, 135, 120, 0.35)",
                            }}
                          >
                            {code.slice(0, 3)}
                          </span>
                          <span className="text-xl sm:text-2xl font-bold text-[#e5be7a]">·</span>
                          <span
                            className={cn(
                              "text-2xl sm:text-3xl font-bold tracking-wider transition-colors duration-300",
                              secondsRemaining > 0 ? "text-[#fce9c4]" : "text-[#e58778]",
                            )}
                            style={{
                              textShadow: secondsRemaining > 0
                                ? "0 0 16px rgba(230, 185, 105, 0.5)"
                                : "0 0 12px rgba(229, 135, 120, 0.35)",
                            }}
                          >
                            {code.slice(3, 6)}
                          </span>
                        </div>

                        {/* Mini Countdown Progress Bar */}
                        <div className="mt-2.5 sm:mt-3 px-1 space-y-1">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[rgba(230,185,105,0.18)]">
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
                            <Clock className="h-3 w-3 text-[#e5be7a]" />
                            <span>{secondsRemaining > 0 ? `${secondsRemaining}s` : "Hết hạn"}</span>
                          </div>
                        </div>
                      </>
                    ) : (
                      /* Initial Placeholder matching reference image: · · · · · · and Chờ lấy mã */
                      <div className="py-2.5 sm:py-3.5 space-y-2">
                        <div className="flex items-center justify-center gap-2 sm:gap-2.5 text-[#d0ae72]/55">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#d0ae72]/60 shadow-[0_0_4px_rgba(208,174,114,0.4)]" />
                          <span className="h-1.5 w-1.5 rounded-full bg-[#d0ae72]/60 shadow-[0_0_4px_rgba(208,174,114,0.4)]" />
                          <span className="h-1.5 w-1.5 rounded-full bg-[#d0ae72]/60 shadow-[0_0_4px_rgba(208,174,114,0.4)]" />
                          <span className="h-1.5 w-1.5 rounded-full bg-[#d0ae72]/60 shadow-[0_0_4px_rgba(208,174,114,0.4)]" />
                          <span className="h-1.5 w-1.5 rounded-full bg-[#d0ae72]/60 shadow-[0_0_4px_rgba(208,174,114,0.4)]" />
                          <span className="h-1.5 w-1.5 rounded-full bg-[#d0ae72]/60 shadow-[0_0_4px_rgba(208,174,114,0.4)]" />
                        </div>
                        <div className="font-mono text-xs sm:text-sm text-[#9c8973] font-medium tracking-wide">
                          Chờ lấy mã
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Button: "Sao chép" (Matches Height & Radius of "Lấy mã") */}
                <div className="pt-2 sm:pt-4 mt-auto">
                  <button
                    type="button"
                    onClick={copyCode}
                    disabled={!code || secondsRemaining <= 0}
                    className={cn(
                      "flex h-11 sm:h-12 w-full items-center justify-center gap-2 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-semibold transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40",
                      !code
                        ? "border border-[rgba(215,175,100,0.25)] bg-[#1b1510]/80 text-[#8f7d6a]"
                        : copied
                        ? "border border-[rgba(100,119,91,0.8)] bg-[#536952] text-[#f7eedf] shadow-[0_0_12px_rgba(100,119,91,0.4)]"
                        : "border border-[rgba(215,175,100,0.4)] bg-[#251d16] hover:bg-[#2e241c] hover:border-[#e5be7a] text-[#e5be7a] shadow-sm",
                    )}
                  >
                    {copied ? (
                      <>
                        <Check className="h-4 w-4 text-white" />
                        <span>Đã chép</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4 text-[#d4b075]" />
                        <span>Sao chép</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Support Pill: Zalo 0368878419 */}
        <footer id="support" className="mt-6 sm:mt-7 text-center">
          <a
            href="https://zalo.me/0368878419"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-full border border-[rgba(230,185,105,0.45)] bg-[#1b1510]/90 px-5 py-2 text-xs sm:text-sm font-semibold text-[#d4b075] shadow-lg shadow-black/50 backdrop-blur-md transition-all hover:border-[#e5be7a] hover:shadow-[0_0_16px_rgba(229,185,103,0.3)] hover:text-[#f7eedf]"
          >
            <span className="h-2 w-2 rounded-full bg-[#e5be7a] shadow-[0_0_8px_#e5be7a] animate-pulse" />
            <span className="text-[#cfbaa0] font-normal">Support:</span>
            <strong className="font-mono tracking-wide underline underline-offset-4 decoration-[#e5be7a]/60 hover:decoration-[#e5be7a]">
              0368878419
            </strong>
          </a>
        </footer>
      </div>
    </div>
  );
}
