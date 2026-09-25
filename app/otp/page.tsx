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
  Sun,
  Moon,
  ShieldCheck,
} from "lucide-react";

export const dynamic = "force-dynamic";

export default function PublicOtpLookupPage() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(0);
  const [cooldownRemaining, setCooldownRemaining] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [lastRequestedEmail, setLastRequestedEmail] = useState<string>("");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const inputRef = useRef<HTMLInputElement>(null);

  // Initialize theme from localStorage or system preference
  useEffect(() => {
    const saved = localStorage.getItem("accre_otp_theme") as "light" | "dark" | null;
    if (saved) {
      setTheme(saved);
      document.documentElement.classList.toggle("dark", saved === "dark");
    } else if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
      setTheme("dark");
      document.documentElement.classList.add("dark");
    }
  }, []);

  const toggleTheme = () => {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    localStorage.setItem("accre_otp_theme", next);
    document.documentElement.classList.toggle("dark", next === "dark");
  };

  const autoRefreshingRef = useRef(false);

  // Countdown timer effect for OTP code validity (30s) with auto-refresh
  useEffect(() => {
    if (secondsRemaining <= 0) {
      // Auto-refresh fresh 30s code when previous cycle ends
      if (code && lastRequestedEmail && !loading && !autoRefreshingRef.current) {
        autoRefreshingRef.current = true;
        fetchOtp(lastRequestedEmail, true).finally(() => {
          setTimeout(() => {
            autoRefreshingRef.current = false;
          }, 1000);
        });
      }
      return;
    }

    const timer = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [secondsRemaining, code, lastRequestedEmail, loading]);

  // Anti-spam button cooldown timer (5s)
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

  const fetchOtp = async (targetEmail?: string, isAuto = false) => {
    if (!isAuto && cooldownRemaining > 0) return;
    const emailToUse = (targetEmail ?? email).trim();
    if (!emailToUse) {
      if (!isAuto) {
        setError("Vui lòng nhập email.");
        inputRef.current?.focus();
      }
      return;
    }

    if (!isAuto) {
      setLoading(true);
      setError(null);
      setCopied(false);
    }

    try {
      const res = await fetch("/api/otp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: emailToUse }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (!isAuto) {
          setCode(null);
          setSecondsRemaining(0);
          if (res.status === 429) {
            const waitSec = Number(data.retryAfter) || 5;
            setCooldownRemaining(waitSec);
            setError(data.message || `Vui lòng đợi ${waitSec} giây trước khi yêu cầu mã tiếp.`);
          } else {
            setError(data.message || "Không tìm thấy mã cho email này.");
          }
        }
        return;
      }

      setCode(data.code);
      // Luôn cho người dùng trọn vẹn 30 giây để thao tác
      setSecondsRemaining(30);
      setLastRequestedEmail(emailToUse);
      if (!isAuto) {
        // Start 5s debounce on button to avoid accidental double-clicks
        setCooldownRemaining(5);
      }
    } catch {
      if (!isAuto) {
        setCode(null);
        setError("Lỗi kết nối máy chủ.");
      }
    } finally {
      if (!isAuto) {
        setLoading(false);
      }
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

  const progressPercent = Math.max(0, Math.min(100, (secondsRemaining / 30) * 100));

  return (
    <div
      className={`relative min-h-screen font-sans flex flex-col items-center justify-center p-3 sm:p-6 transition-colors duration-200 select-none overflow-x-hidden ${
        theme === "dark" ? "bg-[#0b0f19] text-slate-100" : "bg-[#f4f6fa] text-slate-900"
      }`}
    >
      {/* Top & Bottom Accent Lines (Thick, bold framing lines) */}
      <div className="fixed top-0 inset-x-0 h-2.5 sm:h-3 bg-slate-950 dark:bg-slate-800 z-50 pointer-events-none" />
      <div className="fixed bottom-0 inset-x-0 h-2.5 sm:h-3 bg-slate-950 dark:bg-slate-800 z-50 pointer-events-none" />

      {/* Clean, Minimalist Ambient Background (Linear/Stripe style) */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        {/* Subtle Ambient Radial Lighting */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_0%,rgba(255,255,255,0.95)_0%,rgba(241,245,249,0.7)_60%,rgba(226,232,240,0.5)_100%)] dark:bg-[radial-gradient(ellipse_80%_60%_at_50%_0%,rgba(30,41,59,0.4)_0%,rgba(15,23,42,0.85)_60%,rgba(11,15,25,1)_100%)]"
        />

        {/* Delicate, Clean Micro-Grid (Ultra subtle texture, no visual clutter) */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(#0f172a_1px,transparent_1px)] dark:bg-[radial-gradient(#94a3b8_1px,transparent_1px)] [background-size:28px_28px] opacity-[0.04] dark:opacity-[0.07] [mask-image:radial-gradient(ellipse_75%_65%_at_50%_45%,#000_30%,transparent_85%)]"
        />
      </div>

      {/* FOREGROUND CONTENT LAYER (z-10) */}
      <div className="relative z-10 w-full flex flex-col items-center">
        {/* Top Toolbar: Simple Clean Theme Switcher */}
        <div className="w-full max-w-[660px] mb-3 flex items-center justify-end px-1">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Đổi giao diện sáng/tối"
            className="w-9 h-9 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white/90 dark:bg-[#111827]/90 backdrop-blur-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition flex items-center justify-center cursor-pointer shadow-xs"
          >
            {theme === "dark" ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
          </button>
        </div>

        <main className="w-full max-w-[660px]">
          {/* Main Card: Crisp, clean 2-column layout */}
          <div className="bg-white dark:bg-[#111827] rounded-2xl sm:rounded-3xl border border-slate-200/90 dark:border-slate-800/90 border-t-[3px] border-t-slate-950 dark:border-t-slate-700 shadow-[0_12px_36px_-8px_rgba(15,23,42,0.06)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.5)] overflow-hidden transition-all duration-200">
            <div className="grid grid-cols-2 divide-x divide-slate-100 dark:divide-slate-800/80 items-stretch">
              
              {/* Left Column: Logo, Email Input & "Lấy mã" */}
              <div className="p-3.5 sm:p-7 flex flex-col justify-between h-full space-y-3 sm:space-y-5">
                <div className="space-y-3 sm:space-y-4">
                  {/* Brand Header */}
                  <div className="flex items-center gap-2 sm:gap-3">
                    <div className="relative w-9 h-9 sm:w-12 sm:h-12 rounded-full overflow-hidden shrink-0 shadow-xs bg-[#0e1421] ring-2 ring-slate-900/10 dark:ring-slate-700/60">
                      <Image
                        src="/brand/logo.png"
                        alt="Logo"
                        width={48}
                        height={48}
                        className="w-full h-full object-contain"
                        priority
                      />
                    </div>
                    <h1 className="text-sm sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight truncate">
                      Mã OTP
                    </h1>
                  </div>

                  {/* Inline Error */}
                  {error && (
                    <div
                      role="alert"
                      className="p-2 sm:p-2.5 rounded-lg sm:rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70 text-rose-700 dark:text-rose-300 text-[11px] sm:text-xs flex items-start gap-1.5"
                    >
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-500 mt-0.5" />
                      <span className="flex-1 leading-snug break-words">{error}</span>
                    </div>
                  )}

                  {/* Email Input */}
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-2.5 sm:pl-3.5 flex items-center pointer-events-none text-slate-400 dark:text-slate-500">
                      <Mail className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </div>
                    <input
                      ref={inputRef}
                      id="account-email"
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
                      className="w-full h-11 sm:h-12 pl-8 sm:pl-10 pr-2 sm:pr-3 bg-white dark:bg-[#162032] border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs sm:text-base text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-slate-950 dark:focus:border-slate-400 transition-colors"
                    />
                  </div>
                </div>

                {/* Action Button: "Lấy mã" */}
                <div className="pt-2 sm:pt-4 mt-auto">
                  <button
                    type="button"
                    onClick={() => fetchOtp()}
                    disabled={loading || !email.trim() || cooldownRemaining > 0}
                    className="w-full h-11 sm:h-12 bg-slate-950 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-200 active:scale-[0.99] disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-600 text-white dark:text-slate-950 font-semibold text-xs sm:text-base rounded-xl transition-all flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer disabled:cursor-not-allowed shadow-xs"
                  >
                    {cooldownRemaining > 0 ? (
                      <>
                        <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 dark:text-slate-500" />
                        <span>Đợi ({cooldownRemaining}s)</span>
                      </>
                    ) : loading ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-spin text-slate-400 dark:text-slate-600" />
                        <span>Đang lấy...</span>
                      </>
                    ) : (
                      <span>Lấy mã</span>
                    )}
                  </button>
                </div>
              </div>

              {/* Right Column: OTP Code Display & ONLY 1 Button "Sao chép" */}
              <div className="p-3.5 sm:p-7 bg-slate-50/60 dark:bg-[#0c121e] flex flex-col justify-between h-full space-y-3 sm:space-y-5">
                <div className="space-y-2 sm:space-y-3">
                  {/* Account identifier or waiting status */}
                  <div
                    className="text-center text-[11px] sm:text-sm font-mono text-slate-500 dark:text-slate-400 truncate h-5 flex items-center justify-center"
                    title={lastRequestedEmail || "Chưa có mã"}
                  >
                    {lastRequestedEmail || "Chưa có mã"}
                  </div>

                  {/* Digits Display Panel */}
                  <div className="bg-white dark:bg-[#162032] rounded-xl sm:rounded-2xl py-2.5 sm:py-3.5 px-2 sm:px-3 border border-slate-200/90 dark:border-slate-700/80 text-center select-all shadow-xs">
                    {code ? (
                      <>
                        <div className="flex items-center justify-center gap-1 sm:gap-2 font-mono transition-colors duration-300">
                          <span
                            className={`text-xl sm:text-3xl font-bold tracking-normal sm:tracking-wider transition-colors duration-300 ${
                              secondsRemaining > 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400"
                            }`}
                          >
                            {code.slice(0, 3)}
                          </span>
                          <span
                            className={`font-bold text-lg sm:text-2xl transition-colors duration-300 ${
                              secondsRemaining > 0
                                ? "text-emerald-300 dark:text-emerald-700"
                                : "text-rose-300 dark:text-rose-700"
                            }`}
                          >
                            ·
                          </span>
                          <span
                            className={`text-xl sm:text-3xl font-bold tracking-normal sm:tracking-wider transition-colors duration-300 ${
                              secondsRemaining > 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400"
                            }`}
                          >
                            {code.slice(3, 6)}
                          </span>
                        </div>

                        {/* Mini countdown bar */}
                        <div className="mt-2 sm:mt-3 px-1 sm:px-2 space-y-1">
                          <div className="w-full h-1 sm:h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-1000 ease-linear ${
                                secondsRemaining > 10
                                  ? "bg-emerald-500"
                                  : secondsRemaining > 5
                                  ? "bg-amber-500"
                                  : "bg-rose-500"
                              }`}
                              style={{ width: `${progressPercent}%` }}
                            />
                          </div>
                          <div
                            className={`flex items-center justify-center gap-1 text-[11px] sm:text-sm font-mono transition-colors duration-300 ${
                              secondsRemaining > 0
                                ? "text-slate-500 dark:text-slate-400"
                                : "text-rose-600 dark:text-rose-400 font-semibold"
                            }`}
                          >
                            <Clock
                              className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${
                                secondsRemaining > 0
                                  ? "text-slate-400 dark:text-slate-500"
                                  : "text-rose-500 dark:text-rose-400"
                              }`}
                            />
                            <span>{secondsRemaining > 0 ? `${secondsRemaining}s` : "Hết hạn"}</span>
                          </div>
                        </div>
                      </>
                    ) : (
                      /* Initial empty placeholder (Visible from start on all screens) */
                      <div className="py-2.5 sm:py-4">
                        <div className="text-lg sm:text-2xl font-mono font-semibold tracking-widest text-slate-300 dark:text-slate-700">
                          ··· ···
                        </div>
                        <div className="text-[10px] sm:text-xs font-mono text-slate-400 dark:text-slate-600 mt-1">
                          Chờ lấy mã
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Button: ONLY 1 Button "Sao chép" (Mirroring "Lấy mã") */}
                <div className="pt-2 sm:pt-4 mt-auto">
                  <button
                    type="button"
                    onClick={copyCode}
                    disabled={!code}
                    className={`w-full h-11 sm:h-12 font-semibold text-xs sm:text-base rounded-xl transition-all flex items-center justify-center gap-1.5 sm:gap-2 active:scale-[0.98] ${
                      !code
                        ? "bg-slate-100 dark:bg-slate-800/80 text-slate-400 dark:text-slate-600 cursor-not-allowed"
                        : copied
                        ? "bg-emerald-600 text-white shadow-xs"
                        : "bg-slate-950 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-200 text-white dark:text-slate-950 cursor-pointer shadow-xs"
                    }`}
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white" />
                        <span>Đã chép</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        <span>Sao chép</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

            </div>
          </div>

          {/* Footer with Zalo 0368878419 */}
          <footer className="mt-6 sm:mt-7 text-center">
            <a
              href="https://zalo.me/0368878419"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#0068FF]/10 dark:bg-[#0068FF]/15 hover:bg-[#0068FF]/20 dark:hover:bg-[#0068FF]/25 text-[#0068FF] dark:text-[#60a5fa] border border-[#0068FF]/30 dark:border-[#0068FF]/40 text-xs sm:text-sm font-semibold transition group shadow-2xs"
            >
              <span className="w-2 h-2 rounded-full bg-[#0068FF] animate-pulse" />
              <span>Support:</span>
              <strong className="font-mono tracking-wide underline group-hover:opacity-90">0368878419</strong>
            </a>
          </footer>
        </main>
      </div>
    </div>
  );
}
