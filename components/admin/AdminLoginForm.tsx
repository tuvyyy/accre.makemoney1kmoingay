"use client";

import { FormEvent, useState } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { preauthCsrfHeader } from "@/lib/client/csrf";
import { AdminThemeToggle } from "@/components/admin/AdminTheme";

function readCookie(name: string) {
  return document.cookie.split("; ").find((item) => item.startsWith(`${name}=`))?.split("=").slice(1).join("=") ?? "";
}

export function AdminLoginForm({ initialStep = "PASSWORD" }: { initialStep?: "PASSWORD" | "MFA" }) {
  const [step, setStep] = useState<"PASSWORD" | "MFA">(initialStep);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
      const csrf = step === "PASSWORD" ? await preauthCsrfHeader(controller.signal) : { "x-csrf-token": decodeURIComponent(readCookie("admin_csrf")) };
      const response = await fetch(step === "PASSWORD" ? "/api/admin/auth/login" : "/api/admin/auth/mfa", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...csrf,
        },
        body: JSON.stringify(step === "PASSWORD" ? { email, password } : { token }),
        signal: controller.signal,
      });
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
      setError(submitError instanceof DOMException && submitError.name === "AbortError"
        ? "Hệ thống phản hồi quá chậm. Vui lòng thử lại."
        : "Không thể kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      window.clearTimeout(timeout);
      setBusy(false);
    }
  }

  return (
    <main className="relative grid min-h-screen place-items-center bg-cloud px-4 text-ink">
      <div className="absolute right-4 top-4 rounded-md bg-ink p-1">
        <AdminThemeToggle />
      </div>
      <form className="w-full max-w-sm border border-slate-200 bg-white p-7 shadow-soft" onSubmit={submit}>
        <div className="mb-6 flex items-center gap-3">
          {step === "PASSWORD" ? <KeyRound aria-hidden size={22} /> : <ShieldCheck aria-hidden size={22} />}
          <h1 className="text-xl font-semibold">{step === "PASSWORD" ? "Admin sign in" : "Verify MFA"}</h1>
        </div>
        {step === "PASSWORD" ? (
          <div className="space-y-4">
            <label className="block text-sm">Email<input autoComplete="username" className="mt-1 h-11 w-full border border-slate-300 bg-white px-3" onChange={(e) => setEmail(e.target.value)} required type="email" value={email} /></label>
            <label className="block text-sm">Password<input autoComplete="current-password" className="mt-1 h-11 w-full border border-slate-300 bg-white px-3" onChange={(e) => setPassword(e.target.value)} required type="password" value={password} /></label>
          </div>
        ) : (
          <label className="block text-sm">Authenticator code<input autoComplete="one-time-code" className="mt-1 h-11 w-full border border-slate-300 bg-white px-3 font-mono" inputMode="numeric" maxLength={6} onChange={(e) => setToken(e.target.value.replace(/\D/g, ""))} pattern="[0-9]{6}" required value={token} /></label>
        )}
        {error ? <p className="mt-4 text-sm text-red-400" role="alert">{error}</p> : null}
        <button className="mt-6 h-11 w-full bg-emerald-500 font-semibold text-slate-950 disabled:opacity-50" disabled={busy} type="submit">{busy ? "Checking..." : step === "PASSWORD" ? "Continue" : "Verify"}</button>
      </form>
    </main>
  );
}
