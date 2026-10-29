"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import {
  KeyRound,
  ShieldCheck,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowLeft,
  ArrowRight,
  AlertCircle,
  LoaderCircle,
} from "lucide-react";
import { preauthCsrfHeader } from "@/lib/client/csrf";
import { AdminThemeToggle } from "@/components/admin/AdminTheme";
import { AccReLogo } from "@/components/brand/AccReLogo";

function readCookie(name: string) {
  return (
    document.cookie
      .split("; ")
      .find((item) => item.startsWith(`${name}=`))
      ?.split("=")[1] ?? ""
  );
}

export function AdminLoginForm({ initialStep = "PASSWORD" }: { initialStep?: "PASSWORD" | "MFA" }) {
  const [step, setStep] = useState<"PASSWORD" | "MFA">(initialStep);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15_000);

    try {
      const csrf =
        step === "PASSWORD"
          ? await preauthCsrfHeader(controller.signal)
          : { "x-csrf-token": decodeURIComponent(readCookie("admin_csrf")) };
      const response = await fetch(
        step === "PASSWORD" ? "/api/admin/auth/login" : "/api/admin/auth/mfa",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...csrf,
          },
          body: JSON.stringify(step === "PASSWORD" ? { email: email.trim(), password } : { token: token.trim() }),
          signal: controller.signal,
        },
      );
      const result = await response.json().catch(() => ({ message: "Không thể đọc phản hồi đăng nhập" }));
      if (!response.ok) {
        if (step === "MFA" && (response.status === 401 || response.status === 403)) {
          setToken("");
          setStep("PASSWORD");
          setError("Phiên xác thực đã hết hạn. Vui lòng đăng nhập lại bằng email và mật khẩu.");
          window.history.replaceState(null, "", "/admin-login");
          return;
        }
        setError(typeof result.message === "string" ? result.message : "Đăng nhập không thành công");
        return;
      }
      if (step === "PASSWORD") {
        setPassword("");
        setStep("MFA");
        return;
      }
      window.location.assign("/admin");
    } catch (submitError) {
      setError(
        submitError instanceof DOMException && submitError.name === "AbortError"
          ? "Hệ thống phản hồi quá chậm. Vui lòng thử lại."
          : "Không thể kết nối máy chủ. Vui lòng thử lại.",
      );
    } finally {
      window.clearTimeout(timeout);
      setBusy(false);
    }
  }

  return (
    <main className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[radial-gradient(120%_60%_at_0%_0%,rgba(56,189,248,0.06),transparent_55%),radial-gradient(90%_50%_at_100%_100%,rgba(213,176,120,0.06),transparent_55%),linear-gradient(180deg,#0a0f1d_0%,#101728_50%,#090d18_100%)] px-4 py-8 text-slate-100">
      {/* Ambient background glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/3 h-[280px] w-[460px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-500/10 blur-[110px]"
      />

      {/* Top controls: Home link & Theme Toggle */}
      <header className="absolute inset-x-0 top-0 flex items-center justify-between p-4 sm:p-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
        >
          <ArrowLeft size={14} />
          <span>Trang chủ</span>
        </Link>
        <AdminThemeToggle />
      </header>

      {/* Login Card */}
      <div className="relative z-10 w-full max-w-[390px]">
        <div className="rounded-2xl border border-white/10 bg-[#12192c]/95 p-7 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-xl sm:p-8">
          {/* Brand header - centered & balanced */}
          <div className="mb-6 flex flex-col items-center justify-center text-center">
            <Link href="/" className="inline-flex items-center justify-center transition-transform hover:scale-105">
              <AccReLogo markClassName="h-11 w-11 text-[1.3rem]" tone="light" />
            </Link>
            <h1 className="mt-4 text-xl font-bold tracking-tight text-white">
              {step === "PASSWORD" ? "Đăng nhập" : "Mã xác thực 2FA"}
            </h1>
          </div>

          {/* Form */}
          <form className="space-y-4" onSubmit={submit}>
            {step === "PASSWORD" ? (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Email
                  </label>
                  <div className="relative">
                    <Mail
                      size={16}
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      autoComplete="username"
                      className="h-11 w-full rounded-xl border border-white/10 bg-white/[0.04] pl-10 pr-3 text-sm text-white placeholder-slate-500 outline-none transition focus:border-emerald-500/60 focus:bg-white/[0.07] focus:ring-2 focus:ring-emerald-500/20"
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@accre.vn"
                      required
                      type="email"
                      value={email}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Mật khẩu
                  </label>
                  <div className="relative">
                    <Lock
                      size={16}
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      autoComplete="current-password"
                      className="h-11 w-full rounded-xl border border-white/10 bg-white/[0.04] pl-10 pr-10 text-sm text-white placeholder-slate-500 outline-none transition focus:border-emerald-500/60 focus:bg-white/[0.07] focus:ring-2 focus:ring-emerald-500/20"
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••"
                      required
                      type={showPassword ? "text" : "password"}
                      value={password}
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition hover:text-white"
                      onClick={() => setShowPassword((prev) => !prev)}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Mã 6 chữ số
                </label>
                <div className="relative">
                  <KeyRound
                    size={16}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    autoComplete="one-time-code"
                    autoFocus
                    className="h-12 w-full rounded-xl border border-white/10 bg-white/[0.04] pl-10 pr-3 font-mono text-center text-xl font-bold tracking-[0.35em] text-white placeholder-slate-600 outline-none transition focus:border-emerald-500/60 focus:bg-white/[0.07] focus:ring-2 focus:ring-emerald-500/20"
                    inputMode="numeric"
                    maxLength={6}
                    onChange={(e) => setToken(e.target.value.replace(/\D/g, ""))}
                    pattern="[0-9]{6}"
                    placeholder="000000"
                    required
                    value={token}
                  />
                </div>
                <div className="mt-2 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setStep("PASSWORD");
                      setError("");
                    }}
                    className="inline-flex items-center gap-1 text-xs text-slate-400 transition hover:text-white"
                  >
                    <ArrowLeft size={13} />
                    <span>Đổi tài khoản khác</span>
                  </button>
                </div>
              </div>
            )}

            {/* Error Message */}
            {error ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300 animate-in fade-in duration-200"
              >
                <AlertCircle size={16} className="shrink-0 text-rose-400 mt-0.5" />
                <p className="leading-relaxed">{error}</p>
              </div>
            ) : null}

            {/* Submit Button */}
            <button
              className="group relative mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 font-semibold text-slate-950 shadow-[0_4px_16px_rgba(16,185,129,0.35)] transition-all hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
              disabled={busy}
              type="submit"
            >
              {busy ? (
                <>
                  <LoaderCircle size={16} className="animate-spin" />
                  <span>Đang kiểm tra…</span>
                </>
              ) : step === "PASSWORD" ? (
                <>
                  <span>Tiếp tục</span>
                  <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
                </>
              ) : (
                <>
                  <ShieldCheck size={16} />
                  <span>Xác thực</span>
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
