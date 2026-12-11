"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { csrfHeader } from "@/lib/client/csrf";
import styles from "./customer-email-prompt.module.css";

const DISMISS_KEY = "accre-email-prompt-dismissed";

type Step = "email" | "code" | "done";

async function readMessage(response: Response, fallback: string) {
  const body = await response.json().catch(() => null) as { message?: unknown } | null;
  return typeof body?.message === "string" && body.message ? body.message : fallback;
}

/**
 * Shown to signed-in customers whose account has no email yet (accounts the
 * shop created with only phone + password). Lets them link and verify an
 * email so they can reset a forgotten password themselves.
 */
export function CustomerEmailPrompt() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!csrfHeader("customer_csrf")["x-csrf-token"]) return;
    try { if (sessionStorage.getItem(DISMISS_KEY)) return; } catch { /* storage blocked */ }
    const controller = new AbortController();
    fetch("/api/auth/email", { cache: "no-store", signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then((body: { ok?: boolean; hasEmail?: boolean } | null) => {
        if (body?.ok && body.hasEmail === false) setOpen(true);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open, step]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown(value => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const dismiss = useCallback(() => {
    try { sessionStorage.setItem(DISMISS_KEY, "1"); } catch { /* storage blocked */ }
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") dismiss(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, dismiss]);

  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    if (busy || cooldown > 0) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/auth/email/code", {
        method: "POST",
        headers: { "content-type": "application/json", ...csrfHeader("customer_csrf") },
        body: JSON.stringify({ email }),
      });
      if (!response.ok) {
        setError(await readMessage(response, "Chưa gửi được mã. Vui lòng thử lại."));
        return;
      }
      setNotice(await readMessage(response, "Đã gửi mã xác thực tới email."));
      setCode("");
      setCooldown(60);
      setStep("code");
    } catch {
      setError("Không kết nối được. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/email/verify", {
        method: "POST",
        headers: { "content-type": "application/json", ...csrfHeader("customer_csrf") },
        body: JSON.stringify({ code }),
      });
      if (!response.ok) {
        setError(await readMessage(response, "Mã chưa đúng. Vui lòng thử lại."));
        return;
      }
      setStep("done");
    } catch {
      setError("Không kết nối được. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <div className={styles.backdrop} role="presentation" onClick={event => { if (event.target === event.currentTarget) dismiss(); }}>
      <section className={styles.card} role="dialog" aria-modal="true" aria-labelledby="customer-email-title">
        <p className={styles.eyebrow}>Bảo vệ tài khoản</p>
        {step === "done" ? (
          <>
            <h2 id="customer-email-title" className={styles.title}>Đã liên kết email</h2>
            <p className={styles.text}>
              Email <strong>{email}</strong> đã được gắn với tài khoản. Khi quên mật khẩu, bạn có thể tự lấy lại qua email này.
            </p>
            <button type="button" className={styles.primary} onClick={() => setOpen(false)}>Xong</button>
          </>
        ) : step === "email" ? (
          <form onSubmit={sendCode}>
            <h2 id="customer-email-title" className={styles.title}>Thêm email cho tài khoản</h2>
            <p className={styles.text}>
              Tài khoản của bạn chưa có email. Thêm email để <strong>tự lấy lại mật khẩu</strong> khi quên, không cần nhắn shop.
            </p>
            <label className={styles.label} htmlFor="customer-email-input">Email</label>
            <input
              ref={inputRef}
              id="customer-email-input"
              className={styles.input}
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="ban@gmail.com"
              required
              maxLength={254}
              value={email}
              onChange={event => setEmail(event.target.value)}
            />
            {error ? <p className={styles.error} role="alert">{error}</p> : null}
            <button type="submit" className={styles.primary} disabled={busy || !email.trim()}>
              {busy ? "Đang gửi mã…" : "Gửi mã xác thực"}
            </button>
            <button type="button" className={styles.secondary} onClick={dismiss}>Để sau</button>
          </form>
        ) : (
          <form onSubmit={verify}>
            <h2 id="customer-email-title" className={styles.title}>Nhập mã xác thực</h2>
            <p className={styles.text}>{notice || "Đã gửi mã xác thực tới email."} Mã gồm 6 số, gửi tới <strong>{email}</strong>.</p>
            <label className={styles.label} htmlFor="customer-email-code">Mã xác thực</label>
            <input
              ref={inputRef}
              id="customer-email-code"
              className={`${styles.input} ${styles.code}`}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              value={code}
              onChange={event => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            />
            {error ? <p className={styles.error} role="alert">{error}</p> : null}
            <button type="submit" className={styles.primary} disabled={busy || code.length !== 6}>
              {busy ? "Đang xác thực…" : "Xác nhận"}
            </button>
            <div className={styles.row}>
              <button type="button" className={styles.link} onClick={() => { setStep("email"); setError(""); }}>Đổi email</button>
              <button type="button" className={styles.link} disabled={busy || cooldown > 0} onClick={() => void sendCode()}>
                {cooldown > 0 ? `Gửi lại sau ${cooldown}s` : "Gửi lại mã"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
