"use client";

import { Fragment, useState, useEffect, useRef, type ReactNode } from "react";
import Image from "next/image";
import {
  Mail,
  Copy,
  Check,
  RefreshCw,
  AlertCircle,
  Clock,
  ChevronDown,
  LogOut,
} from "lucide-react";
import { VintageFrame } from "@/components/vintage/VintageFrame";
import { OtpPreviewBanner } from "@/components/otp/OtpMaintenance";
import { useAssignedOtpAccounts, type OtpAccountSnapshot } from "@/components/otp/useAssignedOtpAccounts";
import { grantDisplay } from "@/lib/otp/grant-display";
import { customerPlanDisplay } from "@/lib/chatgpt-monitor/customer-plan-display";
import { grantIsUsable } from "@/lib/otp/portal-policy";
import loginStyles from "@/components/shop/login-screen.module.css";
import otpStyles from "@/components/otp/otp-code.module.css";
import headerStyles from "@/components/otp/otp-header.module.css";
import { csrfHeader } from "@/lib/client/csrf";
import { cn } from "@/lib/utils";

const HEADING_FONT = 'var(--font-vintage-heading), "Cinzel", "Playfair Display", Georgia, serif';
const BRICK_BUTTON = {
  color: "#fbf1de",
  background: "linear-gradient(180deg, #8f4434 0%, #7e3b2d 100%)",
  boxShadow: "inset 0 1px 0 rgba(255, 220, 190, 0.25), 0 3px 8px rgba(58, 40, 23, 0.35)",
  border: "1px solid #5f2a1f",
} as const;
const AUTO_REFRESH_LIMIT = 3;
const RING_LENGTH = 2 * Math.PI * 10;
// Server allows one OTP request per account every 20s (OTP_REQUEST_COOLDOWN_SECONDS).
const SERVER_COOLDOWN_MS = 21_000;
const TONE_TEXT: Record<string, string> = {
  active: "text-[#4f6b3a]",
  soon: "text-[#9a6a14]",
  expired: "text-[#a3392a]",
  muted: "text-[#7a5a3a]",
};

export default function PublicOtpLookupPage({
  authenticated = false,
  maintenancePreview = false,
  initialAccounts,
  header,
}: {
  authenticated?: boolean;
  maintenancePreview?: boolean;
  initialAccounts: OtpAccountSnapshot;
  header?: ReactNode;
}) {
  const [selectedId, setSelectedId] = useState(() => initialAccounts.grants.find(grant =>
    grantIsUsable(grant, initialAccounts.now),
  )?.id ?? initialAccounts.grants[0]?.id ?? "");
  const { grants, now, refreshFailed } = useAssignedOtpAccounts(initialAccounts);
  const selectedGrant = selectedId
    ? grants.find(grant => grant.id === selectedId)
    : grants.find(grant => grantIsUsable(grant, now)) ?? grants[0];
  const email = selectedGrant?.email ?? "";
  const accountStatus = selectedGrant ? grantDisplay(selectedGrant, now) : null;
  const plusStatus = customerPlanDisplay(selectedGrant?.plus, now);
  const canUseAccount = Boolean(selectedGrant && grantIsUsable(selectedGrant, now));
  const [code, setCode] = useState<string | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(0);
  const [codeTimestamp, setCodeTimestamp] = useState<number>(0);
  const [cooldownRemaining, setCooldownRemaining] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [lastRequestedEmail, setLastRequestedEmail] = useState<string>("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [autoRefreshes, setAutoRefreshes] = useState(0);
  const [nextCode, setNextCode] = useState<{ code: string; period: number } | null>(null);
  const [codePeriod, setCodePeriod] = useState(30);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const selectRef = useRef<HTMLSelectElement>(null);
  const lastRequestAtRef = useRef(0);
  const fetchOtpRef = useRef<(auto?: boolean) => Promise<void>>(async () => undefined);

  const changeAccount = (id: string) => {
    setSelectedId(id);
    setAutoRefreshes(0);
    setNextCode(null);
    setCode(null);
    setCodeTimestamp(0);
    setSecondsRemaining(0);
    setLastRequestedEmail("");
    setCopied(false);
    setError(null);
    setDropdownOpen(false);
    if (selectRef.current) {
      selectRef.current.value = id;
    }
  };

  // Close custom dropdown on outside click or escape key
  useEffect(() => {
    if (!dropdownOpen) return;
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [dropdownOpen]);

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

  const fetchOtp = async (auto = false) => {
    if ((!auto && cooldownRemaining > 0) || !canUseAccount) return;
    const emailToUse = email.trim();
    if (!emailToUse) {
      setError("Vui lòng chọn tài khoản đã được cấp.");
      selectRef.current?.focus();
      return;
    }

    if (selectedGrant) setSelectedId(selectedGrant.id);
    if (!auto) setAutoRefreshes(0);
    lastRequestAtRef.current = Date.now();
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
        setNextCode(null);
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
      const period = Math.max(1, Math.min(300, Number(data.period) || 30));
      setNextCode(typeof data.nextCode === "string" && data.nextCode ? { code: data.nextCode, period } : null);
      setCodePeriod(period);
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

  useEffect(() => {
    fetchOtpRef.current = fetchOtp;
  });

  // When the current TOTP window ends, switch to the next code a few times while
  // the tab is visible: instantly from the prefetched next code, otherwise by a
  // new request once the server's per-account cooldown has passed.
  const autoRefreshPending = Boolean(code && canUseAccount) && codeTimestamp > 0 && secondsRemaining <= 0
    && autoRefreshes < AUTO_REFRESH_LIMIT && !loading && !error;
  useEffect(() => {
    if (!autoRefreshPending) return;
    const delay = nextCode ? 0 : Math.max(0, lastRequestAtRef.current + SERVER_COOLDOWN_MS - Date.now());
    const timer = window.setTimeout(() => {
      if (document.visibilityState !== "visible") {
        setAutoRefreshes(AUTO_REFRESH_LIMIT);
        return;
      }
      setAutoRefreshes((count) => count + 1);
      if (nextCode) {
        setCode(nextCode.code);
        setNextCode(null);
        setCopied(false);
        setSecondsRemaining(nextCode.period);
        setCodePeriod(nextCode.period);
        setCodeTimestamp((timestamp) => timestamp + nextCode.period * 1000);
        return;
      }
      void fetchOtpRef.current(true);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [autoRefreshPending, nextCode]);

  const copyCode = async () => {
    if (!code || !canUseAccount) return;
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

  const progress = Math.max(0, Math.min(1, secondsRemaining / codePeriod));
  const showCode = Boolean(code && canUseAccount);
  const phase: "empty" | "loading" | "live" | "switching" | "expired" = !showCode
    ? loading ? "loading" : "empty"
    : secondsRemaining > 0 ? "live"
    : autoRefreshPending || loading ? "switching" : "expired";

  return (
    <div
      className={cn("relative min-h-[100dvh] w-full flex flex-col items-center justify-center p-4 sm:p-6 select-none overflow-x-hidden", header ? headerStyles.page : null)}
      style={{
        backgroundColor: "#14100c",
        backgroundImage: `
          radial-gradient(circle at 50% 50%, rgba(215, 175, 100, 0.05), transparent 55%),
          linear-gradient(180deg, #18130e 0%, #120e0b 100%)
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

      {/* Storefront menu; it carries its own account and logout controls */}
      {header && (
        <div className={headerStyles.slot}>
          {header}
        </div>
      )}

      {/* Discrete Top-Right Logout Button for authenticated session */}
      {authenticated && !header && (
        <div className="fixed top-4 right-4 z-40">
          <button
            type="button"
            onClick={logout}
            disabled={loggingOut || loading}
            aria-label="Đăng xuất"
            className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(215,175,100,0.3)] bg-[#1a140f]/80 backdrop-blur-md px-3.5 py-1.5 text-xs font-medium text-[#d4b075] transition-all hover:border-[#d4b075] hover:bg-[#251d16] hover:text-[#f7eedf] disabled:opacity-50"
          >
            <LogOut size={13} className="text-[#d4b075]" />
            <span>{loggingOut ? "Đang đăng xuất…" : "Đăng xuất"}</span>
          </button>
        </div>
      )}

      {/* Foreground Content Container */}
      <div className="relative z-10 flex w-full max-w-[720px] flex-col items-center">
        {/* Maintenance Banner */}
        {maintenancePreview && (
          <div className="mb-3 w-full">
            <OtpPreviewBanner />
          </div>
        )}

        {/* Kraft paper OTP ticket */}
        <div className={cn("relative w-full", grants.length === 0 && "max-w-[340px]")}>
          <div
            className="relative w-full rounded-2xl text-[#3a2817]"
            style={{
              backgroundColor: "#e2c69c",
              backgroundImage: 'linear-gradient(rgba(250, 232, 204, 0.5), rgba(236, 210, 172, 0.42)), url("/envelope-textures/paper-main.webp")',
              backgroundSize: "cover",
              boxShadow: "0 30px 64px rgba(0, 0, 0, 0.5), 0 10px 24px rgba(0, 0, 0, 0.3), inset 0 0 0 1px rgba(167, 133, 82, 0.85)",
            }}
          >
            {grants.length === 0 ? (
              <div className="flex flex-col items-center px-7 pb-7 pt-8 text-center">
                <Image src="/envelope/acc-re-wax-seal.webp" alt="" width={64} height={64} className="h-16 w-16 drop-shadow-[0_3px_4px_rgba(58,40,23,0.35)]" unoptimized />
                <h1 className="mt-4 text-2xl font-bold tracking-tight" style={{ fontFamily: HEADING_FONT }}>
                  Chưa có tài khoản
                </h1>
                <p className="mt-1.5 text-sm text-[#7a5a3a]">Nhắn shop để được cấp nhé.</p>
                <a
                  href="https://zalo.me/0368878419"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-6 flex h-12 w-full items-center justify-center rounded-xl text-sm font-bold tracking-wide transition-all active:scale-[0.98]"
                  style={BRICK_BUTTON}
                >
                  Nhắn Zalo shop
                </a>
              </div>
            ) : (
              <div className="relative grid grid-cols-1 sm:grid-cols-[1.08fr_1fr]">
                {/* Desktop perforation */}
                <div className="pointer-events-none absolute inset-y-0 left-[51.92%] z-10 hidden sm:block" aria-hidden="true">
                  <span className="absolute -top-3 left-0 h-6 w-6 -translate-x-1/2 rounded-full bg-[#14100c] shadow-[inset_0_-1px_0_rgba(167,133,82,0.85)]" />
                  <span className="absolute inset-y-5 left-0 border-l-2 border-dashed border-[rgba(122,90,58,0.4)]" />
                  <span className="absolute -bottom-3 left-0 h-6 w-6 -translate-x-1/2 rounded-full bg-[#14100c] shadow-[inset_0_1px_0_rgba(167,133,82,0.85)]" />
                </div>

                {/* Left: account */}
                <div className="flex flex-col gap-5 p-6 sm:p-8">
                  <div className="flex items-center gap-3">
                    <Image src="/envelope/acc-re-wax-seal.webp" alt="" width={48} height={48} className="h-12 w-12 shrink-0 drop-shadow-[0_3px_4px_rgba(58,40,23,0.35)]" unoptimized />
                    <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]" style={{ fontFamily: HEADING_FONT }}>
                      Mã OTP
                    </h1>
                  </div>
                <div ref={dropdownRef} className="relative">
                  <div className="pointer-events-none absolute inset-y-0 left-0 z-10 flex items-center pl-3 sm:pl-3.5 text-[#7e3b2d]">
                    <Mail className="h-4 w-4" />
                  </div>

                  {/* Underlying accessible select that intercepts mouse & touch to trigger custom dropdown */}
                  <select
                    ref={selectRef}
                    id="account-email"
                    aria-label="Tài khoản lấy OTP"
                    value={selectedGrant?.id ?? ""}
                    disabled={loading || grants.length === 0}
                    onChange={(event) => changeAccount(event.target.value)}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      if (!loading && grants.length > 0) {
                        setDropdownOpen((prev) => !prev);
                      }
                    }}
                    onTouchEnd={(event) => {
                      event.preventDefault();
                      if (!loading && grants.length > 0) {
                        setDropdownOpen((prev) => !prev);
                      }
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " " || event.key === "ArrowDown") {
                        event.preventDefault();
                        setDropdownOpen((prev) => !prev);
                      }
                    }}
                    className={cn(
                      "h-11 sm:h-12 w-full min-w-0 cursor-pointer appearance-none truncate rounded-xl border pl-10 pr-9 text-xs sm:text-sm outline-none transition-all disabled:opacity-60 disabled:cursor-not-allowed",
                      dropdownOpen
                        ? "border-[#7e3b2d]/70 bg-[#fbf3e2]/80 text-[#3a2817] ring-1 ring-[#7e3b2d]/20"
                        : "border-[rgba(122,90,58,0.45)] bg-[#fbf3e2]/55 text-[#3a2817] hover:bg-[#fbf3e2]/80 focus:border-[#7e3b2d]/70 focus:ring-1 focus:ring-[#7e3b2d]/20",
                    )}
                  >
                    <option value="" disabled>
                      {grants.length ? "Chọn tài khoản đã cấp" : "Chưa được cấp tài khoản"}
                    </option>
                    {grants.map((grant) => (
                      <option key={grant.id} value={grant.id}>
                        {grant.email}
                      </option>
                    ))}
                  </select>

                  {grants.length > 1 && (
                    <ChevronDown
                      aria-hidden="true"
                      className={cn(
                        "pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7e3b2d] transition-transform duration-200",
                        dropdownOpen && "rotate-180 text-[#9a6a14]",
                      )}
                    />
                  )}

                  {/* Custom Luxury Dropdown Popup Menu */}
                  {dropdownOpen && grants.length > 0 && (
                    <div
                      role="listbox"
                      aria-label="Danh sách tài khoản"
                      style={{
                        backgroundColor: "#f3e6cc",
                        borderColor: "rgba(122, 90, 58, 0.5)",
                        boxShadow: "0 20px 40px rgba(0, 0, 0, 0.45)",
                      }}
                      className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 overflow-hidden rounded-xl border p-1.5 animate-in fade-in zoom-in-95 duration-150"
                    >
                      <div className="flex items-center justify-between border-b border-[rgba(122,90,58,0.25)] px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#8a6a45]">
                        <span>Tài khoản của bạn ({grants.length})</span>
                        <span className="text-[#9c7d58] font-normal normal-case">Nhấn để chọn</span>
                      </div>
                      <div className="max-h-60 space-y-1.5 overflow-y-auto pt-1.5 scrollbar-thin scrollbar-thumb-[#7e3b2d]/30">
                        {grants.map((grant) => {
                          const isSelected = grant.id === selectedGrant?.id;
                          const grantStatus = grantDisplay(grant, now);
                          return (
                            <button
                              key={grant.id}
                              role="option"
                              aria-selected={isSelected}
                              type="button"
                              onClick={() => changeAccount(grant.id)}
                              className={cn(
                                "group flex w-full flex-col gap-1 rounded-xl p-2.5 text-left transition-all",
                                isSelected
                                  ? "border border-[#7e3b2d]/45 bg-[#7e3b2d]/10"
                                  : "border border-[rgba(122,90,58,0.2)] bg-[#fbf3e2]/60 hover:border-[rgba(122,90,58,0.45)] hover:bg-[#fbf3e2]",
                              )}
                            >
                              <div className="flex w-full items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2">
                                  <span
                                    className={cn(
                                      "h-2 w-2 shrink-0 rounded-full",
                                      grantStatus.tone === "active"
                                        ? "bg-[#5d7a45]"
                                        : grantStatus.tone === "soon"
                                        ? "bg-[#b0802a]"
                                        : "bg-[#a3392a]",
                                    )}
                                  />
                                  <span
                                    className={cn(
                                      "truncate text-xs font-mono font-medium",
                                      isSelected ? "text-[#3a2817] font-semibold" : "text-[#4a3522]",
                                    )}
                                  >
                                    {grant.email}
                                  </span>
                                </div>
                                {isSelected && (
                                  <Check className="h-4 w-4 shrink-0 text-[#7e3b2d]" />
                                )}
                              </div>
                              <div className="flex items-center justify-between pl-4 text-[11px]">
                                <span
                                  className={cn(
                                    "font-medium",
                                    grantStatus.tone === "active"
                                      ? "text-[#4f6b3a]"
                                      : grantStatus.tone === "soon"
                                      ? "text-[#9a6a14]"
                                      : grantStatus.tone === "expired"
                                      ? "text-[#a3392a]"
                                      : "text-[#7a5a3a]",
                                  )}
                                >
                                  {grantStatus.label}
                                </span>
                                {grantStatus.deadline && (
                                  <span className="text-[10px] text-[#9c7d58]">
                                    Hạn: {grantStatus.deadline}
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
                  <div>
                    <dl role="status" aria-live="polite" className={cn("grid border-y border-dashed border-[rgba(122,90,58,0.4)] py-3", plusStatus && "grid-cols-2")}>
                      <div className="min-w-0 pr-3">
                        <dt className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8a6a45]">Hạn dùng</dt>
                        <dd className={cn("mt-1 whitespace-nowrap text-[15px] font-semibold", accountStatus ? TONE_TEXT[accountStatus.tone] : TONE_TEXT.muted)} style={{ fontFamily: HEADING_FONT }}>
                          {accountStatus?.label ?? "—"}
                        </dd>
                      </div>
                      {plusStatus && (
                        <div className="min-w-0 border-l border-dashed border-[rgba(122,90,58,0.4)] pl-3" title={plusStatus.checked}>
                          <dt className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8a6a45]">{plusStatus.title.replace("Gói ", "")}</dt>
                          <dd className={cn("mt-1 whitespace-nowrap text-[15px] font-semibold", TONE_TEXT[plusStatus.tone])} style={{ fontFamily: HEADING_FONT }}>
                            {plusStatus.value}
                          </dd>
                        </div>
                      )}
                    </dl>
                    {(plusStatus || refreshFailed) && (
                      <p className="mt-2 text-[11px] text-[#8a6a45]">
                        {refreshFailed ? "Đang hiện thông tin gần nhất." : plusStatus?.checked}
                      </p>
                    )}
                  </div>
                </div>

                {/* Mobile perforation */}
                <div className="pointer-events-none relative mx-0 h-0 sm:hidden" aria-hidden="true">
                  <span className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-[#14100c] shadow-[inset_-1px_0_0_rgba(167,133,82,0.85)]" />
                  <span className="absolute inset-x-5 top-0 border-t-2 border-dashed border-[rgba(122,90,58,0.4)]" />
                  <span className="absolute -right-3 -top-3 h-6 w-6 rounded-full bg-[#14100c] shadow-[inset_1px_0_0_rgba(167,133,82,0.85)]" />
                </div>

                {/* Right: ticket stub with code */}
                <div className="flex flex-col gap-4 p-6 sm:p-8">
                  <button
                    type="button"
                    onClick={copyCode}
                    disabled={phase !== "live"}
                    aria-label={phase === "live" ? (copied ? "Đã chép mã" : `Sao chép mã ${code}`) : "Chưa có mã"}
                    title={lastRequestedEmail || undefined}
                    className={cn(
                      "group flex w-full flex-col items-center justify-center gap-3.5 rounded-xl border px-2.5 py-5 transition-colors disabled:cursor-default sm:flex-1",
                      copied
                        ? "border-[#4f6b3a]/50 bg-[#eef0dc]/55"
                        : phase === "empty"
                        ? "border-dashed border-[rgba(122,90,58,0.32)] bg-[#fbf3e2]/25"
                        : "border-[rgba(122,90,58,0.35)] bg-[#fbf3e2]/45",
                      phase === "live" && "hover:border-[#7e3b2d]/55 active:scale-[0.99]",
                    )}
                  >
                    <span aria-hidden="true" className="flex items-center gap-1.5">
                      {Array.from({ length: 6 }, (_, index) => {
                        const hasDigit = phase === "live" || phase === "expired";
                        return (
                          <Fragment key={index}>
                            {index === 3 && <span className="h-0.5 w-2 rounded-full bg-[rgba(122,90,58,0.3)]" />}
                            <span
                              key={hasDigit ? `${code}-${index}` : `${phase}-${index}`}
                              className={cn(
                                "flex h-12 w-[34px] items-center justify-center rounded-lg border font-mono text-[26px] font-bold leading-none sm:h-14 sm:w-9 sm:text-[28px]",
                                hasDigit ? otpStyles.cell : otpStyles.cellEmpty,
                                phase === "live" && otpStyles.reveal,
                                (phase === "loading" || phase === "switching") && otpStyles.pulse,
                                phase === "live"
                                  ? copied ? "border-[#4f6b3a]/45 text-[#3d5530]" : "border-[rgba(122,90,58,0.38)] text-[#3a2817]"
                                  : phase === "expired"
                                  ? "border-[rgba(122,90,58,0.25)] text-[#3a2817]/25"
                                  : "border-[rgba(122,90,58,0.2)] text-transparent",
                              )}
                              style={phase === "live" ? { animationDelay: `${index * 45}ms` } : undefined}
                            >
                              {hasDigit ? code?.[index] ?? "" : "·"}
                            </span>
                          </Fragment>
                        );
                      })}
                    </span>
                    <span className={cn(
                      "flex h-6 items-center justify-center gap-2 text-xs font-semibold",
                      copied ? "text-[#4f6b3a]" : phase === "expired" ? "text-[#a3392a]/80" : phase === "empty" ? "font-normal text-[#8a6a45]" : "text-[#7e3b2d]",
                    )}>
                      {phase === "live" && (
                        <span className="relative flex h-6 w-6 items-center justify-center">
                          <svg viewBox="0 0 24 24" className="absolute inset-0 -rotate-90" aria-hidden="true">
                            <circle cx="12" cy="12" r="10" fill="none" strokeWidth="2" className="stroke-[rgba(122,90,58,0.18)]" />
                            <circle
                              cx="12" cy="12" r="10" fill="none" strokeWidth="2" strokeLinecap="round"
                              strokeDasharray={RING_LENGTH}
                              strokeDashoffset={RING_LENGTH * (1 - progress)}
                              className={cn(
                                "transition-[stroke-dashoffset] duration-500 ease-linear",
                                secondsRemaining > 10 ? "stroke-[#5d7a45]" : secondsRemaining > 5 ? "stroke-[#b0802a]" : "stroke-[#a3392a]",
                              )}
                            />
                          </svg>
                          <span className="relative font-mono text-[10px] font-bold text-[#5a4128]">{secondsRemaining}</span>
                        </span>
                      )}
                      {(phase === "loading" || phase === "switching") && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                      {phase === "live" && !copied && <Copy className="h-3.5 w-3.5" />}
                      {copied && <Check className="h-3.5 w-3.5" />}
                      <span>
                        {copied ? "Đã chép"
                          : phase === "live" ? "Chạm để chép"
                          : phase === "loading" ? "Đang lấy mã…"
                          : phase === "switching" ? "Đang đổi mã…"
                          : phase === "expired" ? "Mã đã hết hạn"
                          : "Mã hiện ở đây"}
                      </span>
                    </span>
                  </button>

                  {error && (
                    <p role="alert" className="flex items-start gap-1.5 text-xs font-medium leading-snug text-[#a3392a]">
                      <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" />
                      <span>{error}</span>
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => fetchOtp()}
                    disabled={loading || !email.trim() || !canUseAccount || cooldownRemaining > 0}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold tracking-wide transition-all hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                    style={BRICK_BUTTON}
                  >
                    {cooldownRemaining > 0 ? (
                      <>
                        <Clock className="h-4 w-4" />
                        <span>Đợi {cooldownRemaining}s</span>
                      </>
                    ) : loading ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        <span>Đang lấy…</span>
                      </>
                    ) : (
                      <span>{code ? "Lấy mã mới" : "Lấy mã"}</span>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer Support Pill: Zalo 0368878419 */}
        {grants.length > 0 && <footer id="support" className="mt-6 sm:mt-7 text-center">
          <a
            href="https://zalo.me/0368878419"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-full border border-[rgba(215,175,100,0.35)] bg-[#1b1510]/90 px-5 py-2 text-xs sm:text-sm font-semibold text-[#d4b075] shadow-md backdrop-blur-md transition-all hover:border-[#d4b075] hover:bg-[#251d16] hover:text-[#f7eedf]"
          >
            <span className="h-2 w-2 rounded-full bg-[#d4b075]" />
            <span className="text-[#cfbaa0] font-normal">Support:</span>
            <strong className="font-mono tracking-wide underline underline-offset-4 decoration-[#d4b075]/60 hover:decoration-[#d4b075]">
              0368878419
            </strong>
          </a>
        </footer>}
      </div>
    </div>
  );
}
